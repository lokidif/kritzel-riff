// ============================================================================
// Kritzel-Riff: the "new animal" form (on the phone page and in the reef's side panel)
// ============================================================================
const kq = (id) => document.getElementById(id);
function kToast(m, act, fn) {
  const t = kq('toast'); t.textContent = m;
  if (act) { const b = document.createElement('button'); b.textContent = act; b.onclick = () => { fn(); t.classList.remove('show'); }; t.append(' ', b); }
  t.classList.add('show'); clearTimeout(kToast.h); kToast.h = setTimeout(() => t.classList.remove('show'), act ? 7000 : 3200);
}
// the note under the form, and the button: a Viewer on claude.ai can watch but not add
function kAddNote(n) {
  kq('addNote').textContent = KST.canWrite === false ? (KST.kind === 'supa' ? 'Hochladen geht gerade nicht – die Anmeldung beim Riff-Speicher hat nicht geklappt.'
    : 'Du kannst hier zuschauen. Zum Mitmalen braucht dein Zugang mindestens „Contributor“ – frag, wer das Riff geteilt hat.')
    : kOnline() ? (n ? (n === 1 ? 'Ein Tier lebt schon im Riff.' : `${n} Tiere leben schon im Riff.`) : '') : 'Hinweis: Ohne Online-Speicher landen Tiere nur in diesem Browser.';
  kq('bRelease').disabled = KST.canWrite === false;
}
if (/[?&]debug\b/.test(location.search)) window.KCUT = { kCutout, kFill, kPaper, kLabel, kDist, kBridge, kThin, kMotion, kRigEnc, kRigDec, KST, kMayRemove, kStoreRemove, kStoreUpdate, kSupaAdmin, reef: () => ({ KR, F, lookAt, krTour, krTourNext, KFL, KFOOD, krFeed }) };

