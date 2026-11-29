/* Isolated development UI. Does not replace synchronous production handlers. */
(function (scope) {
  'use strict';
  function mount({host, commands, initialDraft, debounce = 350, confirm = scope.confirm.bind(scope), fullEditor = false, medicinePicker = null, onSaved = () => {}}) {
    if (!validDraft(initialDraft)) throw Error('Cannot open an invalid consultation');
    let draft = structuredClone(initialDraft), version = 0, dirty = false, blocked = false;
    let timer, pending = null, latest = null, switching = false, disposed = false, issued = false;
    const panel = document.createElement('section');panel.className = 'dev-consultation';
    panel.style.cssText = 'font:16px system-ui;max-width:760px;margin:16px auto;padding:16px;background:white;color:#172033;border:1px solid #94a3b8;border-radius:12px;overflow-wrap:anywhere';
    panel.setAttribute('aria-label', 'Development consultation');
    const heading = document.createElement('h2');heading.textContent = 'Consultation storage — development';
    const note = document.createElement('p');note.textContent = 'Isolated test storage. This panel does not update the running app’s records.';
    const status = document.createElement('p');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
    const form = document.createElement('div'), inputs = new Map(), buttons = new Map();
    form.style.cssText = 'display:grid;gap:12px';
    const labels = {'patient-name':'Patient name','patient-mobile':'Mobile (optional)','patient-age':'Observed age','clinical-chief-complaints':'Chief complaints','clinical-summary':'Diagnosis','patient-ongoing-notes':'Ongoing notes','order-advice':'Advice'};
    if (fullEditor) for (const field of Object.keys(draft.content.fields)) if (!labels[field]) labels[field] = field.replace(/^(patient|clinical|order|vitals)-/,'').replaceAll('-',' ');
    for (const [field,label] of Object.entries(labels)) {
      const row = document.createElement('label');row.textContent = label;
      const input = document.createElement('input');input.name = field;input.value = draft.content.fields[field] || '';
      input.style.cssText = 'display:block;box-sizing:border-box;width:100%;min-height:44px;border:1px solid #64748b;border-radius:6px;padding:8px;font:inherit';
      input.addEventListener('input', () => {
        draft.content.fields[field] = input.value;
        recordEdit();
      });
      row.append(input);form.append(row);inputs.set(field,input);
    }
    const medicines = document.createElement('p');
    const medicineEditor = document.createElement('div');
    const reviewDetails = document.createElement('details'), summary = document.createElement('summary'), fullSnapshot = document.createElement('pre');
    summary.textContent = 'Review all captured fields, medicines and output settings';fullSnapshot.style.cssText = 'white-space:pre-wrap;font:13px system-ui';
    reviewDetails.append(summary,fullSnapshot);
    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin-top:16px';
    function tell(message) {status.textContent = message;}
    function recordEdit() {
      version++;dirty = true;
      tell(blocked ? 'Save blocked. Your entries remain here; review saved data or export this consultation.' : 'Unsaved changes');
      controls();schedule();
    }
    function controls() {
      for (const [key,button] of buttons) button.disabled = disposed || switching || !!pending || blocked && ['save','finalize'].includes(key);
      for (const input of inputs.values()) input.disabled = disposed || switching || issued;
      for (const input of medicineEditor.querySelectorAll('input,button')) input.disabled = disposed || switching || issued;
      if (medicinePicker) medicinePicker.disabled = disposed || switching || issued || blocked;
      medicines.textContent = `${draft.content.medications.length} medicines in this snapshot.`;
      fullSnapshot.textContent = JSON.stringify(draft.content,null,2);
    }
    function schedule() {
      clearTimeout(timer);
      if (blocked || disposed || switching || pending) return;
      timer = setTimeout(() => run('autosave').catch(() => {}), debounce);
    }
    async function run(action) {
      clearTimeout(timer);
      if (disposed) throw Error('Consultation interface closed');
      if (pending) await pending;
      if (blocked) throw Error('Review saved data before continuing');
      const captured = structuredClone(draft), savedVersion = version;
      tell('Saving…');
      pending = commands[action](captured);
      controls();
      try {
        const state = await pending;
        if (disposed) return state;
        if (state.data.workingDraft?.id === draft.id) draft.patientId = state.data.workingDraft.patientId;
        dirty = version !== savedVersion;
        if (action === 'finalize') {
          blocked = true;issued = true;
          tell('Issued and saved to History. Start a new consultation or amendment.');
        } else tell(dirty ? 'Newer changes are still unsaved' : action === 'saveDraft' ? 'Draft saved to History' : 'Working draft saved on this device');
        onSaved(state);
        return state;
      } catch (error) {
        blocked = true;
        tell('Save failed. Your entries remain here. ' + error.message);
        throw error;
      } finally {
        pending = null;controls();
        if (dirty && !blocked) schedule();
      }
    }
    async function flush() {
      clearTimeout(timer);
      if (pending) await pending;
      if (blocked && !issued) throw Error('Save blocked; keep this consultation open');
      if (dirty) await run('autosave');
      return commands.flush();
    }
    async function review() {
      clearTimeout(timer);
      if (pending) await pending.catch(() => {});
      latest = await commands.reload();blocked = true;
      const saved = latest.data.workingDraft;
      tell(saved ? `Saved working draft: ${saved.content.fields['patient-name'] || 'Unnamed patient'}. Your entries are still here. Choose Load saved draft or Keep my copy as new after review.` : 'No saved working draft. Your entries are still here. You may keep them as a new consultation.');
      controls();return latest;
    }
    function adopt(next) {
      draft = structuredClone(next);version++;dirty = false;blocked = false;issued = false;latest = null;
      for (const [key,input] of inputs) input.value = draft.content.fields[key] || '';
      tell('Consultation loaded');controls();
      renderMedicines();
    }
    async function loadSaved() {
      if (!latest?.data.workingDraft) throw Error('Review saved data first; no saved working draft available');
      if (await confirm('Replace the entries shown here with the reviewed saved working draft? Export this consultation first if you need to keep it.')) adopt(latest.data.workingDraft);
    }
    async function keepAsNew() {
      if (!latest) throw Error('Review saved data first');
      if (!await confirm('Keep these entries as a NEW consultation and replace the saved working copy? Saved History remains. Export either working copy first if needed.')) return;
      const next = structuredClone(draft);next.id = 'enc_' + newPatientId();next.createdAt = new Date().toISOString();delete next.updatedAt;
      if (next.patientId && !Object.hasOwn(latest.data.patients,next.patientId)) next.patientId = null;
      adopt(next);dirty = true;await run('autosave');
    }
    async function openDraft(next) {
      if (switching || disposed) throw Error('Consultation switch unavailable');
      const captured = structuredClone(next);
      if (!validDraft(captured)) throw Error('Cannot open an invalid consultation');
      switching = true;controls();
      try {if (!issued) await flush();adopt(captured);} finally {switching = false;controls();}
    }
    function exportInput() {
      const raw = JSON.stringify({app:'ArogyaUnsavedConsultation',version:1,exportedAt:new Date().toISOString(),draft},null,2);
      const url = URL.createObjectURL(new Blob([raw],{type:'application/json'}));
      const link = document.createElement('a');link.href = url;link.download = 'Arogya-unsaved-consultation.json';link.click();setTimeout(() => URL.revokeObjectURL(url),1000);
    }
    function updateContent(transform) {
      if (issued || switching || disposed || blocked) throw Error('Consultation cannot be changed until recovery or a new consultation');
      const next = transform(structuredClone(draft.content));
      if (!validDraft({...draft,content:next})) throw Error('Invalid consultation changes');
      draft.content = structuredClone(next);version++;dirty = true;
      for (const [key,input] of inputs) input.value = draft.content.fields[key] || '';
      tell('Unsaved changes');controls();renderMedicines();schedule();
    }
    function renderMedicines() {
      medicineEditor.replaceChildren();if (!fullEditor) return;
      for (const [index,med] of draft.content.medications.entries()) {
        const group = document.createElement('fieldset'), legend = document.createElement('legend');legend.textContent = 'Medicine ' + (index+1);group.append(legend);
        for (const key of ['brand','generic','form','dose','timing','when','duration','instructions']) {
          const label = document.createElement('label');label.textContent = key;
          const input = document.createElement('input');input.value = med[key] || '';input.disabled = issued;
          input.style.cssText = 'display:block;width:100%;box-sizing:border-box;min-height:44px;border:1px solid #64748b';
          input.addEventListener('input', () => {
            draft.content.medications[index][key] = input.value;
            recordEdit();
          });
          label.append(input);group.append(label);
        }
        const remove = document.createElement('button');remove.textContent = 'Remove medicine ' + (index+1);remove.disabled = issued;
        remove.onclick = () => updateContent(content => {content.medications.splice(index,1);return content;});group.append(remove);medicineEditor.append(group);
      }
    }
    function button(key, label, action) {
      const element = document.createElement('button');element.type = 'button';element.textContent = label;element.dataset.action = key;
      element.style.cssText = 'min-height:44px;padding:8px 12px;border:1px solid #475569;border-radius:6px;background:#f1f5f9;color:#172033;font:inherit';
      element.addEventListener('click', () => Promise.resolve().then(action).catch(error => tell(error.message + ' Your entries remain here.')));
      buttons.set(key,element);actions.append(element);
    }
    button('save','Save draft',async () => {
      if (!draft.content.medications.length && !await confirm('Save this consultation without medicines?')) return;
      await run('saveDraft');
    });
    button('finalize','Review & finalize',async () => {
      if (await confirm('Finalize the displayed consultation and retained medicines? Review every detail first. Issued versions require an amendment for corrections.')) {
        switching = true;controls();try {await run('finalize');} finally {switching = false;controls();}
      }
    });
    button('review','Review saved data',review);
    button('load','Load saved draft',loadSaved);
    button('keep','Keep my copy as new',keepAsNew);
    button('export','Export these entries (unencrypted)',exportInput);
    panel.append(heading,note,status,form);
    if (medicinePicker) panel.append(medicinePicker);
    panel.append(medicines,medicineEditor,reviewDetails,actions);host.append(panel);tell('Consultation ready');controls();renderMedicines();
    return {panel,flush,review,loadSaved,keepAsNew,openDraft,updateContent,state:() => ({issued,blocked,dirty,saving:!!pending}),snapshot:() => structuredClone(draft),
      async dispose({discard = false} = {}) {if (!discard && !issued) await flush();disposed = true;clearTimeout(timer);if (pending) await pending.catch(() => {});panel.remove();}};
  }
  scope.DevelopmentConsultationUI = {mount};
})(globalThis);
