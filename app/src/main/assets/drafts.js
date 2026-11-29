// A single recoverable working consultation. Writes are synchronous and debounced;
// there is no in-flight asynchronous write that can commit an older form.
const DRAFT_KEY = 'arogya_working_draft_v1';
const DRAFT_FIELDS = [
  'patient-mobile', 'patient-name', 'patient-age', 'patient-sex', 'patient-abha',
  'patient-occupation', 'patient-address', 'vitals-bp', 'vitals-pulse', 'vitals-temp',
  'vitals-spo2', 'vitals-weight', 'vitals-rbs', 'clinical-chief-complaints',
  'clinical-asoo-complaints', 'clinical-history', 'clinical-prev-consultation',
  'clinical-family-history', 'clinical-drug-history', 'clinical-summary',
  'order-investigations', 'order-advice', 'order-followup-date'
];
let currentDraft, draftTimer, draftReady = false, lastDraftRaw = null;
let observedContent = '', draftBlocked = false;
const draftStatus = text => { document.getElementById('draft-status').textContent = text; };

function captureDraftContent() {
  refreshAgeInputs();
  return {
    fields: Object.fromEntries([...DRAFT_FIELDS,...OPTIONAL_DRAFT_FIELDS].map(id => [id, document.getElementById(id).value])),
    medications: structuredClone(prescriptionCart), clinic: structuredClone(clinicConfig),
    output: {language: currentPatientLang, stationeryMode, letterheadMargin,
      sections: structuredClone(rxSectionVisibility)}
  };
}

function beginDraft() {
  clearTimeout(draftTimer);
  currentDraft = {schemaVersion: 1, id: 'enc_' + newPatientId(), patientId: null,
    createdAt: new Date().toISOString()};
  observedContent = JSON.stringify(captureDraftContent());
  draftStatus('New consultation');
}

function draftHasContent(content = captureDraftContent()) {
  return content.medications.length || Object.values(content.fields).some(v => v.trim());
}

function checkDraftOwnership() {
  if (draftBlocked || localStorage.getItem(DRAFT_KEY) !== lastDraftRaw) {
    throw Error('Draft changed in another tab. Reload to recover it before saving.');
  }
}

function flushDraft() {
  clearTimeout(draftTimer);
  if (!draftReady) return false;
  try {
    checkDraftOwnership();
    const content = captureDraftContent();
    if (content.fields['patient-age-date'] > localCalendarDate()) throw Error('Age observation date cannot be in the future.');
    const next = {...currentDraft, patientId: activePatientId || currentDraft.patientId,
      updatedAt: new Date().toISOString(), content};
    if (!validDraft(next)) throw Error('Consultation contains invalid data. Review the entries before saving.');
    const raw = JSON.stringify(next);
    localStorage.setItem(DRAFT_KEY, raw);
    lastDraftRaw = raw;
    currentDraft = next;
    observedContent = JSON.stringify(content);
    draftStatus('Saved on this device · Draft');
    return true;
  } catch (error) {
    draftStatus('Save failed · ' + error.message);
    return false;
  }
}

function scheduleDraftSave() {
  if (!draftReady) return;
  const content = captureDraftContent();
  const fingerprint = JSON.stringify(content);
  if (fingerprint === observedContent) return;
  observedContent = fingerprint;
  clearTimeout(draftTimer);
  draftStatus('Saving…');
  draftTimer = setTimeout(flushDraft, 350);
}

function discardCurrentDraft() {
  if (!draftReady) return false;
  if (draftHasContent() && !confirm('Start a new consultation? This discards the working draft. Any draft already saved to History remains there.')) return false;
  try {
    checkDraftOwnership();
    localStorage.removeItem(DRAFT_KEY);
    lastDraftRaw = null;
    clearTimeout(draftTimer);
    return true;
  } catch (error) {
    draftStatus('Save failed · ' + error.message);
    return false;
  }
}

function restoreDraftContent(draft) {
  for (const id of DRAFT_FIELDS) document.getElementById(id).value = draft.content.fields[id];
  for (const id of OPTIONAL_DRAFT_FIELDS) document.getElementById(id).value=draft.content.fields[id] || (id==='patient-age-unit' ? 'years' : '');
  if (!Object.hasOwn(draft.content.fields,'patient-age-date') && draft.content.fields['patient-age']) {
    document.getElementById('patient-age-date').value=new Date(draft.createdAt).toLocaleDateString('en-CA');
  }
  document.getElementById('patient-age').disabled=!!draft.content.fields['patient-dob'];
  prescriptionCart = structuredClone(draft.content.medications);
  activePatientId = draft.patientId;
  currentDraft = draft;
  // Clinic configuration remains global; the saved draft retains the snapshot
  // from its most recent write. Issued versions retain their own clinic snapshot.
  const output = draft.content.output;
  currentPatientLang = output.language;
  document.getElementById('patient-lang-select').value = currentPatientLang;
  letterheadMargin = output.letterheadMargin;
  setStationeryMode(output.stationeryMode);
  updateLetterheadMargin(letterheadMargin);
  rxSectionVisibility = structuredClone(output.sections);
  for (const [key, value] of Object.entries(rxSectionVisibility)) {
    document.getElementById('toggle-show-' + key).checked = value;
  }
  document.getElementById('returning-patient-badge').classList.toggle('hidden', !activePatientId);
  renderCart();
  syncPrescriptionPreview();
  observedContent = JSON.stringify(captureDraftContent());
  draftStatus(draft.copiedFrom ? 'Copied medicines · Review required · Saved on this device' : 'Recovered draft · Saved on this device');
}

window.addEventListener('DOMContentLoaded', () => {
  beginDraft();
  try {
    lastDraftRaw = localStorage.getItem(DRAFT_KEY);
    if (lastDraftRaw) {
      const draft = JSON.parse(lastDraftRaw);
      if (!validDraft(draft)) throw Error('Unreadable draft retained. Export your records before clearing browser storage.');
      if (confirm('Resume the consultation draft saved on this device? Choose Cancel to discard it.')) {
        restoreDraftContent(draft);
      } else {
        localStorage.removeItem(DRAFT_KEY);
        lastDraftRaw = null;
      }
    }
    draftReady = true;
  } catch (error) {
    draftBlocked = true;
    draftStatus('Recovery failed · ' + error.message);
  }
});

// Click handling includes chips, templates, and medicine controls which change
// state programmatically without dispatching an input event.
for (const event of ['input', 'change', 'click']) {
  document.addEventListener(event, () => queueMicrotask(scheduleDraftSave));
}
window.addEventListener('pagehide', () => { if (draftReady && (draftHasContent() || lastDraftRaw !== null)) flushDraft(); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && draftReady && (draftHasContent() || lastDraftRaw !== null)) flushDraft();
});
window.addEventListener('storage', event => {
  if (event.key === DRAFT_KEY || event.key === null) {
    draftBlocked = true;
    clearTimeout(draftTimer);
    draftStatus('Save failed · Draft changed in another tab. Reload before continuing.');
  }
});
