// ============================================================================
// Kritzel-Riff: animal voices. A short sound recorded in the add form travels with the animal; in the reef the
// animal calls it out when you come near, placed in 3D (left / right / near / far) and a little muffled by the water.
// ============================================================================
// Stored as 12 kHz G.711 mu-law (8 bits a sample, about 13 bits of quiet detail): 3 s are 36 kB, 48 kB as text.
// Decoded by hand, so every browser plays it, whatever format its recorder wrote.
const KV_RATE = 12000, KV_MAX = 3;
const KV = { bufs: new Map(), act: [], bus: null, pac: null };

function kMuEnc(x) {
  let s = Math.round(clamp(x, -1, 1) * 32767); const sg = s < 0 ? 0x80 : 0; if (sg) s = -s;
  s = Math.min(s, 32635) + 132; let e = 7; for (let m = 0x4000; !(s & m) && e > 0; m >>= 1) e--;
  return ~(sg | (e << 4) | ((s >> (e + 3)) & 15)) & 255;
}
function kMuDec(b) { b = ~b & 255; const s = ((((b & 15) << 3) + 132) << ((b >> 4) & 7)) - 132; return (b & 128 ? -s : s) / 32768; }
// RBJ low-pass, in place
function kLowpass(x, sr, f) {
  const w = 2 * Math.PI * f / sr, al = Math.sin(w) / 1.4142, c = Math.cos(w), a0 = 1 + al;
  const b0 = (1 - c) / 2 / a0, b1 = (1 - c) / a0, a1 = -2 * c / a0, a2 = (1 - al) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = x[i], y = b0 * (v + x2) + b1 * x1 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y; }
}
const KV_RE = /^data:audio\/basic;rate=(\d{4,5});base64,([A-Za-z0-9+/]+=*)$/;
const kVoiceSecs = (url) => { const m = KV_RE.exec(url || ''); return m ? m[2].length * 0.75 / +m[1] : 0; };

// a recording (any rate, any channels) -> trimmed, levelled, 12 kHz mu-law data URL; null if it is silent
function kVoicePack(buf) {
  const n0 = buf.length, ch = buf.numberOfChannels, sr = buf.sampleRate, x = new Float32Array(n0);
  for (let c = 0; c < ch; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n0; i++) x[i] += d[i] / ch; }
  kLowpass(x, sr, 5000); kLowpass(x, sr, 5000); // nothing above the new Nyquist
  let pk = 0; for (let i = 0; i < n0; i++) pk = Math.max(pk, Math.abs(x[i]));
  if (pk < 0.012) return null;
  const th = pk * 0.06, pad = sr * 0.05 | 0;
  let a = 0, b = n0 - 1; while (a < b && Math.abs(x[a]) < th) a++; while (b > a && Math.abs(x[b]) < th) b--;
  a = Math.max(0, a - pad); b = Math.min(n0 - 1, b + pad, a + KV_MAX * sr);
  const n = Math.floor((b - a) * KV_RATE / sr), out = new Uint8Array(n), fd = KV_RATE * 0.015, g = 0.9 / pk;
  for (let i = 0; i < n; i++) {
    const p = a + i * sr / KV_RATE, j = p | 0, f = p - j, v = x[j] + ((j + 1 < n0 ? x[j + 1] : 0) - x[j]) * f;
    out[i] = kMuEnc(v * g * Math.min(1, i / fd, (n - 1 - i) / fd));
  }
  let s = ''; for (let i = 0; i < n; i += 0x8000) s += String.fromCharCode.apply(null, out.subarray(i, i + 0x8000));
  return `data:audio/basic;rate=${KV_RATE};base64,${btoa(s)}`;
}
// data URL -> AudioBuffer at twice the rate (older Safari makes no buffers below 22.05 kHz)
function kVoiceBuf(ac, url) {
  const m = KV_RE.exec(url || ''); if (!m) return null;
  const bin = atob(m[2]), n = bin.length; if (!n) return null;
  const buf = ac.createBuffer(1, n * 2, +m[1] * 2), d = buf.getChannelData(0);
  for (let i = 0, v = kMuDec(bin.charCodeAt(0)); i < n; i++) { const w = i + 1 < n ? kMuDec(bin.charCodeAt(i + 1)) : 0; d[i * 2] = v; d[i * 2 + 1] = (v + w) / 2; v = w; }
  return buf;
}
// a context of our own for the form's preview (the phone page has no ambience)
const kPrevAC = () => { if (!KV.pac) KV.pac = new (window.AudioContext || window.webkitAudioContext)(); if (KV.pac.state === 'suspended') KV.pac.resume(); return KV.pac; };
function kVoicePreview(url) {
  const ac = kPrevAC(), b = kVoiceBuf(ac, url); if (!b) return;
  const s = ac.createBufferSource(); s.buffer = b; s.connect(ac.destination); s.start();
}

