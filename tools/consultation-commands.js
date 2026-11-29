/* Development-only consultation commands; not installed into the production UI. */
(function (scope) {
  'use strict';
  function create(storage) {
    let tail = Promise.resolve(), failure = null;
    function submit(draft, operation) {
      let captured;
      try {captured = structuredClone(draft);} catch (error) {failure = error;return Promise.reject(error);}
      const result = tail.then(async () => {
        if (failure) throw failure;
        try {return await operation(captured);} catch (error) {failure = error; throw error;}
      });
      tail = result.catch(() => {});
      return result;
    }
    function context(draft) {
      if (!validDraft(draft) || draft.content.fields['patient-age-date'] > localCalendarDate()) throw Error('Review consultation fields before saving');
      const state = storage.snapshot().data;
      if (!state) throw Error('Storage is not active');
      let owner = null;
      for (const patient of Object.values(state.patients)) {
        const visit = patient.visits.find(v => v.id === draft.id);
        if (visit) {
          if (visit.status === 'issued') throw Error('Consultation is issued; create an amendment');
          owner = patient.id;
        }
      }
      if (owner && draft.patientId && owner !== draft.patientId) throw Error('Consultation belongs to another patient');
      if (draft.patientId && !state.patients[draft.patientId]) throw Error('Patient no longer exists');
      return {state, owner};
    }
    async function persist(draft, issue) {
      const {state, owner} = context(draft), fields = draft.content.fields;
      const val = key => (fields[key] || '').trim();
      const name = val('patient-name'), mobile = val('patient-mobile').replace(/\D/g, '');
      if (!name || mobile && !/^\d{10}$/.test(mobile)) throw Error('Enter patient name and a valid optional mobile');
      if (issue && ['docName','docReg','clinicName'].some(key => !draft.content.clinic[key].trim())) throw Error('Complete clinic details before finalizing');
      const id = owner || draft.patientId || newPatientId(), now = new Date();
      const working = {...draft, patientId:id, updatedAt:now.toISOString()};
      const patient = {...state.patients[id], id, name, mobile};
      for (const [key, field] of Object.entries({age:'patient-age',sex:'patient-sex',occupation:'patient-occupation',address:'patient-address',abha:'patient-abha',dob:'patient-dob',ongoingNotes:'patient-ongoing-notes',ageUnit:'patient-age-unit',ageObservedOn:'patient-age-date'})) patient[key] = val(field);
      const visit = {id:draft.id, schemaVersion:1, status:issue ? 'issued' : 'draft', createdAt:draft.createdAt, updatedAt:working.updatedAt,
        timezone:Intl.DateTimeFormat().resolvedOptions().timeZone, utcOffsetMinutes:-now.getTimezoneOffset(),
        snapshot:structuredClone(draft.content), date:now.toLocaleDateString('en-CA'), time:now.toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'}),
        amends:draft.amends || null, copiedFrom:draft.copiedFrom || null, medications:structuredClone(draft.content.medications)};
      for (const [key, field] of Object.entries({chiefComplaints:'clinical-chief-complaints',asooComplaints:'clinical-asoo-complaints',history:'clinical-history',previousConsultation:'clinical-prev-consultation',diagnosis:'clinical-summary',investigations:'order-investigations',advice:'order-advice',followup:'order-followup-date'})) visit[key] = val(field);
      visit.vitals = Object.fromEntries(Object.entries({bp:'vitals-bp',pulse:'vitals-pulse',temp:'vitals-temp',spo2:'vitals-spo2',wt:'vitals-weight',rbs:'vitals-rbs'}).map(([key,field]) => [key,val(field)]));
      if (issue) {
        visit.issuedAt = now.toISOString(); visit.issuedBy = draft.content.clinic.docName;
        visit.documentHTML = prescriptionDocument(visit.snapshot, visit);
      }
      patient.visits = [visit, ...(patient.visits || []).filter(v => v.id !== visit.id)];
      // One commit covers the History entry and working-copy lifecycle.
      return storage.replaceStores({patients:{...state.patients,[id]:patient},workingDraft:issue ? null : working});
    }
    return {
      autosave(draft) {return submit(draft, async captured => {const {owner} = context(captured);return storage.replaceStores({workingDraft:{...captured,patientId:owner || captured.patientId,updatedAt:new Date().toISOString()}});});},
      saveDraft: draft => submit(draft, captured => persist(captured, false)),
      finalize: draft => submit(draft, captured => persist(captured, true)),
      discard() {return submit(null, () => storage.replaceStores({workingDraft:null}));},
      async flush() {await tail;if (failure) throw failure;return storage.flush();},
      async reload() {
        // Reserve the queue position immediately so new commands wait for recovery.
        const result = tail.then(async () => {const state = await storage.reload();failure = null;return state;});
        tail = result.catch(error => {failure = error;});
        return result;
      }
    };
  }
  scope.DevelopmentConsultations = {create};
})(globalThis);