// One point of the sheet as the vertex shader in kshaders.js moves it (keep the two alike): u, v across the drawing
// with the head at u = 1, mt 1 swims / 2 floats / 3 crawls / 4 slithers, m from the motion map. Local x, y (in units of the
// animal's height) into o[0], o[1].
function kWiggle(mt, u, v, asp, m, t, amp, spd, ph, sq, o) {
  let x = (u - 0.5) * asp, y = 0.5 - v;
  const tl = 1 - u, tr = sin(t * spd * 0.7 + ph - m * 5 + x * 2);
  if (mt === 1) { const wl = clamp(tl * 1.4 - 0.35, 0, 1); y += sin(t * spd + ph - tl * 3) * amp * 1.2 * wl * wl + m * tr * amp * 0.9; }
  else if (mt === 2) { x += m * tr * amp * 4; y += m * cos(t * spd * 0.7 + ph - m * 5) * amp * 0.6; }
  else if (mt === 4) { y += sin(t * spd + ph - tl * 9) * amp * 6 * (0.25 + 0.75 * tl) + m * tr * amp * 0.6; }
  else {
    const r = sin(t * spd * 0.5 + ph) * 0.06, x0 = x, y0 = y + 0.45;
    x = x0 * cos(r) - y0 * sin(r) + m * sin(t * spd + ph + x0 * 9) * amp * 2.5; y = x0 * sin(r) + y0 * cos(r) - 0.45;
  }
  o[0] = x * (1 - sq); o[1] = y * (1 + sq);
}
// The preview under the form: the cut-out moving as it will in the reef, and the rig. Painting on it marks what
// moves (orange) or stays still (blue); while painting it holds still and shows how freely each part moves.
function kRigView(prev, anim, opts) {
  const V = { lay: null, rig: new Uint8Array(KRIG * KRIG), used: false, brush: 1, still: 0, down: false, lastM: 0 };
  const ctx = anim.getContext('2d'), KW = new Float32Array(2);
  V.motion = () => { const L = V.lay; if (L) V.mot = kMotion(V.M, L.W, L.H, V.used ? V.rig : null, L.P, L.w, L.h); V.lastM = performance.now(); };
  // after a new cut-out (or none)
  V.build = () => {
    kq('rigBox').hidden = prev.width < 20; kq('prevHint').hidden = prev.width >= 20;
    if (prev.width < 20) { V.lay = null; anim.width = anim.height = 10; return; }
    const L = kLayout(prev), c = kCanvas(L.W, L.H), x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(prev, L.P, L.P, L.w, L.h);
    const d = x.getImageData(0, 0, L.W, L.H), M = new Uint8Array(L.W * L.H);
    for (let i = 0; i < M.length; i++) M[i] = d.data[i * 4 + 3] > 127 ? 1 : 0;
    V.lay = L; V.img = d.data; V.M = M; V.out = new ImageData(L.W, L.H); anim.width = L.W; anim.height = L.H;
    V.motion();
  };
  V.reset = () => { V.rig.fill(0); V.used = false; V.build(); };
  const paint = (e, first) => {
    const L = V.lay, r = anim.getBoundingClientRect(), px = (e.clientX - r.left) * anim.width / r.width, py = (e.clientY - r.top) * anim.height / r.height;
    const R = 0.06 * Math.max(L.w, L.h), cw = L.w / KRIG, ch = L.h / KRIG;
    // along the stroke since the last point, so a quick swipe leaves no gaps
    const [ax, ay] = first || !V.lp ? [px, py] : V.lp, n = Math.max(1, Math.ceil(Math.hypot(px - ax, py - ay) / (R * 0.5)));
    for (let s = 1; s <= n; s++) {
      const qx = ax + (px - ax) * s / n, qy = ay + (py - ay) * s / n;
      for (let j = 0; j < KRIG; j++) for (let i = 0; i < KRIG; i++) if (Math.hypot(L.P + (i + 0.5) * cw - qx, L.P + (j + 0.5) * ch - qy) <= R) V.rig[j * KRIG + i] = V.brush;
    }
    V.lp = [px, py];
    V.used = V.rig.some((v) => v); V.still = performance.now() + 900;
    if (performance.now() - V.lastM > 150) V.motion();
  };
  anim.onpointerdown = (e) => { if (!V.lay) return; e.preventDefault(); anim.setPointerCapture(e.pointerId); V.down = true; paint(e, true); };
  anim.onpointermove = (e) => { if (V.down) paint(e); };
  anim.onpointerup = anim.onpointercancel = () => { if (!V.down) return; V.down = false; V.motion(); V.still = performance.now() + 900; };
  const frame = () => {
    requestAnimationFrame(frame);
    if (!V.lay || !anim.offsetParent) return;
    const L = V.lay, W = L.W, H = L.H, src = V.img, o = V.out.data, m = V.mot, { move, face } = opts();
    const still = V.down || performance.now() < V.still, t = performance.now() / 1000, asp = W / H;
    const mt = KMT[move] || 1, amp = mt === 1 ? 0.07 : mt === 4 ? 0.05 : 0.03, spd = mt === 1 ? 6 : mt === 2 ? 1.6 : mt === 4 ? 3 : 7;
    const sq = mt === 2 ? sin(t * 1.4) * 0.05 : move === 'puff' ? 0.12 + sin(t * 0.8) * 0.1 : 0; // the pufferfish shows how it puffs up
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, q = i * 4;
      if (still) { // how freely each part moves: the more orange, the more
        const k = m[i] * 0.75;
        o[q] = src[q] + (255 - src[q]) * k; o[q + 1] = src[q + 1] + (140 - src[q + 1]) * k; o[q + 2] = src[q + 2] * (1 - k); o[q + 3] = src[q + 3];
        continue;
      }
      const u = (x + 0.5) / W, uh = face > 0 ? u : 1 - u, v = (y + 0.5) / H;
      kWiggle(mt, uh, v, asp, m[i], t, amp, spd, 0, sq, KW);
      const sx = x - (KW[0] - (uh - 0.5) * asp) * H * face, sy = y + (KW[1] - (0.5 - v)) * H;
      const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0;
      if (x0 < 0 || y0 < 0 || x0 >= W - 1 || y0 >= H - 1) { o[q + 3] = 0; continue; }
      const a = (y0 * W + x0) * 4, b = a + 4, c = a + W * 4, d = c + 4;
      for (let k = 0; k < 4; k++) o[q + k] = (src[a + k] * (1 - fx) + src[b + k] * fx) * (1 - fy) + (src[c + k] * (1 - fx) + src[d + k] * fx) * fy;
    }
    ctx.putImageData(V.out, 0, 0);
    if (still && V.used) { // the painted cells
      const cw = L.w / KRIG, ch = L.h / KRIG;
      for (let j = 0; j < KRIG; j++) for (let i = 0; i < KRIG; i++) {
        const r = V.rig[j * KRIG + i]; if (!r) continue;
        ctx.fillStyle = r === 1 ? '#ff9b3d55' : '#3da5ff77'; ctx.fillRect(L.P + i * cw, L.P + j * ch, cw + 0.5, ch + 0.5);
      }
    }
  };
  requestAnimationFrame(frame);
  return V;
}
// a photo file as a canvas (at most 1000 px across). iPhones save HEIC, which only Safari opens itself: elsewhere it is
// converted with heic2any, loaded on first use
async function kPhoto(f) {
  const draw = async (b) => {
    const u = URL.createObjectURL(b);
    try {
      const im = await kImg(u), k = Math.min(1, 1000 / Math.max(im.width, im.height)), c = kCanvas(Math.round(im.width * k), Math.round(im.height * k));
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); return c;
    } finally { URL.revokeObjectURL(u); }
  };
  try { return await draw(f); } catch (e) { if (f.type && !/hei[cf]/i.test(f.type) && !/\.hei[cf]$/i.test(f.name || '')) throw e; }
  kToast('iPhone-Foto wird umgewandelt …');
  if (!window.heic2any) await kScript('https://cdnjs.cloudflare.com/ajax/libs/heic2any/0.0.4/heic2any.min.js');
  const b = await heic2any({ blob: f, toType: 'image/jpeg', quality: 0.92 });
  return draw(Array.isArray(b) ? b[0] : b);
}
const kLoadVon = () => { try { return localStorage.getItem('kritzelriff.von') || ''; } catch (e) { return ''; } };
const kSaveVon = (v) => { try { localStorage.setItem('kritzelriff.von', v); } catch (e) { /* not kept */ } };

