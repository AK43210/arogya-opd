// Versioned record-shape validation, independent of DOM rendering and storage.
const recordObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const recordText = value => typeof value === 'string';
const recordId = value => recordText(value) && /^[\w-]+$/.test(value) && !['__proto__','prototype','constructor'].includes(value);
const encounterId = value => recordText(value) && /^enc_[\w-]+$/.test(value);
const recordTimestamp = value => recordText(value) && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value));
const CLINIC_FIELDS = ['docName','docReg','docDegree','clinicName','clinicTagline','clinicAddress','clinicContact'];
function validClinic(value) {
  return recordObject(value) && CLINIC_FIELDS.every(key => recordText(value[key]));
}
function validMedication(value, snapshot = false) {
  if (!recordObject(value) || !recordText(value.brand)) return false;
  const fields = ['id','generic','form','dose','timing','when','duration','instructions'];
  return ['defaultDose','defaultTiming','defaultWhen','defaultDuration'].every(key => value[key] === undefined || recordText(value[key])) && fields.every(key => value[key] === undefined ? !snapshot || key === 'instructions' : recordText(value[key]));
}
function validDraft(draft) {
  const c = draft?.content, o = c?.output;
  return recordObject(draft) && draft.schemaVersion === 1 && encounterId(draft.id) &&
    (draft.patientId === null || recordText(draft.patientId) && /^p_[\w-]+$/.test(draft.patientId)) &&
    recordTimestamp(draft.createdAt) && (draft.updatedAt === undefined || recordTimestamp(draft.updatedAt)) &&
    (draft.copiedFrom == null || encounterId(draft.copiedFrom) && draft.copiedFrom !== draft.id) &&
    (draft.amends == null || encounterId(draft.amends) && draft.amends !== draft.id) &&
    recordObject(c) && recordObject(c.fields) && DRAFT_FIELDS.every(id => recordText(c.fields[id])) && validAgeFields(c.fields) &&
    validClinic(c.clinic) && Array.isArray(c.medications) && c.medications.every(m => validMedication(m,true)) &&
    recordObject(o) && ['blank','letterhead'].includes(o.stationeryMode) &&
    ['number','string'].includes(typeof o.letterheadMargin) && Number(o.letterheadMargin) >= 30 && Number(o.letterheadMargin) <= 95 &&
    recordText(o.language) && Object.hasOwn(TRANSLATIONS,o.language) && recordObject(o.sections) &&
    Object.keys(o.sections).length === 5 && ['vitals','chief','diag','labs','advice'].every(k => typeof o.sections[k] === 'boolean');
}
function validTimezone(value) {
  if (!recordText(value)) return false;
  try { new Intl.DateTimeFormat('en',{timeZone:value}); return true; } catch { return false; }
}
function validateEncounter(visit, patientId) {
  if (!recordObject(visit) || !Array.isArray(visit.medications) || !visit.medications.every(m => validMedication(m))) throw Error('Invalid consultation medicines.');
  for (const key of ['date','time','chiefComplaints','asooComplaints','history','previousConsultation','diagnosis','investigations','advice','followup']) {
    if (visit[key] !== undefined && !recordText(visit[key])) throw Error('Invalid consultation text.');
  }
  if (visit.vitals !== undefined && (!recordObject(visit.vitals) || Object.values(visit.vitals).some(v => !recordText(v)))) throw Error('Invalid consultation vitals.');
  if (visit.status === undefined && visit.schemaVersion === undefined && visit.snapshot === undefined) return; // Legacy, never relabel as issued.
  if (!['draft','issued'].includes(visit.status) || visit.schemaVersion !== 1 ||
      !validDraft({schemaVersion:visit.schemaVersion,id:visit.id,patientId,createdAt:visit.createdAt,updatedAt:visit.updatedAt,amends:visit.amends,copiedFrom:visit.copiedFrom,content:visit.snapshot}) ||
      !validTimezone(visit.timezone) || !Number.isInteger(visit.utcOffsetMinutes) || Math.abs(visit.utcOffsetMinutes) > 840) throw Error('Invalid versioned consultation snapshot.');
  if (visit.status === 'issued' && (!recordTimestamp(visit.issuedAt) || !recordText(visit.issuedBy) || !visit.issuedBy.trim())) throw Error('Invalid issued consultation metadata.');
}
function validateEncounterLinks(patients) {
  const ids = new Set();
  for (const patient of Object.values(patients)) {
    const visits = new Map();
    for (const visit of patient.visits) {
      if (visit.id !== undefined) {
        if (!recordId(visit.id) || ids.has(visit.id)) throw Error('Duplicate or invalid encounter ID.');
        ids.add(visit.id); visits.set(visit.id,visit);
      }
    }
    for (const visit of patient.visits) {
      if (visit.copiedFrom != null) {
        const source=visits.get(visit.copiedFrom);
        if (!source || source.status !== 'issued' || source.id === visit.id) throw Error('Copied medicines must link to an issued encounter for the same patient.');
      }
      if (visit.amends == null) continue;
      const parent = visits.get(visit.amends);
      if (!parent || parent.status !== 'issued' || parent.id === visit.id) throw Error('Amendment must link to an issued encounter for the same patient.');
      const seen = new Set([visit.id]); let cursor = parent;
      while (cursor) {
        if (seen.has(cursor.id)) throw Error('Cyclic amendment history.');
        seen.add(cursor.id); cursor = cursor.amends ? visits.get(cursor.amends) : null;
      }
    }
  }
}
