    function openClinicSettingsModal() {
      document.getElementById('cfg-doc-name').value = clinicConfig.docName;
      document.getElementById('cfg-doc-degree').value = clinicConfig.docDegree;
      document.getElementById('cfg-doc-reg').value = clinicConfig.docReg;
      document.getElementById('cfg-clinic-name').value = clinicConfig.clinicName;
      document.getElementById('cfg-clinic-tagline').value = clinicConfig.clinicTagline;
      document.getElementById('cfg-clinic-address').value = clinicConfig.clinicAddress;
      document.getElementById('cfg-clinic-contact').value = clinicConfig.clinicContact;
      document.getElementById('clinic-settings-modal').classList.remove('hidden');
      document.getElementById('cfg-doc-name').focus();
    }

    function closeClinicSettingsModal() {
      document.getElementById('clinic-settings-modal').classList.add('hidden');
    }

    function saveClinicSettings() {
      const next = Object.fromEntries(Object.entries({docName:'cfg-doc-name',docDegree:'cfg-doc-degree',docReg:'cfg-doc-reg',clinicName:'cfg-clinic-name',clinicTagline:'cfg-clinic-tagline',clinicAddress:'cfg-clinic-address',clinicContact:'cfg-clinic-contact'})
        .map(([key,id]) => [key,document.getElementById(id).value.trim()]));
      if (!next.docName || !next.docReg || !next.clinicName) {
        showToast('Enter clinic name, doctor name and registration number.', 'error');
        return false;
      }
      try { writeRecordStore('arogya_clinic_config', JSON.stringify(next)); }
      catch (error) { showToast('Clinic settings could not be saved. Please retry.', 'error'); return false; }
      clinicConfig = next;
      applyClinicConfigToUI();
      closeClinicSettingsModal();
      scheduleDraftSave();
      showToast('Clinic & Doctor profile saved on this device.', 'success');
      return true;
    }

    function applyClinicConfigToUI() {
      document.getElementById('header-doc-name').innerText = clinicConfig.docName || 'Clinic settings';
      document.getElementById('header-doc-reg').innerText = clinicConfig.docReg ? `${clinicConfig.docReg ? 'Reg: '+clinicConfig.docReg : ''}` : '';
      document.getElementById('clinic-setup-prompt').classList.toggle('hidden', Boolean(clinicConfig.docName && clinicConfig.docReg && clinicConfig.clinicName));
      syncPrescriptionPreview();
    }
