/* Development-only settings, collection and reviewed restore commands. */
(function (scope) {
  'use strict';
  const stable = value => JSON.stringify(value, function (key, item) {
    if (recordObject(item)) return Object.fromEntries(Object.keys(item).sort().map(k => [k,item[k]]));
    return item;
  });
  function preserveIssued(before, after) {
    for (const patient of Object.values(before)) for (const visit of patient.visits) {
      if (visit.status !== 'issued') continue;
      const candidate = after[patient.id]?.visits.find(v => v.id === visit.id);
      const meaning = v => {const copy = {...v};delete copy.documentHTML;return stable(copy);};
      if (!candidate || meaning(candidate) !== meaning(visit)) throw Error('Restore would remove or change an issued encounter');
      // Existing issued output is immutable, even if the renderer has since changed.
      candidate.documentHTML = visit.documentHTML;
    }
  }
  function create(storage) {
    const plans = new WeakMap();
    function saveClinic(config) {
      const captured = structuredClone(config);
      if (!validClinic(captured) || ['docName','docReg','clinicName'].some(key => !captured[key].trim())) return Promise.reject(Error('Complete clinic, doctor and registration details'));
      return storage.transact(data => ({...data,clinicConfig:captured}));
    }
    function collection(store, value, remove = false) {
      const captured = structuredClone(value);
      const id = remove ? captured : captured?.id;
      if (!recordId(id)) return Promise.reject(Error('Invalid collection ID'));
      return storage.transact(data => {
        const list = data[store].filter(item => item.id !== id);
        if (!remove) list.push(captured);
        return {...data,[store]:list};
      });
    }
    async function previewRestore(raw) {
      if (typeof raw !== 'string' || new TextEncoder().encode(raw).byteLength > 20 * 1024 * 1024) throw Error('Backup exceeds 20 MB or is not text');
      const backup = JSON.parse(raw);
      if (!recordObject(backup) || backup.app !== 'ArogyaEHR' || !['3.0','4.0'].includes(backup.version) || !recordObject(backup.patients)) throw Error('Unsupported backup');
      await storage.flush();
      const current = storage.snapshot(), patients = {};
      for (const [key,patient] of Object.entries(backup.patients)) {
        if (!recordId(key) || !recordObject(patient) || patient.id !== undefined && patient.id !== key || !Array.isArray(patient.visits)) throw Error('Invalid patient record');
        const id = /^p_[\w-]+$/.test(key) ? key : newPatientId();
        if (Object.hasOwn(patients,id) || id !== key && Object.hasOwn(current.data.patients,id)) throw Error('Patient ID collision');
        const next = {...patient,id,mobile:patient.mobile ?? (/^\d{10}$/.test(key) ? key : '')};
        for (const visit of next.visits) {
          validateEncounter(visit,id);
          if (visit.status === 'issued') visit.documentHTML = prescriptionDocument(visit.snapshot,visit);
        }
        patients[id] = next;
      }
      const next = {...current.data,patients:{...current.data.patients,...patients}};
      for (const key of ['customPresets','clinicConfig','medicineCatalog']) if (Object.hasOwn(backup,key)) next[key] = backup[key];
      preserveIssued(current.data.patients,next.patients);
      DevelopmentStorage.validate(next);
      const incoming = Object.keys(patients), replaced = incoming.filter(id => Object.hasOwn(current.data.patients,id));
      const summary = Object.freeze({patientsAdded:incoming.length-replaced.length,patientsReplaced:replaced.length,
        incomingVisits:Object.values(patients).reduce((n,p) => n+p.visits.length,0),
        existingVisitsInReplacedPatients:replaced.reduce((n,id) => n+current.data.patients[id].visits.length,0),
        legacyPatientsAssignedNewIds:Object.keys(backup.patients).filter(id => !/^p_[\w-]+$/.test(id)).length,
        templatesReplaced:Object.hasOwn(backup,'customPresets'),templateCount:next.customPresets.length,
        catalogueReplaced:Object.hasOwn(backup,'medicineCatalog'),catalogueCount:next.medicineCatalog.length,
        clinicReplaced:Object.hasOwn(backup,'clinicConfig'),workingDraftRetained:next.workingDraft !== null,
        workingDraftPatientReplaced:replaced.includes(next.workingDraft?.patientId),reviewedRevision:current.revision});
      plans.set(summary,{revision:current.revision,data:structuredClone(next)});
      return summary;
    }
    function applyRestore(preview) {
      const plan = plans.get(preview);
      if (!plan) return Promise.reject(Error('Create a restore preview first'));
      // Consume once, including when a conflicting write invalidates it.
      plans.delete(preview);
      return storage.transact((data,revision) => {
        if (revision !== plan.revision) throw Error('Saved data changed; review a new restore preview');
        preserveIssued(data.patients,plan.data.patients);
        return structuredClone(plan.data);
      });
    }
    async function exportBackup() {
      await storage.flush();const {data} = storage.snapshot();DevelopmentStorage.validate(data);
      return JSON.stringify({app:'ArogyaEHR',version:'4.0',exportDate:new Date().toISOString(),patients:data.patients,customPresets:data.customPresets,clinicConfig:data.clinicConfig,medicineCatalog:data.medicineCatalog},null,2);
    }
    return {saveClinic,saveTemplate:value => collection('customPresets',value),deleteTemplate:id => collection('customPresets',id,true),
      saveMedicine:value => collection('medicineCatalog',value),deleteMedicine:id => collection('medicineCatalog',id,true),previewRestore,applyRestore,exportBackup};
  }
  scope.DevelopmentStoreCommands = {create};
})(globalThis);
