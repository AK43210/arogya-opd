// Issued output is captured once; reprints never consult the current form.
function finalizeEncounter() {
  if (!validatePrescription()) return false;
  if (!confirm('Finalize this prescription after reviewing all patient details, medicines and instructions? Issued versions cannot be edited; corrections require an amendment.')) return false;
  if (!saveCurrentEncounter()) return false;
  const before = structuredClone(patientDatabase);
  const visit = patientDatabase[activePatientId].visits.find(v => v.id === currentDraft.id);
  visit.status = 'issued';
  visit.issuedAt = new Date().toISOString();
  visit.issuedBy = visit.snapshot.clinic.docName;
  if (currentDraft.amends) visit.amends = currentDraft.amends;
  visit.documentHTML = prescriptionDocument(visit.snapshot, visit);
  if (!savePatientsToStorage()) { patientDatabase = before; return false; }
  renderArchiveList();
  draftStatus('Issued · Saved to History. Use History to reprint or amend.');
  showToast('Prescription issued. Open the saved version in History.', 'success');
  return true;
}

function appendIssuedActions(card, patient, visit) {
  const label = document.createElement('p');
  label.textContent = `Issued · ${visit.date} ${visit.time} · ${visit.issuedBy || 'Clinician'}${visit.amends ? ' · Amendment of ' + visit.amends : ''}`;
  card.append(label);
  const view = document.createElement('button');
  view.type = 'button'; view.className = 'patient-choice'; view.textContent = 'View / print issued prescription';
  view.onclick = () => {
    if (typeof visit.documentHTML !== 'string') { showToast('Saved output unavailable.', 'error'); return; }
    const dialog = document.createElement('dialog');
    dialog.style.cssText = 'width:95vw;max-width:900px;height:90vh;padding:12px';
    const frame = document.createElement('iframe');
    frame.title = 'Issued prescription'; frame.sandbox = 'allow-same-origin allow-modals';
    frame.style.cssText = 'width:100%;height:80%;border:0'; frame.srcdoc = visit.documentHTML;
    const close = document.createElement('button'); close.textContent = 'Close'; close.onclick = () => dialog.close();
    const print = document.createElement('button'); print.textContent = 'Print / Save PDF'; print.className = close.className = 'patient-choice';
    print.onclick = () => {
      if (window.AndroidNative?.printPrescriptionHtml) AndroidNative.printPrescriptionHtml(visit.documentHTML);
      else { frame.contentWindow.focus(); frame.contentWindow.print(); }
    };
    dialog.append(close, print, frame); document.body.append(dialog);
    dialog.addEventListener('close', () => dialog.remove()); dialog.showModal();
  };
  const amend = document.createElement('button');
  amend.type = 'button'; amend.className = 'patient-choice'; amend.textContent = 'Create amendment';
  amend.onclick = () => {
    const draft = {schemaVersion:1, id:'enc_' + newPatientId(), patientId:patient.id,
      createdAt:new Date().toISOString(), amends:visit.id, content:structuredClone(visit.snapshot)};
    if (!validDraft(draft)) { showToast('Saved snapshot cannot be opened.', 'error'); return; }
    if (!resetEncounterForm()) return;
    restoreDraftContent(draft); flushDraft(); switchTab('consultation');
    showToast('Amendment draft: review all details before finalizing.', 'info');
  };
  card.append(view, amend);
}
