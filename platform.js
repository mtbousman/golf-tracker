/* Golf Tracker standalone platform layer.
   Stands in for the claude.ai artifact services the app was first built on:
   - db: rounds and courses kept in this browser's localStorage
   - user: the single golfer using this phone
   - sample: scorecard photo reading through your own photo-reading server */
(() => {
  const DATA = 'gt.data.v1', SET = 'gt.settings.v1', BK = 'gt.lastBackup';
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || '') ?? d } catch (e) { return d } };
  let data = read(DATA, {}) || {};
  let persisted = null, pendingRestore = null;
  const save = () => {
    try { localStorage.setItem(DATA, JSON.stringify(data)) }
    catch (e) { throw { code: 'quota_exceeded', message: 'Storage is full' } }
    if (persisted === null && navigator.storage && navigator.storage.persist)
      navigator.storage.persist().then(v => { persisted = v }).catch(() => {});
  };
  if (navigator.storage && navigator.storage.persisted) navigator.storage.persisted().then(v => { persisted = v }).catch(() => {});

  /* ---- db: same calls the app already makes ---- */
  const subs = new Set();
  const parentOf = p => p.split('/').slice(0, -1).join('/');
  const emit = col => setTimeout(() => subs.forEach(s => { if (s.col === col) s.fire() }), 0);
  const snapDoc = p => ({ id: p.split('/').pop(), exists: p in data, data: () => data[p], metadata: { fromCache: false, hasPendingWrites: false } });
  const docRef = p => ({
    id: p.split('/').pop(), path: p,
    async get() { return snapDoc(p) },
    async set(d) { data[p] = JSON.parse(JSON.stringify(d)); save(); emit(parentOf(p)) },
    async update(d) { if (!(p in data)) throw { code: 'invalid_argument' }; data[p] = { ...data[p], ...JSON.parse(JSON.stringify(d)) }; save(); emit(parentOf(p)) },
    async delete() { delete data[p]; save(); emit(parentOf(p)) },
    onSnapshot(cb) { const s = { col: parentOf(p), fire: () => cb(snapDoc(p)) }; subs.add(s); setTimeout(s.fire, 0); return () => subs.delete(s) },
    collection: c => colRef(p + '/' + c)
  });
  const colRef = col => ({
    path: col,
    doc: id => docRef(col + '/' + (id || Date.now().toString(36) + Math.random().toString(36).slice(2, 7))),
    async add(d) { const r = docRef(col + '/' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7)); await r.set(d); return r },
    onSnapshot(cb) {
      const s = { col, fire: () => { const docs = Object.keys(data).filter(k => parentOf(k) === col).map(snapDoc); cb({ docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false, hasPendingWrites: false }, docChanges: () => [] }) } };
      subs.add(s); setTimeout(s.fire, 0); return () => subs.delete(s)
    },
    async get() { const docs = Object.keys(data).filter(k => parentOf(k) === col).map(snapDoc); return { docs, size: docs.length, empty: !docs.length } }
  });
  const db = { doc: docRef, collection: colRef };

  /* ---- user: one golfer per phone ---- */
  const settings = () => read(SET, {}) || {};
  const user = {
    me: async () => ({ id: 'me', name: settings().name || '', email: null, isOwner: true, canEdit: true, avatarUrl: '', color: '#1d6b3c' }),
    id: async () => 'me', isOwner: async () => true, canEdit: async () => true, can: async () => true,
    profiles: async ids => Object.fromEntries([].concat(ids).map(i => [i, { id: i, name: i === 'me' ? settings().name || '' : '', isMe: i === 'me', guest: false, roles: null }]))
  };

  /* ---- sample: scorecard photos go to your photo-reading server ---- */
  async function shrink(file) {
    const max = 1568;
    let bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }) } catch (e) { throw { code: 'image_rejected' } }
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', 0.88);
    return { media_type: 'image/jpeg', data: url.slice(url.indexOf(',') + 1) };
  }
  function parseJson(t) {
    t = String(t || '').trim();
    try { return JSON.parse(t) } catch (e) {}
    const f = t.match(/```(?:json)?\s*([\s\S]*?)```/); if (f) { try { return JSON.parse(f[1]) } catch (e) {} }
    const a = t.search(/[{[]/), b = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'));
    if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)) } catch (e) {} }
    throw { code: 'invalid_json', text: t };
  }
  async function call(body, signal) {
    const c = settings();
    if (!c.url) throw { code: 'not_configured' };
    let r;
    try { r = await fetch(c.url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-app-key': c.key || '' }, body: JSON.stringify(body), signal }) }
    catch (e) { if (e && e.name === 'AbortError') throw { code: 'cancelled' }; throw { code: 'offline' } }
    if (r.status === 401) throw { code: 'bad_key' };
    if (r.status === 429) throw { code: 'rate_limited' };
    if (!r.ok) throw { code: 'upstream_error', message: await r.text().catch(() => '') };
    return r.json();
  }
  const sample = Object.assign(
    async (prompt, o = {}) => { const j = await call({ prompt, images: await Promise.all([...(o.images ? [].concat(o.images instanceof FileList ? [...o.images] : o.images) : [])].map(shrink)) }, o.signal); return { text: j.text || '', truncated: !!j.truncated } },
    {
      json: async (prompt, o = {}) => {
        const imgs = o.images ? (o.images instanceof FileList ? [...o.images] : [].concat(o.images)) : [];
        const j = await call({ prompt, images: await Promise.all(imgs.slice(0, 3).map(shrink)) }, o.signal);
        return parseJson(j.text);
      },
      limits: async () => ({ maxPromptBytes: 262144, images: { maxCount: 3, maxInputBytes: 40e6, mediaTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'] } })
    });

  window.claude = { use: async n => ({ db, user, sample })[n] || null };

  /* ---- helpers for the Settings page ---- */
  const counts = d => { const ks = Object.keys(d); return { rounds: ks.filter(k => /^athletes\/[^/]+\/rounds\//.test(k)).length, courses: ks.filter(k => /^courses\//.test(k)).length } };
  window.GT = {
    settings,
    saveSettings: s => localStorage.setItem(SET, JSON.stringify({ ...settings(), ...s })),
    counts: () => counts(data),
    persisted: () => persisted,
    lastBackup: () => localStorage.getItem(BK) || '',
    download() {
      const day = new Date().toISOString().slice(0, 10);
      const blob = new Blob([JSON.stringify({ app: 'golf-tracker', version: 1, exported: new Date().toISOString(), data }, null, 1)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `golf-tracker-backup-${day}.json`;
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 1000);
      localStorage.setItem(BK, day);
    },
    async restore(text) { const j = JSON.parse(text); if (!j || j.app !== 'golf-tracker' || typeof j.data !== 'object') throw new Error('not a backup'); pendingRestore = j.data; return counts(j.data) },
    applyRestore() { if (!pendingRestore) return; data = pendingRestore; save(); pendingRestore = null },
    wipe() { localStorage.removeItem(DATA); localStorage.removeItem('gt.rid'); data = {} },
    async test() {
      try { const j = await call({ test: true }); return j && j.ok ? 'Connected. Photo reading is ready.' : 'The server answered, but not as expected.' }
      catch (e) { return ({ not_configured: 'Add the server address first.', bad_key: 'Connected, but the access code was refused.', offline: 'Couldn’t reach the server. Check the address and your connection.' })[e.code] || 'The server returned an error. Check its setup.' }
    }
  };
})();
