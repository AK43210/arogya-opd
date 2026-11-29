// Calendar-only dates avoid timezone shifts in DOB and age observations.
const OPTIONAL_DRAFT_FIELDS = ['patient-dob','patient-age-unit','patient-age-date','patient-ongoing-notes'];
function localCalendarDate() {
  const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function validCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date=new Date(value+'T00:00:00Z');return Number.isFinite(+date) && date.toISOString().slice(0,10)===value;
}
function validAgeFields(fields) {
  if (!OPTIONAL_DRAFT_FIELDS.some(key=>Object.hasOwn(fields,key))) return true; // Original years-only snapshots.
  if (!OPTIONAL_DRAFT_FIELDS.every(key=>typeof fields[key]==='string')) return false;
  const dob=fields['patient-dob'], age=fields['patient-age'], date=fields['patient-age-date'];
  if (!['','years','months','days'].includes(fields['patient-age-unit'])) return false;
  if (dob && (!validCalendarDate(dob) || !validCalendarDate(date) || dob>date)) return false;
  if (date && !validCalendarDate(date)) return false;
  if (age && (!/^\d+(\.\d+)?$/.test(age) || !Number.isFinite(Number(age)) || Number(age)>150*({years:1,months:12,days:366}[fields['patient-age-unit'] || 'years']) || !validCalendarDate(date))) return false;
  return !(dob && age);
}
function ageDescription(fields) {
  const dob=fields['patient-dob'], date=fields['patient-age-date'];
  if (dob && validCalendarDate(dob) && validCalendarDate(date) && dob<=date) {
    const [by,bm,bd]=dob.split('-').map(Number), [y,m,d]=date.split('-').map(Number);
    const months=(y-by)*12+m-bm-(d<bd?1:0);
    const days=Math.round((Date.parse(date+'T00:00:00Z')-Date.parse(dob+'T00:00:00Z'))/86400000);
    return `${months>=24 ? Math.floor(months/12)+' years' : months>=1 ? months+' months' : days+' days'} · DOB ${dob}`;
  }
  return fields['patient-age'] ? `${fields['patient-age']} ${fields['patient-age-unit'] || 'years'}${date ? ' · observed '+date : ''}` : 'Age not recorded';
}
function validatePatientExtensions(patient) {
  for(const key of ['dob','ongoingNotes','ageUnit','ageObservedOn']) if(patient[key]!==undefined && typeof patient[key]!=='string') throw Error('Invalid patient demographics.');
  if(patient.dob && !validCalendarDate(patient.dob)) throw Error('Invalid date of birth.');
  if(patient.ageObservedOn && !validCalendarDate(patient.ageObservedOn)) throw Error('Invalid age observation date.');
  if(patient.ageUnit && !['years','months','days'].includes(patient.ageUnit)) throw Error('Invalid age unit.');
}
function refreshAgeInputs() {
  const dob=document.getElementById('patient-dob').value;
  const age=document.getElementById('patient-age');
  if(dob) age.value='';
  age.disabled=!!dob;
  if((dob || age.value) && !document.getElementById('patient-age-date').value) document.getElementById('patient-age-date').value=localCalendarDate();
}
