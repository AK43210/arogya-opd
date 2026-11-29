// Keep the current asset set until the clinician explicitly saves and reloads.
let appUpdateRegistration, applyingAppUpdate = false;
function offerAppUpdate(registration) {
  if (!registration.waiting || !navigator.serviceWorker.controller) return;
  let banner = document.getElementById('app-update-prompt');
  if (!banner) {
    banner = document.createElement('aside');
    banner.id = 'app-update-prompt';
    banner.className = 'fixed bottom-4 left-4 right-4 z-50 bg-white border border-blue-300 rounded-xl p-4 shadow-xl';
    banner.setAttribute('aria-label', 'Application update');
    banner.innerHTML = '<p role="status">An update is ready. Save the working draft on this device and reload to apply it.</p><button type="button" class="px-4 py-2 bg-blue-700 text-white rounded-lg mt-2">Save draft &amp; update</button>';
    banner.querySelector('button').addEventListener('click', applyAppUpdate);
    document.body.appendChild(banner);
  }
  appUpdateRegistration = registration;
}
async function applyAppUpdate() {
  const worker = appUpdateRegistration?.waiting;
  if (!worker || applyingAppUpdate) return;
  if (!flushDraft()) {
    showToast('Update paused: the working draft could not be saved. Resolve the save failure first.', 'error');
    return;
  }
  applyingAppUpdate = true;
  const channel = new MessageChannel();
  const timeout = setTimeout(() => {
    applyingAppUpdate = false;
    showToast('Update did not respond. Try again when ready.', 'warning');
    channel.port1.close();
  }, 10000);
  channel.port1.onmessage = event => {
    clearTimeout(timeout);
    channel.port1.close();
    if (!event.data.ok) {
      applyingAppUpdate = false;
      showToast(event.data.message, 'warning');
    }
  };
  worker.postMessage({type: 'APPLY_UPDATE'}, [channel.port2]);
}
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!applyingAppUpdate) return;
    // Capture input entered while the worker was activating as well.
    if (flushDraft()) location.reload();
    else {
      applyingAppUpdate = false;
      showToast('Update activated, but reload paused because saving failed. Keep this window open and save your draft before reloading.', 'error');
    }
  });
  window.addEventListener('load', async () => {
    try {
      const registration = await navigator.serviceWorker.register('./sw.js', {updateViaCache: 'none'});
      offerAppUpdate(registration);
      registration.addEventListener('updatefound', () => {
        const worker = registration.installing;
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'installed') offerAppUpdate(registration);
        });
      });
    } catch (error) {
      console.warn('Offline worker unavailable');
    }
  });
}