// The form, for a new animal or (edit) one already in the reef. Returns { edit(record), stop() }.
function kAddInit(onDone) {
  let src = null, move = 'swim', face = 1, home = -1, trait = '', mode = 'photo', drawing = false, busy = false;
  let editing = null, old = null; // the record being changed, and its picture as an image
  let turned = false; // the animal's own picture was turned while editing (then it is saved anew)
  let kette = ''; // a siphonophore part: '' starts a new one, otherwise the one it joins
  const prev = kq('prev'), pad = kq('pad'), pc = pad.getContext('2d', { willReadFrequently: true }), thr = kq('thr'), von = kq('von');
  const hNew = kq('addH').textContent, tNew = kq('addT').textContent;
  const clearPad = () => { pc.fillStyle = '#fff'; pc.fillRect(0, 0, pad.width, pad.height); };
  clearPad(); pc.strokeStyle = '#1b1b1b'; pc.lineWidth = 9; pc.lineCap = pc.lineJoin = 'round';
  const view = kRigView(prev, kq('anim'), () => ({ move, face }));
  const ui = () => { kq('thrBox').hidden = !src || src === pad; kq('bRot').hidden = prev.width < 20; };
  const redo = () => { if (src) kCutout(src, +thr.value, prev); ui(); view.build(); };
  // the animal's own picture and rig, while editing and nothing new is chosen
  const showOld = () => {
    prev.width = old.width; prev.height = old.height; prev.getContext('2d').drawImage(old, 0, 0);
    view.rig.fill(0); const g = kRigDec(editing.rig); if (g) view.rig.set(g); view.used = !!g && !turned; if (turned) view.rig.fill(0); view.build(); ui();
  };
  // a quarter turn clockwise: for a photo taken sideways (or a drawing made the wrong way round)
  const rot90 = (c) => { const r = kCanvas(c.height, c.width), x = r.getContext('2d'); x.translate(r.width, 0); x.rotate(Math.PI / 2); x.drawImage(c, 0, 0); return r; };
  kq('bRot').onclick = () => {
    if (src) src = rot90(src); // a drawing turns as a copy (drawing on after that starts again from the pad)
    else if (editing && old) { old = rot90(old); turned = true; showOld(); return; }
    else return;
    view.rig.fill(0); view.used = false; redo();
  };
  const pt = (e) => { const r = pad.getBoundingClientRect(); return [(e.clientX - r.left) * pad.width / r.width, (e.clientY - r.top) * pad.height / r.height]; };
  pad.onpointerdown = (e) => { drawing = true; pad.setPointerCapture(e.pointerId); pc.beginPath(); pc.moveTo(...pt(e)); pc.lineTo(...pt(e)); pc.stroke(); };
  pad.onpointermove = (e) => { if (drawing) { pc.lineTo(...pt(e)); pc.stroke(); } };
  pad.onpointerup = () => { if (!drawing) return; drawing = false; if (src !== pad) { view.rig.fill(0); view.used = false; } src = pad; redo(); };
  const pens = kq('padTools').querySelectorAll('[data-c]');
  pens.forEach((b) => b.onclick = () => {
    pens.forEach((x) => x.classList.toggle('on', x === b));
    pc.strokeStyle = b.dataset.c; pc.lineWidth = b.dataset.c === '#ffffff' ? 26 : 9;
  });
  kq('padClr').onclick = () => { clearPad(); src = null; if (editing) showOld(); else { prev.width = prev.height = 10; view.reset(); } ui(); };
  const setMode = (m) => {
    mode = m; kq('tPhoto').classList.toggle('on', m === 'photo'); kq('tDraw').classList.toggle('on', m === 'draw');
    kq('fileLbl').hidden = m !== 'photo'; pad.hidden = kq('padTools').hidden = m !== 'draw';
  };
  kq('tPhoto').onclick = () => setMode('photo'); kq('tDraw').onclick = () => setMode('draw');
  setMode('photo');
  const pick = (id, v) => kq(id).querySelectorAll('button').forEach((b) => { const on = b.dataset.v === String(v); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  const choose = (id, set) => kq(id).querySelectorAll('button').forEach((b) => b.onclick = () => { pick(id, b.dataset.v); set(b.dataset.v); });
  const voice = kVoiceForm();
  kq('homes').innerHTML = '<button data-v="-1">Egal</button>' + KPLACES.map((p, i) => `<button data-v="${i}">${p}</button>`).join('');
  // what each way of moving does, under the buttons; a siphonophore part also asks which one it joins
  const KNOTE = { eel: 'Wohnt in einer Felsspalte und schaut heraus. Sieht lang und schmal gemalt am besten aus.', chain: '',
    puff: 'Bläst sich auf, wenn man ihm zu nahe kommt.', school: 'Aus deiner Zeichnung wird ein kleiner Schwarm.' };
  const moveUi = () => {
    kq('moveNote').textContent = KNOTE[move] || '';
    kq('chainBox').hidden = move !== 'chain' || !!editing;
    if (move !== 'chain' || editing) return;
    const G = new Map(); // the siphonophores in the reef: their first part and how many parts they have
    for (const r of KST.recs.slice().sort((a, b) => a.born - b.born)) {
      if (r.move !== 'chain') continue;
      const k = r.kette || r.id, g = G.get(k);
      if (g) g.n++; else G.set(k, { r, n: 1 });
    }
    if (kette && !G.has(kette)) kette = '';
    kq('chains').innerHTML = '<button data-v="">Neue anfangen</button>' + [...G].map(([k, g]) =>
      `<button data-v="${k}"${g.n >= KCHAIN_MAX ? ' disabled' : ''}></button>`).join('');
    const bs = kq('chains').querySelectorAll('button');
    [...G].forEach(([, g], i) => { bs[i + 1].textContent = `An ${g.r.name} hängen (${g.n} ${g.n === 1 ? 'Glied' : 'Glieder'})`; });
    pick('chains', kette); choose('chains', (v) => kette = v);
  };
  choose('moves', (v) => { move = v; moveUi(); }); choose('faces', (v) => face = +v); choose('homes', (v) => home = +v); choose('traits', (v) => trait = v);
  // back to an empty form for a new animal
  const fresh = () => {
    editing = old = null; src = null; turned = false; kq('file').value = ''; kq('name').value = ''; von.value = kLoadVon();
    prev.width = prev.height = 10; clearPad(); view.reset(); voice.clear();
    move = 'swim'; kette = ''; face = 1; home = -1; trait = ''; pick('moves', move); pick('faces', face); pick('homes', home); pick('traits', trait);
    kq('addH').textContent = hNew; kq('addT').textContent = tNew; kq('bRelease').textContent = 'Ins Riff!'; kq('bCancel').hidden = true;
    kq('fileTxt').textContent = 'Foto wählen oder aufnehmen'; setMode('photo'); ui(); moveUi();
  };
  fresh();
  kq('file').onchange = (e) => {
    const f = e.target.files[0]; if (!f) return;
    kPhoto(f).then((c) => {
      src = c; view.rig.fill(0); view.used = false; redo();
      if (prev.width < 20) kToast('Kein Tier gefunden – Regler „Hintergrund entfernen“ verschieben');
    }, (err) => { console.warn(err); kToast('Dieses Bild ließ sich nicht öffnen – als JPG oder PNG versuchen'); });
  };
  thr.oninput = () => { kq('thrV').textContent = thr.value; redo(); };
  kq('rigTools').querySelectorAll('[data-r]').forEach((b) => b.onclick = () => {
    kq('rigTools').querySelectorAll('[data-r]').forEach((x) => x.classList.toggle('on', x === b)); view.brush = +b.dataset.r;
  });
  kq('rigClr').onclick = () => { view.reset(); kToast('Bewegung wieder automatisch'); };
  kq('bCancel').onclick = () => { fresh(); onDone && onDone(); };
  kq('bRelease').onclick = async () => {
    if (busy) return;
    if (prev.width < 20) { kToast('Erst ein Foto wählen oder etwas zeichnen'); return; }
    const name = kq('name').value.trim().slice(0, 24) || 'Namenlos', by = von.value.trim().slice(0, 30), snd = voice.get(), rig = view.used ? kRigEnc(view.rig) : '';
    const img = editing && !src && !turned ? editing.img : kEncode(prev);
    if (img.length > 190000) { kToast('Bild zu groß – bitte enger fotografieren'); return; }
    if (img.length + snd.length > 240000) { kToast('Bild und Geräusch zusammen zu groß – Geräusch kürzer aufnehmen'); return; }
    busy = true; kq('bRelease').disabled = true;
    try {
      if (editing) { await kStoreUpdate(editing.id, { name, von: by, img, face, move, home, trait, snd, rig }); kToast(`${name} ist geändert`); }
      else { kSaveVon(by); await kStoreAdd({ name, von: by, img, face, move, home, trait, snd, rig, kette: move === 'chain' ? kette : '' }); kToast(`${name} ist ins Riff geschwommen!`); }
      fresh(); onDone && onDone();
    } catch (e) {
      console.warn(e);
      kToast(e && e.code === 'quota_exceeded' ? 'Das Riff ist voll' : e && e.code === 'passwort' ? 'Ohne das Mitmach-Passwort geht es nicht' : e && e.code === 'anmeldung' ? 'Anmeldung beim Riff ging nicht – Seite neu laden und noch einmal versuchen' : editing ? 'Ändern ging nicht – darfst du dieses Tier ändern?' : 'Speichern ging nicht – hast du Zugriff auf dieses Riff?');
    }
    busy = false; kq('bRelease').disabled = KST.canWrite === false;
  };
  return {
    // fill the form with an animal from the reef
    async edit(r) {
      let im; try { im = await kImg(r.img); } catch (e) { kToast('Das Bild dieses Tiers ließ sich nicht laden'); return; }
      fresh(); editing = r; old = im; showOld();
      kq('name').value = r.name === 'Namenlos' ? '' : r.name; von.value = r.von || '';
      move = r.move; face = r.face; home = r.home; trait = r.trait; pick('moves', move); pick('faces', face); pick('homes', home); pick('traits', trait); moveUi();
      voice.set(r.snd);
      kq('addH').textContent = `${r.name} bearbeiten`; kq('addT').textContent = 'Ändere, was nicht passt. Ein neues Foto oder eine neue Zeichnung ersetzt das Bild.';
      kq('bRelease').textContent = 'Speichern'; kq('bCancel').hidden = false; kq('fileTxt').textContent = 'Anderes Foto wählen';
      kq('pAdd').scrollTop = 0;
    },
    stop() { if (editing) fresh(); },
  };
}
