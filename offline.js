/* Offline installation for Rock Image ID Key. Images remain separate files. */
(() => {
  'use strict';
  const config = window.ROCK_OFFLINE;
  const button = document.getElementById('offlineDownload');
  const status = document.getElementById('offlineStatus');
  const progress = document.getElementById('offlineProgress');
  const panel = document.getElementById('offlineControls');
  const summary = panel.querySelector('summary');
  let closeTimer;
  document.getElementById('downloadAudio')?.addEventListener('play', () => clearTimeout(closeTimer));
  function closePanel() {
    clearTimeout(closeTimer);
    panel.open = false;
    summary.focus();
  }
  document.getElementById('offlineClose').addEventListener('click', closePanel);
  panel.addEventListener('toggle', () => { if (!panel.open) clearTimeout(closeTimer); });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && panel.open) closePanel();
  });
  const base = new URL('./', location.href);
  const cacheName = 'rock-id-offline-' + encodeURIComponent(base.pathname) + '-' + config.version;
  const files = config.files.map(file => ({ ...file, absolute: new URL(file.url, base).href }));
  const totalBytes = files.reduce((sum, file) => sum + file.bytes, 0);
  let running = false;
  const mb = bytes => (bytes / 1024 / 1024).toFixed(1);
  const supported = location.protocol !== 'file:' && window.isSecureContext &&
    'serviceWorker' in navigator && 'caches' in window;

  function display(message, ready = false) {
    status.textContent = message;
    status.dataset.ready = String(ready);
    if (ready) window.dispatchEvent(new Event('rock-offline-ready'));
  }

  async function savedFiles(cache) {
    const keys = new Set((await cache.keys()).map(request => request.url));
    return files.filter(file => keys.has(file.absolute));
  }

  function workerVersion(worker) {
    return new Promise((resolve, reject) => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => { channel.port1.close(); reject(new Error('The offline helper did not respond. Reopen the app online and try again.')); }, 10000);
      channel.port1.onmessage = event => { clearTimeout(timer); channel.port1.close(); resolve(event.data.version); };
      worker.postMessage({ type: 'ROCK_OFFLINE_VERSION' }, [channel.port2]);
    });
  }

  async function ensureController() {
    const registration = await navigator.serviceWorker.register(new URL('sw.js', base).href, {
      scope: base.href, updateViaCache: 'none'
    });
    await registration.update();
    await navigator.serviceWorker.ready;
    const deadline = Date.now() + 45000;
    while (Date.now() < deadline) {
      const controller = navigator.serviceWorker.controller;
      if (controller && await workerVersion(controller).catch(() => '') === config.version) return controller;
      if (registration.waiting) registration.waiting.postMessage({ type: 'ROCK_SKIP_WAITING' });
      await new Promise(resolve => setTimeout(resolve, 250));
    }
    throw new Error('The offline helper is updating. Reopen the app online and try again.');
  }

  async function validResponse(response, file) {
    if (!response.ok) throw new Error('Could not download ' + file.url + ' (' + response.status + ').');
    const data = await response.clone().arrayBuffer();
    if (file.url.endsWith('.webp')) {
      const signature = new TextDecoder('ascii').decode(data.slice(0, 12));
      if (!signature.startsWith('RIFF') || signature.slice(8) !== 'WEBP' || data.byteLength !== file.bytes) {
        throw new Error('The image file is missing, incomplete, or out of date: ' + file.url);
      }
    } else if (!data.byteLength) throw new Error('An empty file was received: ' + file.url);
  }

  async function downloadFile(cache, file) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const abort = new AbortController();
      const timer = setTimeout(() => abort.abort(), 45000);
      try {
        const response = await fetch(file.absolute, {
          cache: 'reload', signal: abort.signal,
          headers: { 'X-Rock-Offline-Download': config.version }
        });
        await validResponse(response, file);
        await cache.put(file.absolute, response);
        return;
      } catch (error) {
        if (error.name === 'QuotaExceededError' || attempt === 2) throw error;
        await new Promise(resolve => setTimeout(resolve, 400 * (attempt + 1)));
      } finally { clearTimeout(timer); }
    }
  }

  async function initialStatus() {
    if (!supported) {
      display('Offline download requires the HTTPS website. Opening this HTML from Files cannot install it.');
      button.disabled = true;
      return;
    }
    try {
      const cache = await caches.open(cacheName);
      const saved = await savedFiles(cache);
      if (running) return;
      progress.max = files.length;
      progress.value = saved.length;
      if (saved.length === files.length && navigator.serviceWorker.controller &&
          await workerVersion(navigator.serviceWorker.controller) === config.version) {
        display('Ready offline — the app and all ' + config.imageCount + ' images are saved on this device.', true);
        button.textContent = 'Check offline download';
        summary.textContent = 'Ready offline ✓';
      } else {
        const remaining = saved.length ? ' ' + saved.length + '/' + files.length + ' files already saved.' : '';
        display('Full offline download: about ' + mb(totalBytes) + ' MB. Use Wi-Fi or mobile data and keep the app open.' + remaining);
        button.textContent = saved.length ? 'Resume offline download' : 'Download for offline use';
        window.dispatchEvent(new Event('rock-offline-needs-download'));
      }
    } catch (error) {
      display('Device storage could not be checked. Tap Download to try again.');
      window.dispatchEvent(new Event('rock-offline-needs-download'));
    }
  }

  button.addEventListener('click', async () => {
    if (running || !supported) return;
    clearTimeout(closeTimer);
    running = true;
    button.disabled = true;
    button.textContent = 'Preparing download…';
    display('Preparing offline storage. Keep this app open.');
    let completed = 0;
    let bytes = 0;
    try {
      const controller = await ensureController();
      if (navigator.storage && navigator.storage.persist) await navigator.storage.persist().catch(() => false);
      const cache = await caches.open(cacheName);
      const saved = await savedFiles(cache);
      completed = saved.length;
      bytes = saved.reduce((sum, file) => sum + file.bytes, 0);
      const existing = new Set(saved.map(file => file.absolute));
      const queue = files.filter(file => !existing.has(file.absolute));
      let next = 0;
      let failure = null;
      const update = () => {
        progress.max = files.length;
        progress.value = completed;
        button.textContent = 'Saving ' + completed + '/' + files.length;
        display('Saved ' + completed + '/' + files.length + ' files (' + mb(bytes) + '/' + mb(totalBytes) + ' MB). Keep the app open.');
      };
      update();
      async function worker() {
        while (!failure && next < queue.length) {
          const file = queue[next++];
          try { await downloadFile(cache, file); completed++; bytes += file.bytes; update(); }
          catch (error) { failure = error; }
        }
      }
      await Promise.all([worker(), worker(), worker()]);
      if (failure) throw failure;
      if ((await savedFiles(cache)).length !== files.length) throw new Error('Some files were not retained. Check free storage and try again.');
      if (await workerVersion(navigator.serviceWorker.controller) !== config.version) throw new Error('The offline helper changed. Reopen and check the download again.');
      progress.value = files.length;
      display('Ready offline — the app and all ' + config.imageCount + ' images are saved. You can now test in airplane mode with Wi-Fi off.', true);
      button.textContent = 'Check offline download';
      controller.postMessage({ type: 'ROCK_CLEAN_OLD_CACHES' });
      summary.textContent = 'Ready offline ✓';
      if (panel.open) closeTimer = setTimeout(() => {
        const guide = document.getElementById('downloadAudio');
        if (!guide || guide.paused) closePanel();
      }, 4000);
    } catch (error) {
      const reason = error.name === 'QuotaExceededError' ? 'Not enough device storage.' : error.message;
      display('Download incomplete. ' + reason + ' Saved files are kept; reconnect and tap Resume.');
      button.textContent = 'Resume offline download';
    } finally { running = false; button.disabled = false; }
  });

  window.addEventListener('offline', () => {
    if (status.dataset.ready !== 'true' && !running) display('You are offline. Reconnect to finish saving the complete app.');
  });
  window.addEventListener('online', () => { if (!running) initialStatus(); });
  initialStatus();
})();