// the add form's sound row: record with the microphone where the page may use it, or pick a sound file (a voice
// memo); returns { get, clear }
function kVoiceForm() {
  const rec = kq('sRec'), play = kq('sPlay'), del = kq('sDel'), info = kq('sInfo'), file = kq('sFile');
  let url = '', mr = null, timer = 0;
  const pol = document.permissionsPolicy || document.featurePolicy; // the claude.ai frame forbids the microphone
  rec.hidden = !navigator.mediaDevices || !window.MediaRecorder || !!(pol && pol.allowsFeature && !pol.allowsFeature('microphone'));
  // any recording -> our format, played back once
  const take = async (ab) => {
    try {
      const u = kVoicePack(await new Promise((res, rej) => kPrevAC().decodeAudioData(ab, res, rej)));
      if (!u) { kToast('Nichts zu hören – lauter aufnehmen!'); return; }
      url = u; show(); kVoicePreview(url);
    } catch (e) { console.warn(e); kToast('Die Aufnahme ließ sich nicht lesen'); }
  };
  file.onchange = async () => {
    const f = file.files[0]; file.value = ''; if (!f) return;
    if (f.size > 25e6) { kToast('Die Datei ist zu groß – nur ein kurzes Geräusch'); return; }
    take(await f.arrayBuffer());
  };
  const show = () => {
    play.hidden = del.hidden = !url || !!mr;
    rec.textContent = mr ? 'Stopp' : url ? 'Neu aufnehmen' : 'Aufnehmen'; rec.classList.toggle('rec', !!mr);
    if (!mr) info.textContent = url ? `Geräusch: ${kVoiceSecs(url).toFixed(1).replace('.', ',')} Sekunden` : rec.hidden ? 'Tipp: Sprachmemo aufnehmen und hier als Datei wählen.' : '';
  };
  rec.onclick = async () => {
    if (mr) { mr.stop(); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) { kToast('Aufnehmen geht in diesem Browser nicht'); return; }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } }); }
    catch (e) { kToast(isSecureContext ? 'Mikrofon gesperrt – nimm eine Sprachmemo auf und wähle sie mit „Datei wählen“' : 'Mikrofon geht nur über eine https-Adresse'); return; }
    const chunks = [], m = mr = new MediaRecorder(stream), t0 = Date.now();
    m.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    m.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop()); clearInterval(timer); mr = null; show();
      take(await new Blob(chunks, { type: m.mimeType }).arrayBuffer());
    };
    m.start(); show();
    timer = setInterval(() => { const s = (Date.now() - t0) / 1000; info.textContent = `Aufnahme läuft: ${s.toFixed(1).replace('.', ',')} s`; if (s >= KV_MAX + 0.5 && m.state === 'recording') m.stop(); }, 100);
  };
  play.onclick = () => kVoicePreview(url);
  del.onclick = () => { url = ''; show(); };
  show();
  return { get: () => url, clear: () => { if (mr) mr.stop(); url = ''; show(); }, set: (u) => { if (mr) mr.stop(); url = u || ''; show(); } };
}

