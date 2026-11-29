/* Runnable integrated development app. Shares validation/output code through a
 * read-only model frame, with no production localStorage loading or writers. */
(async function () {
  'use strict';
  const $ = id => document.getElementById(id), frame = $('model');
  if (!frame.contentWindow.DevModel) await new Promise(resolve => frame.addEventListener('load',resolve,{once:true}));
  const model = frame.contentWindow, api = model.DevModel, database = 'arogya-dev-integrated-v1';
  let storage, ui, stores, restorePlan, busy = false, historyLimit = 25;
  const tell = text => {$('app-status').textContent = text;};
  const download = (data,name) => {
    const url = URL.createObjectURL(new Blob([typeof data === 'string' ? data : JSON.stringify(data,null,2)],{type:'application/json'}));
    const link = document.createElement('a');link.href = url;link.download = name;link.click();setTimeout(() => URL.revokeObjectURL(url),1000);
  };
  async function action(operation) {
    if (busy) return;busy = true;document.querySelector('main').inert = true;document.querySelector('nav').inert = true;
    try {await operation();} catch (error) {tell(error.message + ' Keep this window open; entered consultation text remains available for recovery.');}
    finally {busy = false;document.querySelector('main').inert = false;document.querySelector('nav').inert = false;}
  }
  function bind(id,operation) {$(id).addEventListener('click',() => action(operation));}
  function field(host,key,label,value = '',options) {
    const row = document.createElement('label');row.textContent = label;
    const input = document.createElement(options ? 'select' : 'input');input.name = key;
    if (options) for (const [value,text] of Object.entries(options)) {const option = document.createElement('option');option.value = value;option.textContent = text;input.append(option);}
    input.value = value;row.append(input);host.append(row);return input;
  }
  function values(id) {return Object.fromEntries(new FormData($(id)));}
  function button(host,label,operation) {const element = document.createElement('button');element.textContent = label;element.type = 'button';element.onclick = () => action(operation);host.append(element);return element;}
  function blank(patient) {
    const content = api.template();content.clinic = structuredClone(storage.snapshot().data.clinicConfig);
    for (const key of Object.keys(content.fields)) content.fields[key] = '';
    content.fields['patient-age-unit'] = 'years';content.fields['patient-age-date'] = new Date().toLocaleDateString('en-CA');content.medications = [];
    if (patient) for (const [field,key] of Object.entries({'patient-name':'name','patient-mobile':'mobile','patient-sex':'sex','patient-dob':'dob','patient-occupation':'occupation','patient-address':'address','patient-abha':'abha','patient-ongoing-notes':'ongoingNotes'})) content.fields[field] = patient[key] || '';
    return {schemaVersion:1,id:'enc_'+api.id(),patientId:patient?.id || null,createdAt:new Date().toISOString(),content};
  }
  const emptyMedicine = () => Object.fromEntries(['id','brand','generic','form','dose','timing','when','duration','instructions'].map(key => [key,key === 'id' ? 'm_'+api.id() : '']));
  function addMedicine(medicine) {
    ui.updateContent(content => {
      const item = {...emptyMedicine(),...medicine};
      for (const [key,source] of Object.entries({dose:'defaultDose',timing:'defaultTiming',when:'defaultWhen',duration:'defaultDuration'})) item[key] = medicine[key] ?? medicine[source] ?? '';
      content.medications.push(item);return content;
    });
  }
  function renderClinic() {
    $('clinic').replaceChildren();for (const key of api.clinicFields) field($('clinic'),key,({docName:'Doctor name',docReg:'Registration number',docDegree:'Qualifications',clinicName:'Clinic name',clinicTagline:'Tagline',clinicAddress:'Clinic address',clinicContact:'Clinic contact'})[key],storage.snapshot().data.clinicConfig[key]);
  }
  function renderOutput() {
    const output = ui.snapshot().content.output;$('output').replaceChildren();
    field($('output'),'language','Prescription language',output.language,api.languages);
    field($('output'),'stationeryMode','Paper',output.stationeryMode,{blank:'Blank A4',letterhead:'Preprinted letterhead'});
    field($('output'),'letterheadMargin','Letterhead top margin (30–95 mm)',output.letterheadMargin);
    for (const [key,value] of Object.entries(output.sections)) field($('output'),key,'Show '+key,String(value),{true:'Yes',false:'No'});
  }
  function renderCollections() {
    const data = storage.snapshot().data;$('catalogue').replaceChildren();$('templates').replaceChildren();
    for (const med of data.medicineCatalog) {
      const item = document.createElement('article');item.textContent = [med.brand,med.generic,med.form].filter(Boolean).join(' · ');
      button(item,'Delete '+med.brand,async () => {if (confirm('Delete this catalogue entry? Saved prescriptions remain.')) {await ui.flush();await stores.deleteMedicine(med.id);renderCollections();}});$('catalogue').append(item);
    }
    for (const template of data.customPresets) {
      const item = document.createElement('article');item.textContent = template.title;
      button(item,'Use '+template.title,() => {if (confirm('Replace current medicines with this template? Review every medicine and instruction.')) ui.updateContent(content => {content.medications = structuredClone(template.medicines);return content;});});
      button(item,'Delete '+template.title,async () => {if (confirm('Delete this template?')) {await ui.flush();await stores.deleteTemplate(template.id);renderCollections();}});$('templates').append(item);
    }
    renderMedicineResults();
  }
  function renderMedicineResults() {
    const results = $('medicine-results');
    const status = $('medicine-results-status');
    const query = $('medicine-search').value.trim().toLowerCase();
    results.replaceChildren();
    status.textContent = '';
    if (!query) return;
    const matches = storage.snapshot().data.medicineCatalog.filter(med =>
      [med.brand,med.generic,med.form].join(' ').toLowerCase().includes(query));
    for (const med of matches.slice(0,5)) {
      const description = [med.brand,med.generic,med.form].filter(Boolean).join(' · ');
      button(results,'Add '+description,() => addMedicine(med));
    }
    if (!matches.length) status.textContent = 'No matching medicines.';
    if (matches.length > 5) status.textContent = 'Showing 5 of '+matches.length+' matches. Refine your search for more specific results.';
  }
  function renderHistory() {
    if (!storage) return;
    $('history').replaceChildren();const query = $('lookup').value.toLowerCase();
    const patients = Object.values(storage.snapshot().data.patients).filter(p => `${p.name} ${p.mobile} ${p.id}`.toLowerCase().includes(query));
    for (const patient of patients.slice(0,historyLimit)) {
      const card = document.createElement('article'), heading = document.createElement('h3');heading.textContent = `${patient.name} · ${patient.id} · ${patient.mobile || 'No mobile'}`;card.append(heading);
      button(card,'New consultation for '+patient.name,async () => {await ui.openDraft(blank(patient));renderOutput();});
      for (const visit of [...patient.visits].sort((a,b) => (b.createdAt || b.date || '').localeCompare(a.createdAt || a.date || ''))) {
        const details = document.createElement('details'), summary = document.createElement('summary'), text = document.createElement('pre');summary.textContent = `${visit.date || ''} · ${visit.status || 'Legacy'} · ${visit.id || 'Unversioned'}`;text.textContent = JSON.stringify(visit.snapshot || visit,null,2);details.append(summary,text);
        if (visit.status === 'draft') button(details,'Resume draft',async () => {await ui.openDraft({schemaVersion:1,id:visit.id,patientId:patient.id,createdAt:visit.createdAt,amends:visit.amends,copiedFrom:visit.copiedFrom,content:visit.snapshot});renderOutput();});
        if (visit.status === 'issued') {
          button(details,'View issued prescription',() => {
            const dialog = document.createElement('dialog'), iframe = document.createElement('iframe');iframe.title = 'Saved issued prescription';iframe.sandbox = 'allow-same-origin allow-modals';iframe.srcdoc = visit.documentHTML;
            button(dialog,'Close',() => dialog.close());button(dialog,'Print / Save PDF',() => iframe.contentWindow.print());dialog.append(iframe);document.body.append(dialog);dialog.addEventListener('close',() => dialog.remove());dialog.showModal();
          });
          button(details,'Create amendment',async () => {await ui.openDraft({schemaVersion:1,id:'enc_'+api.id(),patientId:patient.id,createdAt:new Date().toISOString(),amends:visit.id,content:visit.snapshot});renderOutput();});
          button(details,'Repeat medicines',async () => {const draft = blank(patient);draft.content.medications = structuredClone(visit.snapshot.medications);draft.copiedFrom = visit.id;await ui.openDraft(draft);renderOutput();tell('Copied medicines: review required. Previous observations were cleared.');});
        }
        card.append(details);
      }
      $('history').append(card);
    }
    if (patients.length > historyLimit) button($('history'),'Show more patients',() => {historyLimit+=25;renderHistory();});
    if (!patients.length) $('history').textContent = 'No matching saved patients.';
  }
  bind('recovery',async () => {const adapter = await model.StorageSpike.open(database);try {download(await adapter.recovery(),'Arogya-development-recovery.json');tell('Recovery download started. It is unencrypted; keep it protected.');} finally {adapter.close();}});
  try {
    storage = await model.DevelopmentStorage.open(database);
    if (storage.snapshot().data === null) {
      const raw = JSON.stringify({schemaVersion:1,patients:{},customPresets:[],clinicConfig:api.clinic(),medicineCatalog:[],workingDraft:null});await storage.stage(raw);await storage.activate(raw);
    }
    stores = model.DevelopmentStoreCommands.create(storage);
    const medicinePicker = $('medicine-picker-template').content.firstElementChild.cloneNode(true);
    ui = model.DevelopmentConsultationUI.mount({host:$('consultation'),commands:model.DevelopmentConsultations.create(storage),initialDraft:storage.snapshot().data.workingDraft || blank(),fullEditor:true,medicinePicker,confirm:message => confirm(message),onSaved:renderHistory});
    window.developmentApp = {storage,ui,stores};
    renderClinic();renderOutput();renderCollections();renderHistory();
    for (const key of ['brand','generic','form','dose','timing','when','duration','instructions']) field($('medicine'),key,key);
    bind('new',async () => {await ui.openDraft(blank());renderOutput();tell('New consultation ready. Previous saved History is retained.');});
    bind('save-clinic',async () => {await ui.flush();await stores.saveClinic(values('clinic'));if (!ui.state().issued) {ui.updateContent(content => {content.clinic = storage.snapshot().data.clinicConfig;return content;});await ui.flush();}tell('Clinic settings saved. Issued snapshots remain unchanged.');});
    bind('save-output',() => {const value = values('output');ui.updateContent(content => {content.output = {language:value.language,stationeryMode:value.stationeryMode,letterheadMargin:value.letterheadMargin,sections:Object.fromEntries(['vitals','chief','diag','labs','advice'].map(key => [key,value[key] === 'true']))};return content;});});
    bind('save-medicine',async () => {await ui.flush();const med = {...emptyMedicine(),...values('medicine'),cat:'Custom'};if (!med.brand.trim()) throw Error('Enter a medicine name');await stores.saveMedicine(med);renderCollections();tell('Catalogue entry saved. Review instructions before prescribing.');});
    bind('blank-medicine',() => addMedicine(emptyMedicine()));
    $('medicine-search').addEventListener('input',renderMedicineResults);
    bind('save-template',async () => {await ui.flush();const title = $('template-title').value.trim();if (!title) throw Error('Enter a template title');await stores.saveTemplate({id:'t_'+api.id(),title,category:'Custom',diagnosis:'',medicines:ui.snapshot().content.medications});renderCollections();tell('Template saved.');});
    bind('backup',async () => {await ui.flush();download(await stores.exportBackup(),'Arogya-development-backup.json');tell('Backup download started. Working drafts are excluded; this is unencrypted.');});
    bind('flush',async () => {await ui.flush();tell('All current consultation changes saved. This development page can now be reloaded.');});
    $('lookup').addEventListener('input',() => {historyLimit = 25;renderHistory();});
    $('restore-file').addEventListener('change',() => action(async () => {
      restorePlan = null;$('apply-restore').disabled = true;const file = $('restore-file').files[0];if (!file) return;
      if (file.size > 20*1024*1024) throw Error('Backup exceeds 20 MB');
      await ui.flush();restorePlan = await stores.previewRestore(await file.text());
      $('restore-preview').textContent = `Patients added: ${restorePlan.patientsAdded}\nPatients replaced: ${restorePlan.patientsReplaced}\nIncoming visits: ${restorePlan.incomingVisits}\nExisting visits in replaced patients: ${restorePlan.existingVisitsInReplacedPatients}\nLegacy patients assigned new IDs: ${restorePlan.legacyPatientsAssignedNewIds} (repeat legacy imports can duplicate patients)\nTemplates replaced: ${restorePlan.templatesReplaced}; resulting count: ${restorePlan.templateCount}\nCatalogue replaced: ${restorePlan.catalogueReplaced}; resulting count: ${restorePlan.catalogueCount}\nClinic replaced: ${restorePlan.clinicReplaced}\nWorking draft retained: ${restorePlan.workingDraftRetained}\nWorking draft patient replaced: ${restorePlan.workingDraftPatientReplaced}`;
      $('apply-restore').disabled = false;tell('Restore preview ready. No backup data has been applied.');
    }));
    bind('apply-restore',async () => {if (!restorePlan || !confirm('Apply this reviewed restore? Matching patients and selected settings are replaced.')) return;const plan = restorePlan;restorePlan = null;$('apply-restore').disabled = true;await ui.flush();await stores.applyRestore(plan);renderClinic();renderCollections();renderHistory();tell('Restore committed. The working consultation retains its captured settings.');});
    // Best effort only: explicit Save before reload is the tested boundary.
    document.addEventListener('visibilitychange',() => {if (document.visibilityState === 'hidden') ui.flush().catch(() => {});});
    tell('Development storage ready. No existing app records were loaded.');
  } catch (error) {tell('Development storage could not open: '+error.message+'. Original data is retained; use Export retained recovery data.');}
})();
