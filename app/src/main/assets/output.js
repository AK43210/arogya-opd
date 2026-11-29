// Canonical snapshot rendering and browser/native output adapters.
    function prescriptionDocument(content = captureDraftContent(), issued = null) {
      const clinicConfig = content.clinic, prescriptionCart = content.medications;
      const currentPatientLang = content.output.language, stationeryMode = content.output.stationeryMode;
      const letterheadMargin = content.output.letterheadMargin, rxSectionVisibility = content.output.sections;
      const e = escapeHTML;
      const val = id => String(content.fields[id] || '').trim();
      const lang = TRANSLATIONS[currentPatientLang] || TRANSLATIONS.en;
      const section = (title, text) => text ? `<section><h3>${e(title)}</h3><p>${e(text)}</p></section>` : '';
      const rows = prescriptionCart.map((m,i) => `<tr><td>${i+1}</td><td data-label="Medicine / dose"><b>${e(m.brand)}</b><br>${e(m.generic)}<br>${e(m.dose)}</td><td data-label="Timing">${e(m.timing)}<br>${e(lang.timing[m.timing] || '')}</td><td data-label="When to take">${e(m.when)}${currentPatientLang !== 'en' ? '<br>'+e(lang.when[m.when] || '') : ''}</td><td data-label="Duration">${e(m.duration)}</td><td data-label="Instructions">${e(m.instructions)}</td></tr>`).join('');
      const vitals = [['BP', 'vitals-bp', 'mmHg'],['Pulse','vitals-pulse','bpm'],['Temperature','vitals-temp','°F'],['SpO₂','vitals-spo2','%'],['Weight','vitals-weight','kg'],['RBS','vitals-rbs','mg/dL']].filter(x=>val(x[1])).map(x=>`${x[0]}: ${val(x[1])} ${x[2]}`).join(' · ');
      const date = new Date(issued?.issuedAt || Date.now()).toLocaleString('en-IN', {dateStyle:'medium', timeStyle:'short', timeZone: issued?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone});
      return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Prescription</title><style>
        @page { size:A4; margin:14mm; }
#pdf-document *{box-sizing:border-box}
#pdf-document{background:#fff;display:block;width:100%;padding-bottom:14px;margin:0;color:#172033;font:12px/1.5 Arial,sans-serif;overflow-wrap:anywhere}
#pdf-document header{display:flex;justify-content:space-between;gap:24px;border-bottom:2px solid #1d4ed8;padding-bottom:14px}
#pdf-document h1{font-size:22px;margin:0 0 4px;color:#163c86}
#pdf-document h2{font-size:16px;margin:0}
#pdf-document h3{font-size:12px;margin:0 0 4px;color:#163c86}
#pdf-document p{margin:3px 0;white-space:pre-wrap}
#pdf-document .doctor{text-align:left;flex:0 0 38%;min-width:0}
#pdf-document .patient{display:grid;grid-template-columns:1fr 1fr;gap:8px 24px;background:#f5f7fa;padding:12px;margin:16px 0}
#pdf-document section{margin:12px 0}
#pdf-document table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:11px;margin:16px 0}
#pdf-document th,#pdf-document td{border-bottom:1px solid #dce2ea;padding:8px 5px;vertical-align:top;text-align:left;overflow-wrap:anywhere}
#pdf-document th{background:#edf2f8;color:#163c86}
#pdf-document th:first-child{width:5%}
#pdf-document th:nth-child(2){width:28%}
#pdf-document th:nth-child(3){width:17%}
#pdf-document th:nth-child(4){width:18%}
#pdf-document th:nth-child(5){width:12%}
#pdf-document th:nth-child(6){width:20%}
#pdf-document thead{display:table-header-group}
#pdf-document tr{break-inside:avoid}
#pdf-document .signature{margin:42px 0 0 auto;width:220px;text-align:left;break-inside:avoid}
#pdf-document .signature div{border-top:1px solid #738096;padding-top:6px}
#pdf-document footer{border-top:1px solid #dce2ea;margin-top:22px;padding-top:8px;color:#738096;font-size:10px}
#pdf-document section{break-inside:avoid}
@media screen and (max-width:600px){
#pdf-document header{flex-direction:column;gap:12px}
#pdf-document table{font-size:12px}
#pdf-document thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
#pdf-document tbody,#pdf-document tr,#pdf-document td{display:block;width:100% !important}
#pdf-document tr{border:1px solid #dce2ea;border-radius:8px;margin-bottom:12px;padding:8px}
#pdf-document td{border:0;padding:3px 0}
#pdf-document td:first-child{color:#738096;font-weight:bold}
#pdf-document td[data-label]::before{content:attr(data-label) ': ';font-weight:bold;color:#163c86}
}
      </style></head><body><div id="pdf-document">
      ${stationeryMode === 'letterhead' ? `<div style="height:${Number(letterheadMargin)||60}mm"></div>` : `<header><div><h1>${e(clinicConfig.clinicName)}</h1>${section('',clinicConfig.clinicTagline)}<p>${e(clinicConfig.clinicAddress)}</p><p>${e(clinicConfig.clinicContact)}</p></div><div class="doctor"><h2>${e(clinicConfig.docName)}</h2><p>${e(clinicConfig.docDegree)}</p><p>Registration: ${e(clinicConfig.docReg)}</p></div></header>`}
      <div class="patient"><div><b>Patient</b><p>${e(val('patient-name'))}</p></div><div><b>Date</b><p>${e(date)}</p></div><div>${e(ageDescription(content.fields))} · ${e(val('patient-sex'))}</div><div>${val('patient-mobile') ? '+91 '+e(val('patient-mobile')) : ''}</div>${val('patient-address') ? `<div>${e(val('patient-address'))}</div>` : ''}</div>
      ${rxSectionVisibility.vitals ? section('Vitals',vitals) : ''}
      ${rxSectionVisibility.chief ? section('Presenting complaints',val('clinical-chief-complaints')) : ''}
      ${rxSectionVisibility.diag ? section('Assessment',val('clinical-summary')) : ''}
      ${section('Drug history / allergies',val('clinical-drug-history') || 'Not recorded')}
      <h2>℞</h2><table><thead><tr><th>#</th><th>Medicine / dose</th><th>Timing</th><th>When to take</th><th>Duration</th><th>Instructions</th></tr></thead><tbody>${rows || '<tr><td colspan="6">No medicines prescribed.</td></tr>'}</tbody></table>
      ${rxSectionVisibility.labs ? section('Investigations',val('order-investigations')) : ''}
      ${rxSectionVisibility.advice ? section('Advice',val('order-advice')) : ''}
      ${section('Follow-up',val('order-followup-date') ? new Date(val('order-followup-date')+'T00:00:00').toLocaleDateString('en-IN',{dateStyle:'medium'}) : '')}
      ${stationeryMode === 'letterhead' ? '' : `<div class="signature"><div>Doctor’s signature / seal</div><p>${e(clinicConfig.docName)}</p><p>${e(clinicConfig.docReg)}</p></div>`}<footer>${issued ? 'Issued · '+e(issued.id)+(issued.amends ? ' · Amendment of '+e(issued.amends) : '') : 'DRAFT — Not finalized'} · Created with Arogya</footer></div></body></html>`;
    }

    function validatePrescription() {
      const fields=captureDraftContent().fields;
      if (!validAgeFields(fields) || fields['patient-age-date'] > localCalendarDate()) {
        showToast('Review DOB, age unit and observation date before exporting or finalizing.', 'error');
        return false;
      }
      if (!document.getElementById('patient-name').value.trim()) {
        showToast('Enter the patient name before exporting.', 'error');
        return false;
      }
      if (!clinicConfig.docName || !clinicConfig.docReg || !clinicConfig.clinicName) {
        showToast('Add your clinic, doctor name and registration number in settings.', 'error');
        openClinicSettingsModal();
        return false;
      }
      return true;
    }

    function prescriptionFilename() {
      const name = document.getElementById('patient-name').value.trim().replace(/[^\p{L}\p{N}_-]/gu,'_').slice(0,60) || 'Patient';
      return `Prescription_${name}_${new Date().toLocaleDateString('en-CA')}.pdf`;
    }

    function printPrescription() {
      if (!validatePrescription()) return;
      const html = prescriptionDocument();
      if (window.AndroidNative && typeof AndroidNative.printPrescriptionHtml === 'function') {
        AndroidNative.printPrescriptionHtml(html);
        return;
      }
      // A separate document avoids hidden ancestors and app navigation in the printout.
      const frame = document.createElement('iframe');
      frame.style.cssText='position:fixed;width:800px;height:1px;left:-10000px;top:0;border:0';
      frame.onload=async () => {
        await frame.contentDocument.fonts.ready;
        frame.contentWindow.focus();
        frame.contentWindow.print();
      };
      document.querySelectorAll('iframe[data-print]').forEach(f=>f.remove());
      frame.dataset.print='true';
      frame.srcdoc=html;
      document.body.appendChild(frame);
    }

    async function downloadPrescriptionPDF() {
      if (!validatePrescription()) return;
      const html = prescriptionDocument();
      if (typeof html2pdf !== 'function') {
        showToast('PDF library unavailable. Use Print and choose Save as PDF.', 'error');
        return;
      }
      if (window.pdfExportBusy) return;
      window.pdfExportBusy = true;
      const frame=document.createElement('iframe');
      frame.style.cssText='position:fixed;left:-10000px;top:0;width:794px;height:1123px;border:0';
      document.body.appendChild(frame);
      try {
        showToast('Preparing PDF…','info');
        await new Promise(resolve=>{frame.onload=resolve;frame.srcdoc=html;});
        await frame.contentDocument.fonts.ready;
        // Run the renderer inside this document. Cross-document rendering uses the
        // application's scroll coordinates and can crop the exported prescription.
        const library = frame.contentDocument.createElement('script');
        library.src = new URL('vendor/html2pdf-0.10.1.min.js', document.baseURI).href;
        await new Promise((resolve,reject) => {
          library.onload=resolve; library.onerror=()=>reject(new Error('PDF library failed to load'));
          frame.contentDocument.head.appendChild(library);
        });
        frame.contentWindow.scrollTo(0,0);
        const scopedStyle = frame.contentDocument.createElement('style');
        scopedStyle.textContent = frame.contentDocument.querySelector('style').textContent;
        const sheet = frame.contentDocument.getElementById('pdf-document');
        sheet.prepend(scopedStyle);
        const worker = frame.contentWindow.html2pdf().set({margin:14,filename:prescriptionFilename(),image:{type:'jpeg',quality:.98},html2canvas:{scale:2,windowWidth:794,scrollX:0,scrollY:0},jsPDF:{unit:'mm',format:'a4',orientation:'portrait'},pagebreak:{mode:['css','legacy']}}).from(sheet);
        if (window.AndroidNative && typeof AndroidNative.savePrescriptionPdf === 'function') {
          const data = await worker.outputPdf('datauristring');
          AndroidNative.savePrescriptionPdf(data,prescriptionFilename());
        } else {
          const blob = await worker.outputPdf('blob');
          const url = URL.createObjectURL(blob);
          const download = document.createElement('a');
          download.href=url; download.download=prescriptionFilename();
          document.body.appendChild(download); download.click(); download.remove();
          setTimeout(()=>URL.revokeObjectURL(url),60000);
          showToast('PDF created. Check your downloads.','success');
        }
      } catch(error) {
        console.error('PDF export failed:', error.message);
        showToast('PDF could not be created. Use Print and choose Save as PDF.','error');
      } finally {frame.remove();window.pdfExportBusy=false;}
    }


// Let the page scroll as one surface, including long medicine lists.
window.addEventListener('DOMContentLoaded', () => {
  const frame = document.getElementById('prescription-preview');
  const fit = () => {
    const sheet = frame.contentDocument?.getElementById('pdf-document');
    if (sheet) frame.style.height = Math.max(400, sheet.scrollHeight + 32) + 'px';
  };
  frame.addEventListener('load', fit);
  let width = 0;
  new ResizeObserver(entries => {
    const next = entries[0].contentRect.width;
    if (next !== width) { width = next; fit(); }
  }).observe(frame);
});