// ---------------------------------------------------------------- in the reef (needs audio.js: AC, OUT, WET)
// voices go through a gentle underwater low-pass, into the master (so the sound button mutes them) and the reverb
function kVoiceBus(ac) {
  if (KV.bus) return KV.bus;
  const lp = new BiquadFilterNode(ac, { type: 'lowpass', frequency: 3800, Q: 0.4 }), wet = new GainNode(ac, { gain: 0.3 });
  KV.bus = new GainNode(ac, { gain: 1.6 }); KV.bus.connect(lp); lp.connect(OUT); lp.connect(wet); wet.connect(WET);
  return KV.bus;
}
function kPos(o, x, y, z, t) {
  if (o.positionX) { o.positionX.setTargetAtTime(x, t, 0.04); o.positionY.setTargetAtTime(y, t, 0.04); o.positionZ.setTargetAtTime(z, t, 0.04); }
  else o.setPosition(x, y, z);
}
// play animal a's sound: in 3D at the animal, or flat (the card's play button)
function kVoicePlay(ac, a, flat) {
  let b = KV.bufs.get(a.id);
  if (!b) { b = kVoiceBuf(ac, a.rec.snd); if (!b) return; KV.bufs.set(a.id, b); }
  const rate = 0.96 + Math.random() * 0.08, s = new AudioBufferSourceNode(ac, { buffer: b, playbackRate: rate }), v = { a, s, p: null };
  if (flat) s.connect(kVoiceBus(ac));
  else {
    v.p = new PannerNode(ac, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 2.5, rolloffFactor: 1.1, maxDistance: 60 });
    if (v.p.positionX) { v.p.positionX.value = a.P[0]; v.p.positionY.value = a.P[1]; v.p.positionZ.value = a.P[2]; } else v.p.setPosition(a.P[0], a.P[1], a.P[2]);
    s.connect(v.p); v.p.connect(kVoiceBus(ac));
  }
  s.onended = () => { KV.act = KV.act.filter((x) => x !== v); s.disconnect(); if (v.p) v.p.disconnect(); };
  s.start(); KV.act.push(v);
  const t = performance.now() / 1000; a.tk0 = t; a.tk1 = t + b.duration / rate;
}
// 10 Hz from the ambience timer: the listener follows the camera; an animal calls when you come near, then now and
// then while you stay (more often for the one you follow); at most three at once
function krVoices(ac) {
  const t = ac.currentTime, L = ac.listener;
  if (L.positionX) {
    kPos(L, F[CX], F[CY], F[CZ], t);
    L.forwardX.setTargetAtTime(F[FX], t, 0.04); L.forwardY.setTargetAtTime(F[FY], t, 0.04); L.forwardZ.setTargetAtTime(F[FZ], t, 0.04);
    L.upX.setTargetAtTime(F[UX], t, 0.04); L.upY.setTargetAtTime(F[UY], t, 0.04); L.upZ.setTargetAtTime(F[UZ], t, 0.04);
  } else { L.setPosition(F[CX], F[CY], F[CZ]); L.setOrientation(F[FX], F[FY], F[FZ], F[UX], F[UY], F[UZ]); }
  for (const v of KV.act) if (v.p) kPos(v.p, v.a.P[0], v.a.P[1], v.a.P[2], t);
  if (menu || muted) return;
  for (const a of KR.all) {
    if (!a.rec.snd) continue;
    const fol = KR.cam && KR.cam.id === a.id, d = hypot(a.P[0] - F[CX], a.P[1] - F[CY], a.P[2] - F[CZ]);
    if (d > (fol ? 14 : 8)) { a.vNear = 0; continue; }
    if (!a.vNear) { a.vNear = 1; a.vNext = Math.max(a.vNext || 0, t + 0.3 + Math.random() * 0.9); } // just came close: call soon
    if (t >= a.vNext && KV.act.length < 3 && !KV.act.some((v) => v.a === a)) {
      kVoicePlay(ac, a);
      a.vNext = t + kVoiceSecs(a.rec.snd) + (fol ? 5 : 8) + Math.random() * 7;
    }
  }
}
