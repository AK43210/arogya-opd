// Historical content is read-only. Repeating copies medicines, never observations.
const historyVisitLimits = new Map();
let historyPatientLimit = 25;
function chronologicalVisits(patient) {
  return [...(patient.visits || [])].sort((a,b) => {
    const time = v => Date.parse(v.createdAt || v.date) || 0;
    return time(b)-time(a);
  });
}
function appendVisitTimeline(card, patient, visit) {
  const item = document.createElement('article');
  item.className = 'history-card';
  const heading = document.createElement('h3');
  heading.textContent = `${visit.date || 'Date unrecorded'} ${visit.time || ''} · ${visit.status || 'Legacy record'}`;
  item.append(heading);
  const attribution = document.createElement('p');
  attribution.textContent = [visit.id, visit.issuedBy && 'Issued by '+visit.issuedBy,
    visit.issuedAt, visit.timezone, visit.amends && 'Amends '+visit.amends,
    visit.copiedFrom && 'Medicines copied from '+visit.copiedFrom].filter(Boolean).join(' · ');
  item.append(attribution);
  const notes = document.createElement('details');
  const summary = document.createElement('summary');summary.textContent = 'Consultation details';notes.append(summary);
  const text = (label, value) => {
    const p = document.createElement('p');p.style.whiteSpace = 'pre-wrap';
    p.textContent = label+': '+(value || 'Not recorded');notes.append(p);
  };
  const fields = visit.snapshot?.fields;
  if (fields) text('Patient at encounter', [fields['patient-name'],ageDescription(fields),fields['patient-sex']].filter(Boolean).join(' · '));
  if (fields?.['patient-ongoing-notes']) text('Ongoing information at encounter',fields['patient-ongoing-notes']);
  for (const [label,key,field] of [
    ['Presenting complaints','chiefComplaints','clinical-chief-complaints'],
    ['Associated complaints','asooComplaints','clinical-asoo-complaints'],
    ['History','history','clinical-history'],['Previous consultation','previousConsultation','clinical-prev-consultation'],
    ['Family history','familyHistory','clinical-family-history'],['Medication / allergy history','drugHistory','clinical-drug-history'],
    ['Assessment','diagnosis','clinical-summary'],['Investigations','investigations','order-investigations'],
    ['Advice','advice','order-advice'],['Follow-up','followup','order-followup-date']
  ]) text(label, fields ? fields[field] : visit[key]);
  const vitals = fields ? ['bp','pulse','temp','spo2','weight','rbs'].map(key=>key+': '+(fields['vitals-'+key] || 'Not recorded')) : Object.entries(visit.vitals || {}).map(([key,value])=>key+': '+value);
  text('Vitals',vitals.join(' · '));
  for (const [index,med] of (visit.snapshot?.medications || visit.medications || []).entries()) {
    text('Medicine '+(index+1),[med.brand,med.generic,med.form,med.dose,med.timing,med.when,med.duration,med.instructions].filter(Boolean).join(' · '));
  }
  item.append(notes);
  if (visit.status === 'issued') {
    appendIssuedActions(item,patient,visit);
    const repeat = document.createElement('button');repeat.type='button';repeat.className='patient-choice';
    repeat.textContent='Repeat medicines into new draft';repeat.onclick=()=>repeatPrescription(patient.id,visit.id);item.append(repeat);
  } else if (visit.status === 'draft' && visit.snapshot) {
    const resume=document.createElement('button');resume.type='button';resume.className='patient-choice';
    resume.textContent=`Resume draft · ${visit.date} ${visit.time}`;
    resume.onclick=()=>{
      const draft={schemaVersion:1,id:visit.id,patientId:patient.id,createdAt:visit.createdAt,amends:visit.amends,copiedFrom:visit.copiedFrom,content:structuredClone(visit.snapshot)};
      if (!validDraft(draft)) {showToast('This draft snapshot cannot be opened.','error');return;}
      if (!resetEncounterForm()) return;
      restoreDraftContent(draft);flushDraft();switchTab('consultation');
    };
    item.append(resume);
  }
  card.append(item);
}
function repeatPrescription(patientId, encounterId) {
  const patient=patientDatabase[patientId], source=patient?.visits.find(v=>v.id===encounterId && v.status==='issued');
  if (!source || !validDraft({schemaVersion:1,id:source.id,patientId,createdAt:source.createdAt,content:source.snapshot})) {
    showToast('A valid issued snapshot is required to repeat medicines.','error');return false;
  }
  if (!confirm('Copy medicines into a new consultation? Review every medicine, dose and duration. Previous observations, vitals and follow-up will not be copied.')) return false;
  if (!loadPatientRecord(patientId)) return false;
  // Age and medication/allergy history require a fresh review; they may be outdated.
  for (const id of ['patient-age','clinical-drug-history','clinical-family-history','order-followup-date']) document.getElementById(id).value='';
  prescriptionCart=structuredClone(source.snapshot.medications);
  currentDraft.copiedFrom=source.id;
  renderCart();syncPrescriptionPreview();
  const saved=flushDraft();switchTab('consultation');
  if (saved) draftStatus('Copied medicines · Review required · Saved on this device');
  showToast('Medicines copied. Review current age, allergies, medicines and all instructions before finalizing.','warning');
  return saved;
}
