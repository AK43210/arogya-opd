function exportEncountersCSV() {
  if (blockedRecordStores.has('arogya_patients')) { showToast('Patient records are unreadable. Use Export recovery data.', 'error'); return false; }
  const rows=[['Patient ID','Date','Mobile','Name','Age','Sex','Diagnosis','Medicines','Investigations','Follow-up']];
  for(const p of Object.values(patientDatabase))for(const v of p.visits || [])rows.push([p.id,v.date,v.snapshot?.fields['patient-mobile'] ?? p.mobile,v.snapshot?.fields['patient-name'] ?? p.name,v.snapshot ? ageDescription(v.snapshot.fields) : p.age,v.snapshot?.fields['patient-sex'] ?? p.sex,v.diagnosis,(v.medications || []).map(m=>`${m.brand} ${m.dose} ${m.timing} ${m.duration}`).join('; '),v.investigations,v.followup]);
  const cell=x=>'"'+String(x??'').replace(/^[=+@\-\t\r]/,"'$&").replace(/"/g,'""')+'"';
  if(window.AndroidNative?.saveTextFile) {AndroidNative.saveTextFile('\uFEFF'+rows.map(r=>r.map(cell).join(',')).join('\r\n'),'Arogya-consultations.csv','text/csv');return;}
  const url=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='Arogya-consultations.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};

function backupClinicData() {
  if (blockedRecordStores.size) { showToast('Some records are unreadable. Use Export recovery data to retain the original contents.', 'error'); return false; }
  const data={app:'ArogyaEHR',version:'4.0',exportDate:new Date().toISOString(),patients:patientDatabase,customPresets,clinicConfig,medicineCatalog};
  if(window.AndroidNative?.saveTextFile) {AndroidNative.saveTextFile(JSON.stringify(data,null,2),'Arogya-backup.json','application/json');return;}
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='Arogya-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};

async function restoreClinicData(event) {
  const file=event.target.files[0];event.target.value='';if(!file)return;
  try {
    if (blockedRecordStores.size) throw Error('Restore is blocked while saved stores are unreadable. Export recovery data before arranging recovery.');
    if(file.size>20*1024*1024)throw Error('Backup exceeds 20 MB.');
    const data=JSON.parse(await file.text());
    const object=recordObject;
    const safeId=recordId;
    if(data.app!=='ArogyaEHR' || !object(data.patients) || !['3.0','4.0'].includes(data.version))throw Error('Unsupported backup format.');
    const patients={};
    for(const [key,p] of Object.entries(data.patients)) {
      if(!safeId(key) || !object(p) || typeof p.name!=='string' || !Array.isArray(p.visits))throw Error('Invalid patient record.');
      const mobile=p.mobile || (/^\d{10}$/.test(key)?key:'');if(mobile && !/^\d{10}$/.test(mobile))throw Error('Invalid mobile number.');
      const id=/^p_[\w-]+$/.test(key)?key:newPatientId();
      for (const field of ['mobile','age','sex','occupation','address','abha','familyHistory','drugHistory']) {
        if (p[field] !== undefined && !recordText(p[field])) throw Error('Invalid patient details.');
      }
      validatePatientExtensions(p);
      if (p.id !== undefined && p.id !== key) throw Error('Patient ID does not match its record.');
      for (const v of p.visits) {
        validateEncounter(v,id);
        if (v.status === 'issued') {
          // Never send imported HTML to the native print bridge.
          v.documentHTML = prescriptionDocument(v.snapshot,v);
        }
      }
      patients[id]={...p,id,mobile};
    }
    const presets=data.customPresets || [];
    if(!Array.isArray(presets) || presets.some(p=>!object(p) || !safeId(p.id) || typeof p.title!=='string' || typeof p.category!=='string' || typeof p.diagnosis!=='string' || !Array.isArray(p.medicines) || p.medicines.some(m=>!validMedication(m)||!safeId(m.id)||typeof m.generic!=='string')))throw Error('Invalid templates.');
    for (const preset of presets) {
      if (['advice','investigations'].some(k=>preset[k] !== undefined && !recordText(preset[k])) ||
          (preset.followupDays !== undefined && (!Number.isInteger(preset.followupDays) || preset.followupDays < 0))) throw Error('Invalid template instructions.');
    }
    const config=data.clinicConfig || clinicConfig;
    if(!validClinic(config))throw Error('Invalid clinic settings.');
    const catalog=data.medicineCatalog || medicineCatalog;
    if(!Array.isArray(catalog)||catalog.some(m=>!validMedication(m)||!safeId(m.id)||['brand','generic','form','cat'].some(k=>typeof m[k]!=='string')))throw Error('Invalid medicine catalogue.');
    validateEncounterLinks({...patientDatabase,...patients});
    if(!confirm('Restore this backup? Matching patient IDs will be replaced, and clinic settings and templates will be updated.'))return;
    if (draftHasContent() && !confirm('Restoring keeps your working draft, but may replace its saved patient. Continue?')) return;
    const keys=['arogya_patients','arogya_custom_presets_v3','arogya_clinic_config','arogya_catalog_v3'];
    const before=keys.map(k=>localStorage.getItem(k));
    const next=[{...patientDatabase,...patients},presets,config,catalog];
    try {keys.forEach((k,i)=>localStorage.setItem(k,JSON.stringify(next[i])));}
    catch(e) {keys.forEach((k,i)=>before[i]===null?localStorage.removeItem(k):localStorage.setItem(k,before[i]));throw Error('Not enough storage to restore backup.');}
    [patientDatabase,customPresets,clinicConfig,medicineCatalog]=next;
    renderArchiveList();renderPresets();renderMedicineCatalog();applyClinicConfigToUI();
    showToast('Backup restored.', 'success');
  } catch(e) {showToast(e.message || 'Invalid backup. No records restored.', 'error');}
};
