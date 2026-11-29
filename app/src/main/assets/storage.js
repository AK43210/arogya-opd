// LocalStorage adapter. An unreadable store is never silently replaced.
const blockedRecordStores = new Set();
const originalRecordStores = {};
const RECORD_STORE_KEYS = ['arogya_patients','arogya_custom_presets_v3','arogya_clinic_config','arogya_catalog_v3'];
function writeRecordStore(key, raw) {
  if (blockedRecordStores.has(key)) throw Error('Saved data is unreadable. Export recovery data before recovery.');
  localStorage.setItem(key,raw);
}
function readRecordStore(key, fallback, validate) {
  try {
    const raw = localStorage.getItem(key);
    originalRecordStores[key] = raw;
    if (raw === null) return structuredClone(fallback);
    const data = JSON.parse(raw);
    validate(data);
    return data;
  } catch (error) {
    blockedRecordStores.add(key);
    return structuredClone(fallback);
  }
}
function loadStateFromStorage() {
  clinicalPresets = [...RAW_DEFAULT_PRESETS];
  medicineCatalog = readRecordStore('arogya_catalog_v3',RAW_DEFAULT_MEDICINES,data => {
    if (!Array.isArray(data) || data.some(m=>!validMedication(m)||!recordId(m.id)||['generic','form','cat'].some(k=>!recordText(m[k])))) throw Error('Invalid catalogue');
  });
  customPresets = readRecordStore('arogya_custom_presets_v3',[],data => {
    if (!Array.isArray(data) || data.some(p=>!recordObject(p)||!recordId(p.id)||['title','category','diagnosis'].some(k=>!recordText(p[k]))||!Array.isArray(p.medicines)||p.medicines.some(m=>!validMedication(m)||!recordId(m.id)||!recordText(m.generic)))) throw Error('Invalid templates');
  });
  clinicConfig = readRecordStore('arogya_clinic_config',clinicConfig,data => {if(!validClinic(data))throw Error('Invalid clinic');});
  patientDatabase = readRecordStore('arogya_patients',{},data => {
    if (!recordObject(data)) throw Error('Invalid patient store');
    for (const [key,p] of Object.entries(data)) {
      if (!recordId(key)||!recordObject(p)||!recordText(p.name)||!Array.isArray(p.visits)) throw Error('Invalid patient');
      validatePatientExtensions(p);
      if (p.id !== undefined && p.id !== key) throw Error('Mismatched patient ID');
      for(const field of ['mobile','age','sex','occupation','address','abha','familyHistory','drugHistory']) if(p[field]!==undefined&&!recordText(p[field]))throw Error('Invalid patient field');
      if (p.mobile && !/^\d{10}$/.test(p.mobile)) throw Error('Invalid mobile');
      for (const visit of p.visits) validateEncounter(visit,key);
    }
    validateEncounterLinks(data);
  });
  if (!blockedRecordStores.has('arogya_patients')) {
    const migrated = {}; let changed = false;
    for (const [key,p] of Object.entries(patientDatabase)) {
      const id = /^p_[\w-]+$/.test(key) ? key : newPatientId();
      migrated[id] = {...p,id,mobile:p.mobile || (/^\d{10}$/.test(key)?key:'')};
      if(id!==key)changed=true;
    }
    if(changed) {
      try {
        if(localStorage.getItem('arogya_before_patient_ids')===null)localStorage.setItem('arogya_before_patient_ids',originalRecordStores.arogya_patients);
        writeRecordStore('arogya_patients',JSON.stringify(migrated));
        if(localStorage.getItem('arogya_patients')!==JSON.stringify(migrated))throw Error('Migration verification failed');
      } catch(error) { blockedRecordStores.add('arogya_patients'); }
    }
    patientDatabase = migrated;
  }
  const prompt = document.getElementById('storage-recovery-prompt');
  prompt.classList.toggle('hidden',blockedRecordStores.size===0);
  document.getElementById('storage-recovery-message').textContent = 'Original data is retained. Writes to affected stores and normal backup/restore are blocked. Export recovery data and keep this device storage intact. Affected stores: '+[...blockedRecordStores].join(', ');
}
function savePatientsToStorage() {
  try {
    writeRecordStore('arogya_patients',JSON.stringify(patientDatabase));
    return true;
  } catch(error) {
    showToast('Could not save records. Export recovery data if shown, or free storage and retry.', 'error');
    return false;
  }
}
function exportStorageRecovery() {
  // Raw strings preserve malformed JSON. This is a diagnostic recovery package,
  // deliberately distinct from an ordinary, validated portable backup.
  const stores={...originalRecordStores};
  for(const key of [...RECORD_STORE_KEYS,'arogya_working_draft_v1','arogya_before_patient_ids']) {
    try { stores[key]=localStorage.getItem(key); } catch { /* retain startup copy */ }
  }
  const raw=JSON.stringify({app:'ArogyaStorageRecovery',version:1,exportedAt:new Date().toISOString(),blockedStores:[...blockedRecordStores],stores},null,2);
  if(window.AndroidNative?.saveTextFile){AndroidNative.saveTextFile(raw,'Arogya-recovery.json','application/json');return;}
  const url=URL.createObjectURL(new Blob([raw],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='Arogya-recovery.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

    // --- 4. INITIALIZATION ---
    window.addEventListener('DOMContentLoaded', () => {
      loadStateFromStorage();
      applyClinicConfigToUI();
      renderPresets();
      renderMedicineCatalog();
      renderCart();
      updateFollowupDefault();
      renderArchiveList();
    });
