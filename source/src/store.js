// ============================================================================
// Kritzel-Riff: the shared list of animals
// ============================================================================
// Not part of the original Abyssal Garden. Records: { id, name, img (data URL with transparency), face (1 looks right,
// -1 looks left), move ('swim' | 'float' | 'crawl'), home (place 0-5, -1 = any), born (ms), snd (a recorded call),
// rig (painted motion), by (who added it), von (who drew it, typed in by hand, no login), trait (its character:
// 'curious' | 'shy' | 'playful' | 'calm', '' = picked from its id), ed (when it was last changed) }.
// Storage, the first that works: the claude.ai artifact database when the page runs there; Supabase when KCONF has
// its address and key (on a site of your own, e.g. GitHub Pages; table and rules in supabase.sql); otherwise this
// browser (IndexedDB, shared between its tabs).
const KCONF = {
  artifactUrl: 'https://claude.ai/artifact/TZAfkYXQRDW48mJ2noEabz', // where the QR code points when the page runs on claude.ai
  // Supabase project: Settings > API > Project URL and the "anon public" key (meant to be public; the rules in
  // supabase.sql decide what it may do). Both empty: no Supabase.
  supabase: { url: 'https://cimllxqaeyttohzgtwxs.supabase.co', key: 'sb_publishable_5S97fmCrgeqZr_1M4TeI_Q_3nWehjSa' },
  max: 250, // most animals shown at once (the newest)
};
// the six viewpoints of the original scene (keys 1-6), in the same order as POSES in main.js
const KPLACES = ['Walflosse', 'Wrack', 'Lichtsäule', 'Schwammschlucht', 'Kelpwald', 'Lila Grotte'];
// the ways an animal can move (swim, float, crawl, then the moray, the siphonophore, the pufferfish and the school)
const KMOVE_IDS = ['swim', 'float', 'crawl', 'eel', 'chain', 'puff', 'school'];
const KMOVES = { swim: 'Schwimmer', float: 'Schweber', crawl: 'Krabbler', eel: 'Muräne', chain: 'Staatsqualle', puff: 'Kugelfisch', school: 'Schwarm' };
// a siphonophore is built by several people: every part is an animal of its own, joined by `kette` (the id of the
// first part); at most this many parts
const KCHAIN_MAX = 12;
// for sentences about an animal: "Schwimmt im Wrack"
// how the sheet bends (kshaders.js): 1 swims, 2 floats, 3 crawls, 4 slithers
const KMT = { swim: 1, float: 2, crawl: 3, eel: 4, chain: 2, puff: 1, school: 1 };
const KDOES = { swim: 'Schwimmt', float: 'Schwebt', crawl: 'Krabbelt', eel: 'Lauert', chain: 'Treibt', puff: 'Schwimmt', school: 'Schwärmt' };
const KPLACES_IN = ['an der Walflosse', 'im Wrack', 'in der Lichtsäule', 'in der Schwammschlucht', 'im Kelpwald', 'in der Lila Grotte'];
const kClean = (v) => ({
  id: String(v.id), name: String(v.name || '').trim().slice(0, 24) || 'Namenlos',
  img: /^data:image\/(png|webp);base64,/.test(String(v.img || '')) ? v.img : '',
  face: v.face === -1 ? -1 : 1, move: KMOVE_IDS.includes(v.move) ? v.move : 'swim',
  home: Number.isInteger(v.home) && v.home >= 0 && v.home < 6 ? v.home : -1, born: +v.born || 0,
  snd: typeof v.snd === 'string' && v.snd.length < 70000 && KV_RE.test(v.snd) ? v.snd : '', // a recorded call, see kton.js
  by: typeof v.by === 'string' ? v.by.slice(0, 200) : '', // who added it (an opaque viewer id), for the remove button
  rig: typeof v.rig === 'string' && KRIG_RE.test(v.rig) ? v.rig : '', // painted: what moves, what stays (kbild.js)
  von: typeof v.von === 'string' ? v.von.trim().slice(0, 30) : '', ed: +v.ed || 0,
  trait: ['curious', 'shy', 'playful', 'calm'].includes(v.trait) ? v.trait : '',
  kette: v.move === 'chain' && typeof v.kette === 'string' && /^[\w-]{1,64}$/.test(v.kette) ? v.kette : '', // the siphonophore it belongs to
});
const KST = { kind: 'local', db: null, idb: null, recs: [], on: null, onNew: null, bc: null,
  state: 'loading', canWrite: null, canEdit: false, me: '' }; // state: loading, ok, slow (no answer after 10 s), error
