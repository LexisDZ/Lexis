/** Run inside the page: every store put together the way a backup shows it. Opens no version of its own, so it never upgrades anything. */
export function readState() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('lexis-offline-v1'), stores = ['events', 'catalog', 'readings', 'tutor', 'mistakes', 'progress', 'audio'];
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result, tx = db.transaction(['learning', ...stores], 'readonly'), got = {};
      const ask = (name, store, method, key) => { const wish = key === undefined ? tx.objectStore(store)[method]() : tx.objectStore(store)[method](key); wish.onsuccess = () => { got[name] = wish.result; }; };
      for (const key of ['core', 'batches', 'hooks', 'known', 'chat', 'icons']) ask(key, 'learning', 'get', key);
      for (const store of stores) { ask(store, store, 'getAll'); ask(store + 'Keys', store, 'getAllKeys'); }
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => {
        db.close();
        const core = got.core ? JSON.parse(got.core) : { schema: 1 }, rows = (name, type) => got[name].filter((row) => !type || row.type === type).flatMap((row) => row.sealed ? JSON.parse(row.sealed).map(([n, value]) => ({ n, value })) : [row]).sort((a, b) => a.n - b.n).map((row) => row.value);
        const sounds = new Map(got.audioKeys.map((id, at) => [id, got.audio[at]]));
        resolve({
          schema: 1, batches: got.batches ?? [], progress: Object.fromEntries(got.progressKeys.map((id, at) => [id, got.progress[at]])), attempts: rows('events', 'attempt'), mistakes: rows('mistakes'), ...(core.restoreEpoch ? { restoreEpoch: core.restoreEpoch } : {}),
          ...(core.extension ? { extension: { ...core.extension, catalog: rows('catalog'), events: rows('events', 'practice').map(({ audio, ...event }) => audio ? { ...event, audio_data: sounds.get(event.id) } : event), hooks: got.hooks ?? {}, readings: rows('readings'), tutor: rows('tutor'), ...(got.known ? { known: got.known } : {}), ...(got.chat ? { chat: got.chat } : {}), ...(got.icons ? { icons: got.icons } : {}) } } : {}),
        });
      };
    };
  });
}
/** Run inside the page: leaves the given state as a release before 0.8.0 kept it. Reload afterwards, and the app takes it over. */
export function writeOldState(state) {
  return new Promise((resolve, reject) => {
    const gone = indexedDB.deleteDatabase('lexis-offline-v1');
    gone.onerror = () => reject(gone.error);
    gone.onsuccess = () => {
      const request = indexedDB.open('lexis-offline-v1', 2);
      request.onerror = () => reject(request.error);
      request.onupgradeneeded = () => { request.result.createObjectStore('learning'); request.result.createObjectStore('events', { keyPath: 'id' }); };
      request.onsuccess = () => { const db = request.result, tx = db.transaction('learning', 'readwrite'); tx.objectStore('learning').put(state, 'state'); tx.oncomplete = () => { db.close(); resolve(); }; tx.onabort = () => reject(tx.error); };
    };
  });
}
/** The same for a page that is reached by sending source text. */
export const source = (run, ...args) => `(${run})(${args.map((arg) => JSON.stringify(arg)).join(',')})`;
/** Run inside the page: changes the plan behind the app's back. Another revision makes it read everything again. */
export function patchProfile(patch) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('lexis-offline-v1');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => { const db = request.result, tx = db.transaction('learning', 'readwrite'), store = tx.objectStore('learning'), get = store.get('core'); get.onsuccess = () => { const core = JSON.parse(get.result); Object.assign(core.extension.profile, patch); store.put(JSON.stringify(core), 'core'); store.put('patched-' + Math.random(), 'revision'); }; tx.oncomplete = () => { db.close(); resolve(); }; tx.onabort = () => reject(tx.error); };
  });
}
/** Run inside the page: forgets saved answers of one agent. */
export function forgetAnswers(agent) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('lexis-offline-v1');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => { const db = request.result, tx = db.transaction(['learning', 'tutor'], 'readwrite'), store = tx.objectStore('tutor'), all = store.getAll(); all.onsuccess = () => { for (const row of all.result) if (row.value?.agent === agent) store.delete(row.id); tx.objectStore('learning').put('patched-' + Math.random(), 'revision'); }; tx.oncomplete = () => { db.close(); resolve(); }; tx.onabort = () => reject(tx.error); };
  });
}
/** A picture for people to look at. A sync client that holds the old file is no reason for a check to fail. */
export const picture = (page, options) => page.screenshot(options).catch((error) => { if (!/EBUSY|EPERM/.test(error.message)) throw error; });
