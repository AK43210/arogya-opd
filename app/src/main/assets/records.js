// Patient identities are independent of shared family mobile numbers.
let activePatientId = null;
const newPatientId = () => 'p_' + (globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2));
function resetEncounterForm() {
  if (!discardCurrentDraft()) return false;
  for (const id of [...DRAFT_FIELDS,...OPTIONAL_DRAFT_FIELDS]) document.getElementById(id).value = '';
  document.getElementById('patient-age').disabled=false;
  document.getElementById('patient-age-unit').value='years';
  prescriptionCart = [];
  activePatientId = null;
  document.getElementById('returning-patient-badge').classList.add('hidden');
  document.getElementById('patient-matches').replaceChildren();
  updateFollowupDefault();
  renderCart();
  beginDraft();
  syncPrescriptionPreview();
  showToast('New consultation ready', 'info');
  return true;
}

function loadPatientRecord(id) {
  const patient = patientDatabase[id];
  if (!patient) return;
  if (!resetEncounterForm()) return false;
  activePatientId = id;
  for (const [field, value] of Object.entries({
    'patient-mobile':patient.mobile, 'patient-name':patient.name, 'patient-age':'', 'patient-dob':patient.dob, 'patient-ongoing-notes':patient.ongoingNotes,
    'patient-sex':patient.sex, 'patient-occupation':patient.occupation, 'patient-address':patient.address,
    'patient-abha':patient.abha
  })) document.getElementById(field).value = value || '';
  document.getElementById('returning-patient-badge').classList.remove('hidden');
  refreshAgeInputs();
  scheduleDraftSave();
  showToast('Patient loaded. Start a new consultation.', 'success');
  return true;
}

function lookupPatientByMobile() {
  const input = document.getElementById('patient-mobile');
  const mobile = input.value.replace(/\D/g,'');
  if (mobile.length !== 10) { showToast('Enter a 10-digit mobile number.', 'error'); return; }
  const matches = Object.values(patientDatabase).filter(p => p.mobile === mobile);
  const container = document.getElementById('patient-matches');
  container.replaceChildren();
  if (!matches.length) { showToast('No saved patients. Enter patient details below.', 'info'); return; }
  const label = document.createElement('p');label.textContent = 'Choose patient or add a family member:';container.append(label);
  for (const p of matches) {
    const button = document.createElement('button');button.type='button';
    button.textContent = `${p.name} · ${p.dob ? 'DOB '+p.dob : p.age ? p.age+' '+(p.ageUnit || 'years')+(p.ageObservedOn ? ' at '+p.ageObservedOn : ' (date unrecorded)') : 'Age unrecorded'} / ${p.sex || '—'}`;
    button.className='patient-choice';button.onclick=()=>loadPatientRecord(p.id);container.append(button);
  }
  const add = document.createElement('button');add.type='button';add.textContent='New patient with this number';add.className='patient-choice';
  add.onclick=()=>{if (!resetEncounterForm()) return;input.value=mobile;document.getElementById('patient-name').focus();};container.append(add);
};

function saveCurrentEncounter() {
  if (Object.values(patientDatabase).some(p => p.visits?.some(v => v.id === currentDraft.id && v.status === 'issued'))) {
    showToast('This consultation is issued. Start an amendment from History or a new consultation.', 'error'); return false;
  }
  const val = id => document.getElementById(id).value.trim();
  const name=val('patient-name'), mobile=val('patient-mobile').replace(/\D/g,'');
  if (!name || (mobile && !/^\d{10}$/.test(mobile))) {showToast('Enter patient name; mobile is optional but must have 10 digits if supplied.', 'error');return;}
  if (!prescriptionCart.length && !confirm('Save this consultation without medicines?')) return;
  const before=structuredClone(patientDatabase);
  const id=activePatientId || currentDraft.patientId || newPatientId();
  currentDraft.patientId=id;
  if (!flushDraft()) return;
  const patient={...patientDatabase[id],id,name,mobile,age:val('patient-age'),sex:val('patient-sex'),occupation:val('patient-occupation'),address:val('patient-address'),abha:val('patient-abha'),dob:val('patient-dob'),ongoingNotes:val('patient-ongoing-notes'),ageUnit:val('patient-age-unit') || 'years',ageObservedOn:val('patient-age-date')};
  const now=new Date();
  const visit={copiedFrom:currentDraft.copiedFrom || null,amends:currentDraft.amends || null,id:currentDraft.id,schemaVersion:1,status:'draft',createdAt:currentDraft.createdAt,updatedAt:now.toISOString(),timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,utcOffsetMinutes:-now.getTimezoneOffset(),snapshot:captureDraftContent(),date:now.toLocaleDateString('en-CA'),time:now.toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'}),chiefComplaints:val('clinical-chief-complaints'),asooComplaints:val('clinical-asoo-complaints'),history:val('clinical-history'),previousConsultation:val('clinical-prev-consultation'),diagnosis:val('clinical-summary'),vitals:{bp:val('vitals-bp'),pulse:val('vitals-pulse'),temp:val('vitals-temp'),spo2:val('vitals-spo2'),wt:val('vitals-weight'),rbs:val('vitals-rbs')},medications:structuredClone(prescriptionCart),investigations:val('order-investigations'),advice:val('order-advice'),followup:val('order-followup-date')};
  patient.visits=[visit,...(patient.visits || []).filter(v=>v.id!==visit.id)];patientDatabase[id]=patient;
  if (!savePatientsToStorage()) {patientDatabase=before;return;}
  activePatientId=id;renderArchiveList();showToast('Draft saved to history. Repeated Save updates this consultation.', 'success');return true;
};

function renderArchiveList() {
  const container=document.getElementById('archive-list-container');container.replaceChildren();
  const query=document.getElementById('archive-filter-input').value.trim().toLowerCase();
  const matches=Object.values(patientDatabase).filter(p => !query || `${p.name} ${p.mobile} ${p.id}`.toLowerCase().includes(query));
  for (const p of matches.slice(0,historyPatientLimit)) {
    const card=document.createElement('div');card.className='history-card';
    const title=document.createElement('strong');title.textContent=p.name;card.append(title);
    const detail=document.createElement('p');detail.textContent=`${p.id} · ${p.dob ? 'DOB '+p.dob : p.age ? p.age+' '+(p.ageUnit || 'years')+(p.ageObservedOn ? ' at '+p.ageObservedOn : ' (date unrecorded)') : 'Age unrecorded'} / ${p.sex || '—'} · ${p.mobile ? '+91 '+p.mobile : 'No mobile'} · ${(p.visits || []).length} visits`;card.append(detail);
    const load=document.createElement('button');load.type='button';load.textContent='New consultation';load.className='patient-choice';load.onclick=()=>{if(loadPatientRecord(p.id))switchTab('consultation');};card.append(load);
    const visits=chronologicalVisits(p), limit=historyVisitLimits.get(p.id) || 10;
    for(const visit of visits.slice(0,limit)) appendVisitTimeline(card,p,visit);
    if(visits.length>limit) {
      const more=document.createElement('button');more.type='button';more.className='patient-choice';more.textContent=`Show more visits (${visits.length-limit} remaining)`;
      more.onclick=()=>{historyVisitLimits.set(p.id,limit+10);renderArchiveList();};card.append(more);
    }
    container.append(card);
  }
  if(matches.length>historyPatientLimit) {
    const more=document.createElement('button');more.type='button';more.className='patient-choice';more.textContent='Show more patients';
    more.onclick=()=>{historyPatientLimit+=25;renderArchiveList();};container.append(more);
  }
  if(!container.children.length)container.textContent='No saved consultations.';
};
