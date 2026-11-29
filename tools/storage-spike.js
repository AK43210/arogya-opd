/* Isolated 0.5 experiment. Not loaded by the application or service worker. */
(function (scope) {
  'use strict';
  const request = req => new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const complete = tx => new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
    tx.onerror = () => {}; // Abort is the final transaction outcome.
  });
  function activeState(value) {
    if (value === undefined) return {revision: 0, data: null};
    if (!value || !Number.isSafeInteger(value.revision) || value.revision < 1 || !Object.hasOwn(value, 'data')) throw Error('Unreadable active storage retained');
    return value;
  }
  async function open(name) {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('state');
    const db = await request(req);
    db.onversionchange = () => db.close();
    return {
      close: () => db.close(),
      async recovery() {
        const tx = db.transaction('state','readonly'), done = complete(tx), store = tx.objectStore('state');
        const activeRequest = request(store.get('active')), stagedRequest = request(store.get('staged'));
        const [active,staged] = await Promise.all([activeRequest,stagedRequest]);await done;
        return {app:'ArogyaDevelopmentStorageRecovery',version:1,exportedAt:new Date().toISOString(),active:active ?? null,staged:staged ?? null};
      },
      async retainedSource() {
        const tx = db.transaction('state', 'readonly'), done = complete(tx);
        const staged = await request(tx.objectStore('state').get('staged'));
        await done;
        return staged?.raw ?? null;
      },
      async read() {
        const tx = db.transaction('state', 'readonly'), done = complete(tx);
        const value = await request(tx.objectStore('state').get('active'));
        await done;
        return activeState(value);
      },
      async commit(expectedRevision, data) {
        if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0 || expectedRevision >= Number.MAX_SAFE_INTEGER) throw Error('Invalid expected revision');
        const tx = db.transaction('state', 'readwrite'), done = complete(tx);
        // Attach a rejection handler before any request can abort the transaction.
        done.catch(() => {});
        try {
          const store = tx.objectStore('state');
          const previous = activeState(await request(store.get('active')));
          if (previous.revision !== expectedRevision) throw Error('Storage conflict: reload before saving');
          const next = {revision: expectedRevision + 1, data};
          await request(store.put(next, 'active'));
          await done;
          return next;
        } catch (error) {
          try { tx.abort(); } catch {}
          await done.catch(() => {});
          throw error;
        }
      },
      async stageLegacy(raw, validate) {
        // Parse/validate before starting a write transaction. Retain the exact source.
        const data = JSON.parse(raw);
        validate(data);
        const tx = db.transaction('state', 'readwrite'), done = complete(tx);
        done.catch(() => {});
        try {
          const store = tx.objectStore('state');
          if (await request(store.get('active')) !== undefined) throw Error('Destination already active');
          const staged = {schemaVersion: 1, raw, data};
          await request(store.put(staged, 'staged'));
          await done;
        } catch (error) {
          try { tx.abort(); } catch {}
          await done.catch(() => {});
          throw error;
        }
      },
      async activateLegacy(currentRaw, validate) {
        const tx = db.transaction('state', 'readwrite'), done = complete(tx);
        done.catch(() => {});
        try {
          const store = tx.objectStore('state');
          if (await request(store.get('active')) !== undefined) throw Error('Destination already active');
          const staged = await request(store.get('staged'));
          if (!staged || staged.raw !== currentRaw) throw Error('Legacy source changed; stage again');
          validate(staged.data);
          if (JSON.stringify(JSON.parse(staged.raw)) !== JSON.stringify(staged.data)) throw Error('Staging verification failed');
          await request(store.put({revision: 1, data: staged.data}, 'active'));
          // Keep staged raw contents for recovery, including after activation.
          await done;
        } catch (error) {
          try { tx.abort(); } catch {}
          await done.catch(() => {});
          throw error;
        }
      }
    };
  }
  scope.StorageSpike = {open};
})(globalThis);
