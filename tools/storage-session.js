/* Development-only integration boundary. Requires storage-spike.js and the
 * application's validation/demographic/draft definitions. Never auto-migrates. */
(function (scope) {
  'use strict';
  const keys = ['patients', 'customPresets', 'clinicConfig', 'medicineCatalog', 'workingDraft'];
  function validate(data) {
    if (!recordObject(data) || data.schemaVersion !== 1 || keys.some(key => !Object.hasOwn(data, key))) throw Error('Invalid storage snapshot');
    if (!recordObject(data.patients)) throw Error('Invalid patients');
    for (const [id, patient] of Object.entries(data.patients)) {
      if (!/^p_[\w-]+$/.test(id) || !recordId(id) || !recordObject(patient) || patient.id !== id || !recordText(patient.name) || !Array.isArray(patient.visits)) throw Error('Invalid patient');
      validatePatientExtensions(patient);
      for (const key of ['mobile','age','sex','occupation','address','abha','familyHistory','drugHistory']) {
        if (patient[key] !== undefined && !recordText(patient[key])) throw Error('Invalid patient details');
      }
      if (patient.mobile && !/^\d{10}$/.test(patient.mobile)) throw Error('Invalid mobile');
      patient.visits.forEach(visit => validateEncounter(visit, id));
    }
    validateEncounterLinks(data.patients);
    if (!validClinic(data.clinicConfig)) throw Error('Invalid clinic');
    if (!Array.isArray(data.medicineCatalog) || data.medicineCatalog.some(m => !validMedication(m) || !recordId(m.id) || ['generic','form','cat'].some(key => !recordText(m[key])))) throw Error('Invalid catalogue');
    if (!Array.isArray(data.customPresets) || data.customPresets.some(p => !recordObject(p) || !recordId(p.id) || ['title','category','diagnosis'].some(key => !recordText(p[key])) || !Array.isArray(p.medicines) || p.medicines.some(m => !validMedication(m) || !recordId(m.id) || !recordText(m.generic)) || ['advice','investigations'].some(key => p[key] !== undefined && !recordText(p[key])) || p.followupDays !== undefined && (!Number.isInteger(p.followupDays) || p.followupDays < 0))) throw Error('Invalid templates');
    for (const list of [data.medicineCatalog,data.customPresets]) if (new Set(list.map(item => item.id)).size !== list.length) throw Error('Duplicate collection ID');
    const draft = data.workingDraft;
    if (draft !== null) {
      if (!validDraft(draft)) throw Error('Invalid working draft');
      if (draft.patientId !== null && !Object.hasOwn(data.patients, draft.patientId)) throw Error('Draft patient is missing');
      for (const key of ['amends','copiedFrom']) {
        if (draft[key] != null && !data.patients[draft.patientId]?.visits.some(v => v.id === draft[key] && v.status === 'issued')) throw Error('Draft source must be an issued encounter for the same patient');
      }
    }
  }
  async function open(name) {
    // Separate database namespace prevents accidental access to future live storage.
    if (!name.startsWith('arogya-dev-')) throw Error('Development database name required');
    const adapter = await StorageSpike.open(name);
    let current, failure = null, tail = Promise.resolve(), closed = false;
    const read = async () => {
      const state = await adapter.read();
      if (state.data !== null) validate(state.data);
      current = state;
      return structuredClone(state);
    };
    try {await read();} catch (error) {adapter.close(); throw error;}
    function enqueue(operation) {
      if (closed) return Promise.reject(Error('Storage session closed'));
      const result = tail.then(async () => {
        if (failure) throw failure;
        try {return await operation();} catch (error) {failure = error; throw error;}
      });
      // A rejected operation must not prevent observing the queue or explicit recovery.
      tail = result.catch(() => {});
      return result;
    }
    function transact(transform) {
      return enqueue(async () => {
        if (current.data === null) throw Error('Stage and activate a snapshot first');
        const next = transform(structuredClone(current.data), current.revision);
        if (next?.then) throw Error('Storage transform must be synchronous');
        validate(next);
        current = await adapter.commit(current.revision, structuredClone(next));
        return structuredClone(current);
      });
    }
    return {
      snapshot: () => structuredClone(current),
      retainedSource: () => adapter.retainedSource(),
      transact,
      replaceStores(patch) {
        // Capture inputs now, rather than retaining a mutable form/object reference.
        let captured;
        try {
          if (!recordObject(patch) || Object.keys(patch).some(key => !keys.includes(key))) throw Error('Unknown storage field');
          captured = structuredClone(patch);
        } catch (error) {return Promise.reject(error);}
        return transact(data => ({...data,...captured}));
      },
      stage(raw) {return enqueue(() => adapter.stageLegacy(raw, validate));},
      activate(raw) {
        return enqueue(async () => {await adapter.activateLegacy(raw, validate); return read();});
      },
      async flush() {
        await tail;
        if (failure) throw failure;
        return structuredClone(current);
      },
      async reload() {
        await tail;
        if (closed) throw Error('Storage session closed');
        // Serialize recovery with writes, including writes submitted during the read.
        const result = tail.then(async () => {const state = await read(); failure = null; return state;});
        tail = result.catch(error => {failure = error;});
        return result;
      },
      async close() {closed = true; await tail; adapter.close();}
    };
  }
  scope.DevelopmentStorage = {open, validate};
})(globalThis);