// may this viewer change the animal or take it out again? its creator, and whoever runs the reef
const kMayRemove = (r) => KST.kind === 'local' || KST.canEdit || (!!KST.me && r.by === KST.me);
// shared with everyone who opens the reef (not only this browser)
const kOnline = () => KST.kind === 'claude' || KST.kind === 'supa';
// who is looking (claude.ai): may they add animals, may they tidy up
async function kUserInfo() {
  try {
    const u = await claude.use('user'); if (!u) return;
    KST.canWrite = await u.can('data.write'); KST.canEdit = !!(await u.canEdit()); KST.me = (await u.id()) || '';
    KST.on && KST.on(KST.recs);
  } catch (e) { console.warn('Riff-Zugang:', e); }
}

const kIdbOpen = () => new Promise((res, rej) => {
  const r = indexedDB.open('kritzelriff', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('tiere', { keyPath: 'id' });
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const kIdbDo = (mode, f) => new Promise((res, rej) => {
  const t = KST.idb.transaction('tiere', mode), q = f(t.objectStore('tiere'));
  t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error);
});
async function kLocalLoad(fresh) {
  const all = (await kIdbDo('readonly', (s) => s.getAll())) || [];
  const old = new Set(KST.recs.map((r) => r.id));
  KST.recs = all.map(kClean).filter((r) => r.img).sort((a, b) => a.born - b.born).slice(-KCONF.max);
  KST.on && KST.on(KST.recs);
  if (fresh && KST.onNew) for (const r of KST.recs) if (!old.has(r.id)) KST.onNew(r);
}

// onList(records) on every change; onNew(record) for an animal that arrives while the page is open
async function kStoreStart(onList, onNew) {
  KST.on = onList; KST.onNew = onNew;
  if (window.claude && claude.use) {
    try {
      const db = await claude.use('db');
      if (db) {
        KST.kind = 'claude'; KST.db = db; kUserInfo();
        // the newest KCONF.max animals, oldest first; one that turns up later (and is new) is announced
        let first = true; const seen = new Set();
        const slow = setTimeout(() => { if (KST.state === 'loading') { KST.state = 'slow'; KST.on && KST.on(KST.recs); } }, 10000);
        db.collection('tiere').orderBy('born', 'desc').limit(KCONF.max).onSnapshot((s) => {
          KST.recs = s.docs.map((d) => kClean({ id: d.id, ...d.data() })).filter((r) => r.img).reverse();
          if (!s.metadata.fromCache) { KST.state = 'ok'; clearTimeout(slow); }
          KST.on && KST.on(KST.recs);
          for (const r of KST.recs) if (!seen.has(r.id)) { seen.add(r.id); if (!first && KST.onNew && Date.now() - r.born < 120e3) KST.onNew(r); }
          first = false;
        }, (e) => { console.warn('Riff-Datenbank:', e); clearTimeout(slow); KST.state = 'error'; KST.on && KST.on(KST.recs); });
        return;
      }
    } catch (e) { console.warn('Riff-Datenbank nicht erreichbar:', e); }
  }
  if (KCONF.supabase.url && KCONF.supabase.key) {
    try { await kSupaStart(); return; } catch (e) { console.warn('Supabase nicht erreichbar:', e); KST.state = 'error'; KST.kind = 'supa'; KST.on && KST.on([]); return; }
  }
  KST.kind = 'local'; KST.state = 'ok';
  try {
    KST.idb = await kIdbOpen();
    if (window.BroadcastChannel) { KST.bc = new BroadcastChannel('kritzelriff'); KST.bc.onmessage = () => kLocalLoad(true); }
    await kLocalLoad(false);
  } catch (e) { console.warn('Lokaler Speicher nicht verfügbar:', e); KST.kind = 'none'; KST.on && KST.on([]); }
}
// Ask for the Mitmach-Passwort in the page itself. (window.prompt is not shown by every phone browser: the ones
// inside QR scanners and messengers answer it with nothing at once.) Gives the password, or null if called off.
function kAskPass(wrong) {
  const d = document.getElementById('pw'), inp = document.getElementById('pwIn'), note = document.getElementById('pwNote');
  if (!d || !d.showModal) return Promise.resolve(window.prompt('Dieses Riff hat ein Mitmach-Passwort. Bitte eingeben:'));
  return new Promise((res) => {
    note.textContent = wrong ? 'Das Passwort stimmt nicht. Bitte noch einmal versuchen.' : 'Gib es ein, um dein Tier ins Riff zu setzen. Das ist nur beim ersten Mal nötig.';
    note.className = wrong ? 'bad' : ''; inp.value = '';
    let out = null;
    d.querySelector('form').onsubmit = (e) => { e.preventDefault(); out = inp.value.trim() || null; d.close(); };
    document.getElementById('pwNo').onclick = () => d.close();
    d.onclose = () => res(out);
    d.showModal(); inp.focus();
  });
}
async function kStoreAdd(rec) {
  rec = { name: rec.name, img: rec.img, face: rec.face, move: rec.move, home: rec.home, born: Date.now(), ...(rec.snd ? { snd: rec.snd } : {}), ...(rec.rig ? { rig: rec.rig } : {}), ...(rec.von ? { von: rec.von } : {}), ...(rec.trait ? { trait: rec.trait } : {}), ...(rec.kette ? { kette: rec.kette } : {}) };
  KST.mine = Date.now(); // the reef follows an animal added on this screen
  if (KST.kind === 'claude') { if (KST.me) rec.by = KST.me; await KST.db.collection('tiere').add(rec); return; }
  if (KST.kind === 'supa') {
    if (!KST.me) await kSupaSignIn();
    const row = { name: rec.name, img: rec.img, face: rec.face, move: rec.move, home: rec.home, born: rec.born, snd: rec.snd || null, rig: rec.rig || null, von: rec.von || null, trait: rec.trait || null, ...(rec.kette ? { kette: rec.kette } : {}) };
    let { error } = await KST.sb.from('tiere').insert(row);
    // turned away by the rules: this reef has a Mitmach-Passwort (supabase.sql), asked once per browser
    if (error && error.code === '42501') {
      for (let wrong = false; ; wrong = true) { // until it is right or called off
        const pw = await kAskPass(wrong);
        if (!pw) throw Object.assign(new Error('Kein Passwort'), { code: 'passwort' });
        const { data: ok, error: e2 } = await KST.sb.rpc('riff_beitreten', { code: pw });
        if (e2) throw e2;
        if (ok) break;
      }
      ({ error } = await KST.sb.from('tiere').insert(row));
    }
    if (error) throw error;
    await kSupaSync(false); return;
  }
  if (KST.kind !== 'local') throw new Error('Kein Speicher');
  const r = { id: 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ...rec };
  await kIdbDo('readwrite', (s) => s.put(r));
  await kLocalLoad(true);
  KST.bc && KST.bc.postMessage('neu');
}
// change an animal: everything but its id, birth and creator
async function kStoreUpdate(id, ch) {
  const f = { name: ch.name, von: ch.von || '', img: ch.img, face: ch.face, move: ch.move, home: ch.home, trait: ch.trait || '', snd: ch.snd || '', rig: ch.rig || '', ed: Date.now() };
  if (KST.kind === 'claude') { await KST.db.doc('tiere/' + id).update(f); return; }
  if (KST.kind === 'supa') {
    if (!KST.me) await kSupaSignIn();
    const { data, error } = await KST.sb.from('tiere').update({ ...f, von: f.von || null, trait: f.trait || null, snd: f.snd || null, rig: f.rig || null }).eq('id', id).select('id');
    if (error) throw error;
    if (!data || !data.length) throw new Error('Keine Berechtigung'); // the rules let nothing through
    await kSupaSync(false); return;
  }
  if (KST.kind !== 'local') throw new Error('Kein Speicher');
  const old = await kIdbDo('readonly', (s) => s.get(id)); if (!old) throw new Error('Tier nicht gefunden');
  await kIdbDo('readwrite', (s) => s.put({ ...old, ...f }));
  await kLocalLoad(false);
  KST.bc && KST.bc.postMessage('anders');
}
async function kStoreRemove(id) {
  if (KST.kind === 'claude') { await KST.db.doc('tiere/' + id).delete(); return; }
  if (KST.kind === 'supa') { const { error } = await KST.sb.from('tiere').delete().eq('id', id); if (error) throw error; await kSupaSync(false); return; }
  if (KST.kind !== 'local') return;
  await kIdbDo('readwrite', (s) => s.delete(id));
  await kLocalLoad(false);
  KST.bc && KST.bc.postMessage('weg');
}
const kShareUrl = () => (KST.kind === 'claude' ? KCONF.artifactUrl : location.href.split('#')[0]) + '#handy';

// --------------------------------------------------------------- Supabase
// The client library comes from jsDelivr. Every browser signs in anonymously (Supabase keeps the session), so the
// rules can tell who added an animal: you may change or take back your own; the reef's owner, unlocked with the code
// in supabase.sql, may change or remove any. The list syncs at start, on every change Supabase reports (Realtime), and once a minute in case
// Realtime is off: first only ids and when each was last changed, then just the animals that are new or changed.
// kette is left out again when the reef's table is from before the siphonophores (supabase.sql not run again yet)
let KSB_COLS = 'id,name,img,face,move,home,born,snd,rig,owner,von,ed,trait,kette';
const kScript = (src) => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Laden fehlgeschlagen: ' + src)); document.head.appendChild(s); });
async function kSupaStart() {
  if (!window.supabase) await kScript('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js');
  KST.sb = window.supabase.createClient(KCONF.supabase.url, KCONF.supabase.key);
  KST.kind = 'supa';
  const { data } = await KST.sb.auth.getSession();
  if (data && data.session) { KST.me = data.session.user.id; KST.canWrite = true; kSupaRole(); } else kSupaSignIn().catch(() => 0);
  const slow = setTimeout(() => { if (KST.state === 'loading') { KST.state = 'slow'; KST.on && KST.on(KST.recs); } }, 10000);
  await kSupaSync(true); clearTimeout(slow);
  let tm = 0; const later = () => { clearTimeout(tm); tm = setTimeout(() => kSupaSync(false).catch((e) => console.warn('Riff-Abgleich:', e)), 400); };
  KST.sb.channel('tiere').on('postgres_changes', { event: '*', schema: 'public', table: 'tiere' }, later).subscribe();
  setInterval(later, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) later(); });
}
async function kSupaSignIn() {
  const { data, error } = await KST.sb.auth.signInAnonymously();
  if (error) { console.warn('Anmeldung bei Supabase:', error); KST.canWrite = false; KST.on && KST.on(KST.recs); throw Object.assign(new Error('Anmeldung ging nicht'), { code: 'anmeldung', cause: error }); }
  KST.me = data.user.id; KST.canWrite = true; KST.on && KST.on(KST.recs); kSupaRole();
}
// is this browser unlocked as the reef's owner (table riff_verwalter, see supabase.sql)?
async function kSupaRole() {
  const { data, error } = await KST.sb.from('riff_verwalter').select('uid').eq('uid', KST.me);
  if (error) { console.warn('Verwalter-Abfrage:', error); return; }
  KST.canEdit = data.length > 0; KST.on && KST.on(KST.recs);
}
// unlock with the owner's code; true if it was right
async function kSupaAdmin(code) {
  if (!KST.me) await kSupaSignIn();
  const { data, error } = await KST.sb.rpc('riff_verwalter_werden', { code });
  if (error) throw error;
  if (data) { KST.canEdit = true; KST.on && KST.on(KST.recs); }
  return !!data;
}
async function kSupaSync(first) {
  const { data, error } = await KST.sb.from('tiere').select('id,ed').order('born', { ascending: false }).limit(KCONF.max);
  if (error) { KST.state = 'error'; KST.on && KST.on(KST.recs); throw error; }
  const want = new Map(data.map((r) => [String(r.id), +r.ed || 0])), have = new Map(KST.recs.map((r) => [r.id, r]));
  const miss = [...want].filter(([id, ed]) => !have.has(id) || have.get(id).ed !== ed).map(([id]) => id), got = [];
  for (let i = 0; i < miss.length; i += 20) {
    const { data: rows, error: e2 } = await KST.sb.from('tiere').select(KSB_COLS).in('id', miss.slice(i, i + 20));
    if (e2 && e2.code === '42703' && KSB_COLS.includes(',kette')) { KSB_COLS = KSB_COLS.replace(',kette', ''); i -= 20; continue; }
    if (e2) throw e2;
    got.push(...rows.map((v) => kClean({ ...v, by: v.owner || '' })).filter((r) => r.img));
  }
  const fresh = new Set(got.map((r) => r.id));
  KST.recs = [...KST.recs.filter((r) => want.has(r.id) && !fresh.has(r.id)), ...got].sort((a, b) => a.born - b.born);
  KST.state = 'ok'; KST.on && KST.on(KST.recs);
  if (!first && KST.onNew) for (const r of got) if (!have.has(r.id) && Date.now() - r.born < 120e3) KST.onNew(r);
}
