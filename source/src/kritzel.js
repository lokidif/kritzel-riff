// ============================================================================
// Kritzel-Riff: the drawn animals living in the reef
// ============================================================================
// Not part of the original Abyssal Garden. main.js calls krBakeGround() and krInit() while the world is built,
// krUpdate() and krCamera() each frame before its own camera code, krDraw() inside the scene pass, krLabels() after
// it, and krPickAt() on a click or tap. Each animal's home and path follow from its id and the time from the clock,
// so every screen that shows the reef shows the same animals in the same places.
const KR = { all: [], byId: new Map(), want: new Map(), baking: new Map(), n: 0, nNear: 0, cap: 0, used: 0, free: [], names: true, cam: null, sel: null, fr: 0, idle: 0 };
const KMAX = 256, KHG = 301, KHO = -150, KSCHOOL = 6, KINST = KMAX * (KSCHOOL + 1); // a school draws extra copies
const KF = new Float32Array(KINST * 16), KP = [0, 0, 0], KP2 = [0, 0, 0], KP3 = [0, 0, 0];
let KHM = null, KT = 0;

// --------------------------------------------------------------- seabed height and distance to the rock
// ground height on a 1 m grid, taken from the world generator before it lets go of its data
function krBakeGround(gy) { KHM = new Float32Array(KHG * KHG); for (let j = 0; j < KHG; j++) for (let i = 0; i < KHG; i++) KHM[i + j * KHG] = gy(KHO + i, KHO + j); }
function kGround(x, z) {
  const fx = clamp(x - KHO, 0, KHG - 1.001), fz = clamp(z - KHO, 0, KHG - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = i + j * KHG;
  return mix(mix(KHM[k], KHM[k + 1], u), mix(KHM[k + KHG], KHM[k + KHG + 1], u), v);
}
// distance to the rock in metres (> 0 inside, clamped to ±1), from the camera's collision field (main.js)
function kSd(x, y, z) {
  let o = -1;
  const fx = (x - OX) / VS - CO, fy = (y - OY) / VS, fz = (z - OZ) / VS - CO;
  if (fx >= 0 && fz >= 0 && fy >= 0 && fx < CN * 4 - 1 && fz < CN * 4 - 1 && fy < NY - 1) {
    const ix = fx | 0, iy = fy | 0, iz = fz | 0, u = fx - ix, v = fy - iy;
    const a = cv(ix, iy, iz), b = cv(ix, iy + 1, iz), c = cv(ix, iy, iz + 1), d = cv(ix, iy + 1, iz + 1);
    const p = a + (cv(ix + 1, iy, iz) - a) * u, q = b + (cv(ix + 1, iy + 1, iz) - b) * u, r = c + (cv(ix + 1, iy, iz + 1) - c) * u, s = d + (cv(ix + 1, iy + 1, iz + 1) - d) * u;
    const e = p + (q - p) * v; o = (e + (r + (s - r) * v - e) * (fz - iz)) / 127;
  }
  // the whale fluke and the wreck are meshes outside the rock field: rough fields for them, in their own frames
  for (const S of KSOL) {
    const dx = x - S.x, dy = y - S.y, dz = z - S.z;
    if (hypot(dx - S.bx, dy - S.by, dz - S.bz) > S.br) continue;
    const l = kInvRot(S.q, dx, dy, dz), w = S.id === 10 ? -flukeSd(l[0], l[1], l[2]) : kShipIn(l[0], l[1], l[2]);
    if (w > o) o = w;
  }
  return clamp(o, -1, 1);
}
const KSOL = [];
function krSolids() {
  const S = Wd.solids, d = S.data;
  for (const id of [10, 11]) {
    const g = S.ranges[id]; if (!g) continue;
    for (let i = g[0]; i < g[0] + g[1]; i++) {
      const o = i * 12, q = [d[o + 4], d[o + 5], d[o + 6], d[o + 7]];
      const c = kInvRot([-q[0], -q[1], -q[2], q[3]], 0, id === 10 ? 7 : 0, 0); // bounding sphere centre, world offset
      KSOL.push({ id, x: d[o], y: d[o + 1], z: d[o + 2], q, bx: c[0], by: c[1], bz: c[2], br: (id === 10 ? 11.5 : 20) + 1.5 });
    }
  }
}
// rotate (x, y, z) by the inverse of unit quaternion q
function kInvRot(q, x, y, z) {
  const qx = -q[0], qy = -q[1], qz = -q[2], w = q[3];
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  return [x + w * tx + qy * tz - qz * ty, y + w * ty + qz * tx - qx * tz, z + w * tz + qx * ty - qy * tx];
}
// rough depth inside the wreck's hull (same outline as meshShip), > 0 inside
function kShipIn(x, y, z) {
  const Lh = 17, ax = abs(x / Lh), hb = 5.6 * pow(max(1 - pow(ax, x < 0 ? 3.6 : 2.6), 0), 0.5);
  const dp = 7.6 * (1 - 0.36 * pow(ax, 2.5)), sh = 0.5 + (x > 0 ? 3 : 3.8) * pow(ax, 2.2);
  return -max(abs(z) - hb, -dp - y, y - sh, abs(x) - Lh);
}
// open water around a point: at least ~1 m to the rock at the point and ~0.5 m at six points `r` apart
function kClear(x, y, z, r) {
  if (y > -2.5 || y < kGround(x, z) + 0.7 || hypot(x, z) > 140 || kSd(x, y, z) > -0.95) return false;
  const o = r * 0.7;
  return kSd(x + o, y, z) < -0.4 && kSd(x - o, y, z) < -0.4 && kSd(x, y + o, z) < -0.4 && kSd(x, y - o, z) < -0.4 && kSd(x, y, z + o) < -0.4 && kSd(x, y, z - o) < -0.4;
}
// the skylight that reaches each half-res voxel (kelp and rock shade it), 0..1
let KSKY = null;
function krBakeLight(v) { KSKY = new Uint8Array(v.length / 2); for (let i = 0; i < KSKY.length; i++) KSKY[i] = v[i * 2 + 1]; }
function kSky(x, y, z) {
  const hx = NX / 2, hy = NY / 2, hz = NZ / 2, ix = round((x - OX) / VS / 2), iy = round((y - OY) / VS / 2), iz = round((z - OZ) / VS / 2);
  return ix < 0 || iy < 0 || iz < 0 || ix >= hx || iy >= hy || iz >= hz ? 1 : KSKY[ix + hx * (iy + hy * iz)] / 255;
}
// a spot on the seabed a crawler can walk on: not too steep, with water above it
function kGroundOk(x, z) {
  if (hypot(x, z) > 140) return false;
  const y = kGround(x, z);
  if (y > -3 || abs(kGround(x + 0.8, z) - kGround(x - 0.8, z)) + abs(kGround(x, z + 0.8) - kGround(x, z - 0.8)) > 1.4) return false;
  if (!(kSd(x, y + 0.6, z) < -0.2 && kSd(x, y + 1.3, z) < -0.5)) return false;
  for (let h = 3; h < 16; h += 2.5) if (kSd(x, y + h, z) > -0.3) return false; // open water above: no cave, no overhang
  return true;
}
const kHash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const kRnd = (seed) => { let s = seed | 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; };

// --------------------------------------------------------------- GPU side
function krInit() {
  if (/[?&]debug\b/.test(location.search)) window.KRD = { KR, F, kSd, kGround, kSky, KSOL, POSES, KV, kVoicePack, kVoiceBuf, kVoicePlay, kMuEnc, kMuDec, krPickAt }; // for testing only
  krSolids();
  // a spot in open water in front of each viewpoint: the animals that live there gather around it
  KR.zones = POSES.map((p) => {
    const dx = p[3] - p[0], dy = p[4] - p[1], dz = p[5] - p[2], l = hypot(dx, dy, dz) || 1;
    let c = null;
    for (const d of [12, 10, 14, 8, 16, 18, 6]) { const x = p[0] + dx / l * d, y = p[1] + dy / l * d, z = p[2] + dz / l * d; if (kClear(x, y, z, 2.5)) { c = [x, y, z]; break; } }
    return { c: c || [p[0] + dx / l * 7, p[1] + dy / l * 7 + 1, p[2] + dz / l * 7], d: [dx / l, dy / l, dz / l] };
  });
  const m = mod(W_KRITZEL);
  KR.bgl = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: VF, texture: { viewDimension: '2d-array' } },
    { binding: 1, visibility: VF, texture: { viewDimension: '2d-array' } },
    { binding: 2, visibility: SS.VERTEX, buffer: { type: 'read-only-storage' } }] });
  KR.pipe = device.createRenderPipeline({ layout: device.createPipelineLayout({ bindGroupLayouts: [bgl0, KR.bgl] }),
    vertex: { module: m, entryPoint: 'vs', buffers: [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }] },
    fragment: { module: m, entryPoint: 'fs', targets: [{ format: HDR }] },
    primitive: { topology: 'triangle-list', cullMode: 'none' },
    depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'greater' }, multisample: { count: AA, alphaToCoverageEnabled: AA > 1 } });
  // two grids over the sheet: fine up close (thin tentacles bend smoothly), coarse further out
  const V = [], I = [];
  const grid = (n) => {
    const v0 = V.length / 3, row = n + 1;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) V.push(i / n, j / n, 1);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * row + i, c = a + row; I.push(a, c, a + 1, a + 1, c, c + 1); }
    return v0;
  };
  grid(64); KR.g1n = I.length; KR.g2v = grid(20); KR.g2n = I.length - KR.g1n;
  KR.vb = buf(new Float32Array(V), BU.VERTEX); KR.ib = buf(new Uint32Array(I), BU.INDEX);
  KR.sb = device.createBuffer({ size: KINST * 64, usage: BU.STORAGE | BU.COPY_DST });
  kTexAlloc(8);
}
function kTexAlloc(cap) {
  if (KR.tA) { KR.tA.destroy(); KR.tH.destroy(); }
  KR.cap = cap;
  KR.tA = device.createTexture({ size: [256, 256, cap], format: 'rgba8unorm-srgb', usage: TU.TEXTURE_BINDING | TU.COPY_DST, mipLevelCount: 9 });
  KR.tH = device.createTexture({ size: [256, 256, cap], format: 'r8unorm', usage: TU.TEXTURE_BINDING | TU.COPY_DST });
  KR.bg = device.createBindGroup({ layout: KR.bgl, entries: [{ binding: 0, resource: KR.tA.createView({ dimension: '2d-array' }) },
    { binding: 1, resource: KR.tH.createView({ dimension: '2d-array' }) }, { binding: 2, resource: { buffer: KR.sb } }] });
  for (const a of KR.all) kUpload(a);
}
function kUpload(a) {
  const b = a.bk;
  b.lv.forEach((im, m) => Q.writeTexture({ texture: KR.tA, mipLevel: m, origin: [0, 0, a.ly] }, im.data, { bytesPerRow: im.width * 4, rowsPerImage: im.height }, [im.width, im.height, 1]));
  Q.writeTexture({ texture: KR.tH, origin: [0, 0, a.ly] }, b.mot, { bytesPerRow: 256, rowsPerImage: 256 }, [256, 256, 1]);
}
function kLayer() {
  if (KR.free.length) return KR.free.pop();
  if (KR.used >= KR.cap) kTexAlloc(min(KMAX, KR.cap * 2));
  return KR.used++;
}

// --------------------------------------------------------------- animals: list, homes, paths
// the store's list changed: bake and add the new ones, drop the ones that are gone, and catch up with changed ones
// (a new picture or rig is baked again; a new way of moving, direction or home gets a new route; a new name or call
// just swaps in)
const kLook = (r) => `${r.img.length}:${r.img.slice(-32)}|${r.rig}`, kWay = (r) => `${r.move}|${r.face}|${r.home}`;
function krSync(recs) {
  KR.want = new Map(recs.map((r) => [r.id, r]));
  for (const a of KR.all.slice()) if (!KR.want.has(a.id)) kDrop(a);
  for (const r of recs) {
    const a = KR.byId.get(r.id), look = kLook(r);
    if (a && kLook(a.rec) === look) { if (kWay(a.rec) !== kWay(r)) kSwap(a, r, a.bk); else kRefresh(a, r); continue; }
    if (KR.baking.get(r.id) === look) continue;
    KR.baking.set(r.id, look);
    kBake(r.img, r.rig).then((bk) => {
      if (KR.baking.get(r.id) !== look) return; // a newer picture is on its way
      KR.baking.delete(r.id);
      const now = KR.want.get(r.id), old = KR.byId.get(r.id);
      if (!now || kLook(now) !== look) return;
      if (old) { kSwap(old, now, bk); return; }
      if (KR.all.length >= KMAX) return;
      const a = kMake(now, bk); a.ly = kLayer(); kUpload(a);
      KR.all.push(a); KR.byId.set(a.id, a); KR.cd = true; krChanged();
    }, (e) => { if (KR.baking.get(r.id) === look) KR.baking.delete(r.id); console.warn('Tier nicht lesbar:', r.name, e); });
  }
  krChanged();
}
// same picture, same route: only name, creator or call changed
function kRefresh(a, r) {
  if (a.rec.snd !== r.snd) KV.bufs.delete(a.id);
  if (a.lab && a.rec.name !== r.name) a.lab.textContent = r.name;
  a.rec = r; a.trait = kTrait(r);
}
// the animal in a new shape: a fresh one in its place (same texture layer, same label)
function kSwap(a, r, bk) {
  const b = kMake(r, bk); b.ly = a.ly; b.lab = a.lab; b.lop = -1; b.lem = undefined;
  if (kWay(a.rec) === kWay(r)) { b.s = a.s; b.off = a.off; b.yaw = a.yaw; b.th = a.th; b.flip = a.flip; } // only the picture changed: carry on
  if (b.lab) b.lab.textContent = r.name;
  if (bk !== a.bk) kUpload(b);
  KV.bufs.delete(a.id);
  KR.all[KR.all.indexOf(a)] = b; KR.byId.set(b.id, b); KR.cd = true;
  krChanged();
}
function kDrop(a) {
  KR.all.splice(KR.all.indexOf(a), 1); KR.byId.delete(a.id); KR.free.push(a.ly); KR.cd = true;
  if (a.lab) a.lab.remove();
  KV.bufs.delete(a.id);
  if (KR.sel === a.id) KR.sel = null;
  krChanged();
}
function kMake(r, bk) {
  const R = kRnd(kHash(r.id));
  const a = { rec: r, id: r.id, bk, asp: bk.asp, face: r.face, move: r.move, born: r.born, ph: R() * 60, ly: -1,
    P: [0, 0, 0], T: [1, 0, 0], U: [0, 1, 0], S: [0, 0, 1], dT: [1, 0, 0], dU: [0, 1, 0], dS: [0, 0, 1], th: null, flip: 0, vis: 0, yaw: 0, bank: 0, sz: 1, glow: 0, lab: null, lop: -1, occ: 0 };
  a.zone = r.home >= 0 ? r.home : kHash(r.id + '#') % KPLACES.length;
  // base: how it gets around (a pufferfish and a school swim; a moray without a hole to live in swims too), mt: how
  // its sheet bends (KMT)
  const m = r.move, b = m === 'float' || m === 'crawl' || m === 'chain' || m === 'eel' ? m : 'swim';
  a.base = b; a.mt = KMT[m] || 1; a.den = null; a.pf = 0; a.cp = 0;
  a.size = (b === 'crawl' ? 0.8 : b === 'float' ? 1.05 : b === 'chain' ? 0.95 : 1.1) * (0.85 + R() * 0.35) / sqrt(max(a.asp, 1)) * (m === 'school' ? 0.6 : m === 'eel' ? 1.25 : 1);
  a.speed = b === 'crawl' ? 0.3 + R() * 0.15 : b === 'float' ? 0.12 : b === 'chain' ? 0.25 + R() * 0.1 : 0.7 + R() * 0.5;
  a.amp = m === 'eel' ? 0.05 : b === 'swim' ? 0.07 : 0.03; a.wsp = m === 'eel' ? 3 : b === 'swim' ? 4.5 + a.speed * 2 : b === 'crawl' ? 7 : 1.6;
  // how far along its loop it is (runs on at a.rate, slower or faster depending on its mood), and how it reacts to you
  a.rate = b === 'float' ? 0.4 * a.speed : a.speed; a.s = KT * a.rate + (b === 'float' ? a.ph : a.ph * 7);
  a.trait = kTrait(r); a.B = [0, 0, 0]; a.off = [0, 0, 0]; a.ov = [0, 0, 0]; a.go = 1; a.ex = 0; a.ampK = 1; a.roll = 0; a.rph = 0; a.rollOn = false; a.emo = '';
  kRoute(a, R);
  if (m === 'school') { // its companions: where each keeps (behind, above or below, beside; in body sizes), how big, how fast it weaves
    a.cp = KSCHOOL; a.sw = new Float32Array(KSCHOOL * 5);
    for (let i = 0; i < KSCHOOL; i++) a.sw.set([-0.3 - R() * 1.6, (R() * 2 - 1) * 1.1, (R() * 2 - 1) * 1.5, 0.7 + R() * 0.4, 0.5 + R() * 0.7], i * 5);
  }
  return a;
}
// The parts of each siphonophore, in the order they joined: the first leads along its loop, every other one follows
// in its wake (a.cs metres behind), so the colony drifts as one long chain. Worked out again whenever the list changes.
function kChains() {
  KR.cd = false;
  const G = new Map(); KR.nCh = 0;
  for (const a of KR.all) { a.lead = null; a.ci = 0; a.pre = null; if (a.base !== 'chain') continue; const k = a.rec.kette || a.id; if (!G.has(k)) G.set(k, []); G.get(k).push(a); }
  for (const g of G.values()) {
    g.sort((x, y) => x.born - y.born || (x.id < y.id ? -1 : 1));
    let c = 0; if (g.length > 1) KR.nCh++;
    // a little space between the parts, for the stem that joins them (kStems)
    g.forEach((a, i) => { if (i) c += (g[i - 1].size * g[i - 1].asp + a.size * a.asp) * 0.5 + 0.35; a.lead = g[0]; a.ci = i; a.cs = c; a.cn = g.length; a.zone = g[0].zone; a.pre = i ? g[i - 1] : null; });
  }
}
// its character: chosen in the form, or one picked from its id
const KTRAITS = ['curious', 'shy', 'playful', 'calm'];
const kTrait = (r) => KTRAITS.includes(r.trait) ? r.trait : KTRAITS[kHash(r.id + '~') % KTRAITS.length];
// a home spot in the animal's place, then a closed loop through the water (or over the seabed) around it
function kRoute(a, R) {
  const Z = KR.zones[a.zone], c = Z.c, fl = hypot(Z.d[0], Z.d[2]) || 1, ux = Z.d[0] / fl, uz = Z.d[2] / fl, crawl = a.base === 'crawl';
  if (a.base === 'eel') { // a moray: a hole in the rock, found by looking sideways from open water until the rock begins
    for (let k = 0; k < 160 && !a.den; k++) {
      const sp = k < 80 ? 1 : 1.8, s = (R() * 2 - 1) * 9 * sp, f = (R() * 2 - 1) * 6 * sp;
      const x = c[0] - uz * s + ux * f, z = c[2] + ux * s + uz * f, y = c[1] + (R() * 2 - 1) * 3, an = R() * TAU, dx = cos(an), dz = sin(an), dy = (R() - 0.5) * 0.3;
      if (!kClear(x, y, z, 1.2)) continue;
      for (let t = 0.4; t < 7; t += 0.25) {
        const px = x + dx * t, py = y + dy * t, pz = z + dz * t;
        if (py < kGround(px, pz) + 0.3) break;
        if (kSd(px, py, pz) > 0.05) { if (t > 1.5) { a.den = [px, py, pz]; a.dn = [-dx, -dy, -dz]; } break; }
      }
    }
    if (a.den) { a.hd = a.dn.slice(); a.ext = 0.3; } else a.base = 'swim';
  }
  let h = null;
  for (let k = 0; k < 80 && !h; k++) {
    const sp = k < 40 ? 1 : 1.7, s = (R() * 2 - 1) * 8 * sp, f = (R() * 2 - 1) * 5 * sp;
    const x = c[0] - uz * s + ux * f, z = c[2] + ux * s + uz * f;
    if (crawl) { if (kGroundOk(x, z) && (k > 60 || kSky(x, kGround(x, z) + 1, z) > 0.72)) h = [x, kGround(x, z), z]; } // in the light, out of the kelp
    else { const y = c[1] + (R() * 2 - 1) * 2.5 + 0.8; if (kClear(x, y, z, 2)) h = [x, y, z]; }
  }
  if (!h) h = crawl ? [c[0], kGround(c[0], c[2]), c[2]] : c.slice();
  const pts = [];
  if (a.base !== 'crawl' && a.base !== 'float') { // swimmers, siphonophores (and a moray's spare loop)
    const n = 7, rx = 3 + R() * 3.5, rz = 2.2 + R() * 2.8, y0 = R() * TAU, dir = R() < 0.5 ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const t = (i / n + (R() - 0.5) * 0.06) * TAU * dir, ca = cos(t) * rx, sa = sin(t) * rz;
      let p = [h[0] + ca * cos(y0) - sa * sin(y0), h[1] + sin(t * 2 + y0) * 1.1 + (R() - 0.5) * 0.8, h[2] + ca * sin(y0) + sa * cos(y0)];
      for (let k = 0; k < 14 && !kClear(p[0], p[1], p[2], 1.6); k++) p = [mix(p[0], h[0], 0.2), p[1] + 0.35, mix(p[2], h[2], 0.2)];
      pts.push(p);
    }
  } else if (crawl) {
    const n = 6, r0 = 1.6 + R() * 2.4;
    for (let i = 0; i < n; i++) {
      const t = i / n * TAU + (R() - 0.5) * 0.5, r = r0 * (0.7 + R() * 0.6); let x = h[0] + cos(t) * r, z = h[2] + sin(t) * r;
      for (let k = 0; k < 8 && !kGroundOk(x, z); k++) { x = mix(x, h[0], 0.3); z = mix(z, h[2], 0.3); }
      pts.push([x, 0, z]);
    }
  } else {
    const n = 5, r0 = 0.6 + R() * 0.8;
    for (let i = 0; i < n; i++) { const t = i / n * TAU; pts.push([h[0] + cos(t) * r0, h[1] + (R() - 0.5) * 0.5, h[2] + sin(t) * r0]); }
  }
  // dense closed Catmull-Rom loop + arc length
  const N = 128, L = new Float32Array(N * 3), C = new Float32Array(N + 1), m = pts.length;
  for (let i = 0; i < N; i++) {
    const s = i / N * m, k = floor(s), u = s - k, p0 = pts[(k - 1 + m) % m], p1 = pts[k % m], p2 = pts[(k + 1) % m], p3 = pts[(k + 2) % m];
    for (let o = 0; o < 3; o++) L[i * 3 + o] = 0.5 * (2 * p1[o] + (p2[o] - p0[o]) * u + (2 * p0[o] - 5 * p1[o] + 4 * p2[o] - p3[o]) * u * u + (3 * p1[o] - p0[o] - 3 * p2[o] + p3[o]) * u * u * u);
  }
  if (a.base !== 'crawl' && a.base !== 'float') {
    // where the loop still grazes the rock, lift it, then smooth the bumps out
    for (let i = 0; i < N; i++) for (let k = 0; k < 16 && kSd(L[i * 3], L[i * 3 + 1], L[i * 3 + 2]) > -0.7; k++) L[i * 3 + 1] += 0.3;
    for (let p = 0; p < 2; p++) for (let i = 0; i < N; i++) { const y = L[i * 3 + 1], y0 = L[((i + N - 1) % N) * 3 + 1], y1 = L[((i + 1) % N) * 3 + 1]; L[i * 3 + 1] = max(y, (y0 + y + y1) / 3); }
  }
  for (let i = 1; i <= N; i++) { const j = (i % N) * 3, k = (i - 1) * 3; C[i] = C[i - 1] + hypot(L[j] - L[k], crawl ? 0 : L[j + 1] - L[k + 1], L[j + 2] - L[k + 2]); }
  a.home = a.den || h; a.L = L; a.C = C; a.len = max(C[N], 0.1);
}
function kAt(a, s, o) {
  const N = 128, C = a.C, L = a.L; s = ((s % a.len) + a.len) % a.len;
  let lo = 0, hi = N; while (hi - lo > 1) { const mm = (lo + hi) >> 1; if (C[mm] <= s) lo = mm; else hi = mm; }
  const u = (s - C[lo]) / max(C[lo + 1] - C[lo], 1e-6), i = lo * 3, j = ((lo + 1) % N) * 3;
  o[0] = L[i] + (L[j] - L[i]) * u; o[1] = L[i + 1] + (L[j + 1] - L[i + 1]) * u; o[2] = L[i + 2] + (L[j + 2] - L[i + 2]) * u;
}
// orthonormal frame from a heading and an up hint: T (along the drawing), U (its up), S = T x U (its side)
function kFrame(a, tx, ty, tz, ux, uy, uz) {
  let l = hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
  const d = ux * tx + uy * ty + uz * tz; ux -= tx * d; uy -= ty * d; uz -= tz * d; l = hypot(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l;
  a.T[0] = tx; a.T[1] = ty; a.T[2] = tz; a.U[0] = ux; a.U[1] = uy; a.U[2] = uz;
  a.S[0] = ty * uz - tz * uy; a.S[1] = tz * ux - tx * uz; a.S[2] = tx * uy - ty * ux;
}

// --------------------------------------------------------------- fish food
// A pinch from the shaker (button "Füttern", key G) lands a little in front of you, drifts down and lies on the
// seabed for a while. Residents nearby come to eat it (kMood); the original's fish schools swirl around it (vsFish
// reads KFOOD: the middle of the flakes, and how strongly they draw, eased so the schools glide in and out).
const KFL = [], KFOOD = new Float32Array(4);
function krFeed() {
  if (menu) return false;
  let x = F[CX], y = F[CY], z = F[CZ];
  for (let d = 2.6; d > 0.6; d -= 0.4) { // a free spot in front of the camera
    x = F[CX] + F[FX] * d; y = F[CY] + F[FY] * d + 0.4; z = F[CZ] + F[FZ] * d;
    if (kSd(x, y, z) < -0.5 && y > kGround(x, z) + 0.3) break;
  }
  y = min(y, -1.5);
  for (let i = 0; i < 24; i++) {
    if (KFL.length >= 200) KFL.shift();
    const r = Math.random() * 0.45, an = Math.random() * TAU;
    KFL.push({ x: x + cos(an) * r, y: y + Math.random() * 0.3, z: z + sin(an) * r, vy: 0.1 + Math.random() * 0.12, ph: Math.random() * TAU,
      spin: (Math.random() - 0.5) * 6, c: (Math.random() * 3) | 0, t: 0, down: 0, eaten: false });
  }
  return true;
}
function kFoodStep(dt) {
  let sx = 0, sy = 0, sz = 0, n = 0;
  for (let i = KFL.length - 1; i >= 0; i--) {
    const f = KFL[i]; f.t += dt;
    if (!f.down) { // drifting down, swaying a little
      f.x += sin(f.t * 1.3 + f.ph) * 0.06 * dt; f.z += cos(f.t * 1.1 + f.ph) * 0.06 * dt; f.y -= f.vy * dt;
      if (f.y < kGround(f.x, f.z) + 0.03 || kSd(f.x, f.y, f.z) > -0.05) f.down = f.t;
    }
    if (f.eaten || f.t > 70 || (f.down && f.t - f.down > 18)) { KFL.splice(i, 1); continue; }
    sx += f.x; sy += f.y; sz += f.z; n++;
  }
  const k = 1 - exp(-dt * 0.7);
  if (n) { const e = KFOOD[3] < 0.02 ? 1 : 1 - exp(-dt * 1.5); KFOOD[0] += (sx / n - KFOOD[0]) * e; KFOOD[1] += (sy / n - KFOOD[1]) * e; KFOOD[2] += (sz / n - KFOOD[2]) * e; }
  KFOOD[3] += (min(1, n / 6) - KFOOD[3]) * k;
  if (KFOOD[3] < 0.002 && !n) KFOOD[3] = 0;
}
// the flake this animal goes for: the nearest one it can reach (swimmers through open water, crawlers once it is
// on or near the seabed); looked for twice a second
function kFoodPick(a) {
  const P = a.P, crawl = a.base === 'crawl';
  let best = null, bd = crawl ? 16 : 22;
  for (const f of KFL) {
    if (f.eaten || (crawl && f.y > kGround(f.x, f.z) + 1.2)) continue;
    const d = crawl ? hypot(f.x - P[0], f.z - P[2]) : hypot(f.x - P[0], f.y - P[1], f.z - P[2]);
    if (d < bd) { bd = d; best = f; }
  }
  if (!best) return null;
  if (crawl ? !kGroundOk(best.x, best.z) : !kOpenLine(P[0], P[1], P[2], best.x, best.y, best.z)) return null;
  // shy ones keep away while you hover right over the food
  if (a.trait === 'shy' && hypot(F[CX] - best.x, F[CY] - best.y, F[CZ] - best.z) < 3) return null;
  return best;
}

// --------------------------------------------------------------- every frame
function krUpdate(dt) {
  KT = (Date.now() % 1e9) / 1000;
  const now = Date.now(), tn = performance.now() / 1000;
  kFoodStep(dt);
  if (KR.cd) kChains();
  for (const a of KR.all) {
    if (a.den) kEel(a, dt); // a moray in its hole
    else if (a.base === 'chain') kChainStep(a, dt); // a part of a siphonophore
    else {
      // B: where its loop takes it now; kMood then decides how it feels about you (a push away from B, a speed)
      const B = a.B; kAt(a, a.s, B);
      if (a.base === 'float') B[1] += sin(KT * 0.5 + a.ph) * 0.35;
      kMood(a, dt);
      a.s += dt * a.rate * a.go;
      const o = a.off;
      if (a.base === 'float') {
        a.P[0] = B[0] + o[0]; a.P[1] = B[1] + o[1]; a.P[2] = B[2] + o[2];
        const yw = a.ph + sin(KT * 0.07 + a.ph) * 2.2;
        kFrame(a, cos(yw), 0, sin(yw), 0, 1, 0);
        a.sq = sin(KT * 1.4 + a.ph) * 0.05;
      } else {
        // heading: along the loop at its own pace, plus the push
        kAt(a, a.s + 0.6, KP2); kAt(a, a.s - 0.6, KP3);
        let tx = KP2[0] - KP3[0], ty = KP2[1] - KP3[1], tz = KP2[2] - KP3[2];
        const tl = hypot(tx, ty, tz) || 1, v = max(a.rate * a.go, 0.15) / tl;
        tx = tx * v + a.ov[0]; ty = ty * v + a.ov[1]; tz = tz * v + a.ov[2];
        if (a.base === 'crawl') {
          const x = B[0] + o[0], z = B[2] + o[2], g = kGround(x, z), nx = kGround(x - 0.5, z) - kGround(x + 0.5, z), nz = kGround(x, z - 0.5) - kGround(x, z + 0.5);
          const hop = a.trait === 'curious' || a.trait === 'playful' ? abs(sin(KT * 5 + a.ph)) * 0.3 * a.ex * a.sz : 0;
          a.P[0] = x; a.P[2] = z; a.P[1] = g + a.sz * (0.5 - a.bk.mg) - 0.06 + abs(sin(KT * 6 + a.ph)) * 0.04 * a.sz + hop;
          kFrame(a, tx, 0, tz, nx * 0.5, 2, nz * 0.5);
          a.sq = a.trait === 'shy' ? -0.18 * a.ex : 0; // ducks
        } else {
          const hl = hypot(tx, tz); if (abs(ty) > hl * 0.5) ty = Math.sign(ty) * hl * 0.5;
          // bank into turns
          const yw = atan2(tx, tz); let dy = yw - a.yaw; dy -= Math.round(dy / TAU) * TAU; a.yaw = yw;
          const bk = clamp(-dy / max(dt, 1e-3) * 0.35, -0.45, 0.45); a.bank += (bk - a.bank) * (1 - exp(-dt * 3));
          a.P[0] = B[0] + o[0]; a.P[1] = B[1] + o[1]; a.P[2] = B[2] + o[2];
          kFrame(a, tx, ty, tz, 0, 1, 0);
          const cb = cos(a.bank), sb = sin(a.bank);
          kFrame(a, a.T[0], a.T[1], a.T[2], a.U[0] * cb + a.S[0] * sb, a.U[1] * cb + a.S[1] * sb, a.U[2] * cb + a.S[2] * sb);
          a.sq = 0;
        }
      }
    }
    // a new arrival grows in and glows for a while; the one whose card is open pulses softly
    const age = (now - a.born) / 1000;
    a.sz = a.sz0 = a.size * (age < 0 || age > 2 ? 1 : 0.05 + 0.95 * sstep(0, 2, age)); // sz0: before a pufferfish puffs up (the camera keeps its distance by it)
    if (a.rec.move === 'puff') { // a pufferfish blows itself up to twice its size when you come close, and slowly lets go
      const want = !menu && hypot(F[CX] - a.P[0], F[CY] - a.P[1], F[CZ] - a.P[2]) < 3.5 + a.size * 2 ? 1 : 0;
      a.pf += (want - a.pf) * (1 - exp(-dt * (want > a.pf ? 6 : 0.4)));
      a.sz *= 1 + 0.85 * a.pf; a.sq += 0.14 * a.pf; if (a.pf > 0.5 && !(a.yum > KT)) a.emo = '!';
    }
    a.glow = clamp(1 - age / 25, 0, 1) * 0.8 + (a.base === 'chain' ? 0.55 + 0.45 * sin(KT * 2.2 - (a.ci | 0) * 0.9 + (a.lead || a).ph) : 0) + (KR.sel === a.id ? 0.35 + 0.15 * sin(KT * 4) : 0) + (a.yum > KT ? 0.25 * sstep(0, 0.3, a.yum - KT) : 0);
    // calling out its recorded sound: it wobbles and lights up a little
    if (a.tk1 > tn) { const e = min(1, (tn - a.tk0) * 8, (a.tk1 - tn) * 5); a.sq += sin((tn - a.tk0) * 21) * 0.11 * e; a.glow += 0.2 * e; }
    kFace(a, dt);
  }
}
// A moray: its head out of its hole, the rest of it in the rock. Now and then it comes out a little further and
// draws back again; when you come close, curious and playful ones stretch out to look, the others pull back in.
// Food drifting past within reach: it shoots out and snaps it up. a.ext is how much of it is out (0..1).
function kEel(a, dt) {
  const D = a.den, n = a.dn, len = a.size * a.asp, d = hypot(F[CX] - D[0], F[CY] - D[1], F[CZ] - D[2]);
  let want = 0.32 + 0.3 * (0.5 + 0.5 * sin(KT * 0.21 + a.ph)), emo = '', hx = n[0], hy = n[1], hz = n[2];
  if ((a.fT = (a.fT || 0) - dt) <= 0) {
    a.fT = 0.5; a.food = null;
    if (KFL.length && !menu) {
      let bd = len * 0.95 + 0.4;
      for (const f of KFL) {
        if (f.eaten) continue;
        const fx = f.x - D[0], fy = f.y - D[1], fz = f.z - D[2], fd = hypot(fx, fy, fz);
        if (fd < bd && fx * n[0] + fy * n[1] + fz * n[2] > 0.3 * fd && kOpenLine(D[0] + n[0] * 0.5, D[1] + n[1] * 0.5, D[2] + n[2] * 0.5, f.x, f.y, f.z)) { bd = fd; a.food = f; }
      }
    }
  }
  const f = a.food && !a.food.eaten ? a.food : null;
  if (f) { const fx = f.x - D[0], fy = f.y - D[1], fz = f.z - D[2], fl = hypot(fx, fy, fz) || 1; hx = fx / fl; hy = fy / fl; hz = fz / fl; want = min(fl / len + 0.05, 0.97); }
  else if (!menu && d < 5.5) {
    const k = sstep(5.5, 2.5, d);
    if (a.trait === 'curious' || a.trait === 'playful') { want = mix(want, 0.82, k); emo = k > 0.5 ? '?' : ''; }
    else { want = mix(want, 0.1, k); emo = k > 0.4 ? '!' : ''; }
  }
  if (a.yum > KT) emo = 'mmh';
  a.ext += (want - a.ext) * (1 - exp(-dt * (f ? 3 : want > a.ext ? 0.9 : 4)));
  // the head sways a little around the way out of its hole
  const sw = sin(KT * 0.37 + a.ph) * 0.22 * (f ? 0.2 : 1), cs = cos(sw), sn = sin(sw), H = a.hd, e = 1 - exp(-dt * (f ? 5 : 1.5));
  H[0] += (hx * cs - hz * sn - H[0]) * e; H[1] += (clamp(hy, -0.5, 0.5) - H[1]) * e; H[2] += (hx * sn + hz * cs - H[2]) * e;
  const hl = hypot(H[0], H[1], H[2]) || 1, o = (a.ext - 0.5) * a.sz * a.asp; // the sheet's middle: its front part out of the hole
  a.P[0] = D[0] + H[0] / hl * o; a.P[1] = D[1] + H[1] / hl * o; a.P[2] = D[2] + H[2] / hl * o;
  if (f) { const r = a.ext * len / hl; if (hypot(f.x - D[0] - H[0] * r, f.y - D[1] - H[1] * r, f.z - D[2] - H[2] * r) < 0.45 + 0.25 * a.sz) { f.eaten = true; a.food = null; a.yum = KT + 1.6; a.fT = 0.3; } }
  kFrame(a, H[0], H[1], H[2], 0, 1, 0);
  a.sq = 0; a.emo = emo; a.ampK = f ? 1.6 : 1;
}
// A part of a siphonophore: the first part goes round its loop, the others take the same way a little behind it, and
// the bells pulse one after the other down the chain
function kChainStep(a, dt) {
  const Ld = a.lead && KR.byId.get(a.lead.id) === a.lead ? a.lead : a, B = a.B;
  if (Ld === a) a.s += dt * a.rate;
  const s = Ld.s - (Ld === a ? 0 : a.cs);
  kAt(Ld, s, B); kAt(Ld, s + 0.6, KP2); kAt(Ld, s - 0.6, KP3);
  let tx = KP2[0] - KP3[0], ty = KP2[1] - KP3[1], tz = KP2[2] - KP3[2]; const hl = hypot(tx, tz); if (abs(ty) > hl * 0.5) ty = Math.sign(ty) * hl * 0.5;
  // it snakes: a wave runs from the first part down the chain, sideways and a little up and down
  const sl = sin(KT * 0.9 + Ld.ph - s * 0.75) * 0.55, sx = -tz / (hl || 1), sz = tx / (hl || 1);
  a.P[0] = B[0] + sx * sl; a.P[1] = B[1] + sin(KT * 0.31 + Ld.ph - s * 0.35) * 0.4 + cos(KT * 0.9 + Ld.ph - s * 0.75) * 0.15; a.P[2] = B[2] + sz * sl;
  // heading along the wave, so each part turns with the bend
  const k = cos(KT * 0.9 + Ld.ph - s * 0.75) * 0.75 * 0.55;
  kFrame(a, tx + sx * k * hl, ty, tz + sz * k * hl, 0, 1, 0);
  a.sq = sin(KT * 1.4 + Ld.ph - (Ld === a ? 0 : a.ci) * 0.8) * 0.06; a.emo = '';
}
// How an animal reacts when you swim near, by its character. Curious ones come over and stay a little in front of
// you, nearly still; shy ones dart away and down and come back slowly; playful ones swing to and fro in front of
// you and loop; calm ones doze off. The wanted spot is kept out of the rock, the push eases in and out (a.off, its
// speed a.ov), and a.emo is the sign over the name (krLabels).
function kMood(a, dt) {
  const B = a.B, crawl = a.base === 'crawl', d = hypot(F[CX] - B[0], F[CY] - B[1], F[CZ] - B[2]);
  let vx = F[CX] - B[0], vy = crawl ? 0 : F[CY] - B[1], vz = F[CZ] - B[2];
  const h = hypot(vx, vy, vz) || 1, cam = KR.cam ? 0.6 : 1; // a little less while the camera follows it
  vx /= h; vy /= h; vz /= h;
  let k = 0, tx = 0, ty = 0, tz = 0, go = 1, amp = 1, emo = '', rate = 1.3;
  if (menu) { /* nobody in the water */ }
  else if (a.trait === 'curious') {
    k = sstep(11, 6, d); const w = clamp(d - 2.4 - a.sz, 0, 3.5) * k * cam;
    tx = vx * w; ty = vy * w; tz = vz * w; go = 1 - 0.85 * k; amp = 1 + 0.5 * k; emo = k > 0.6 ? '?' : '';
  } else if (a.trait === 'shy') {
    k = sstep(8, 3.5, d); const w = 4.5 * k * cam;
    tx = -vx * w; ty = (-vy * 0.5 - 0.4) * w; tz = -vz * w; go = 1 + 1.6 * k; amp = 1 + 0.8 * k; emo = k > 0.25 ? '!' : ''; rate = 4;
  } else if (a.trait === 'playful') {
    k = sstep(10, 5.5, d); const w = clamp(d - 3.2 - a.sz, 0, 3) * k * cam, sw = sin(KT * 1.3 + a.ph) * 2.2 * k * cam;
    tx = vx * w - vz * sw; ty = vy * w + sin(KT * 2.6 + a.ph) * 0.5 * k; tz = vz * w + vx * sw; go = 1 - 0.5 * k; amp = 1 + 0.6 * k; emo = k > 0.6 ? '\u2665\ufe0e' : ''; // a heart as text, not as an emoji
  } else {
    k = sstep(4.5, 2.5, d); tx = -vx * 0.6 * k; tz = -vz * 0.6 * k; go = 1 - 0.75 * k; amp = 1 - 0.6 * k; emo = k > 0.6 ? 'z' : '';
  }
  // food in reach beats everything else: it pauses its loop, swims over and eats
  if ((a.fT = (a.fT || 0) - dt) <= 0) { a.fT = 0.5; a.food = KFL.length && !menu ? kFoodPick(a) : null; }
  const f = a.food && !a.food.eaten ? a.food : null;
  if (f) {
    tx = f.x - B[0]; ty = f.y + (crawl ? 0 : 0.15 * a.sz) - B[1]; tz = f.z - B[2]; go = 0.15; amp = 1.4; emo = ''; rate = 1.5;
    if (hypot(f.x - a.P[0], crawl ? 0 : f.y - a.P[1], f.z - a.P[2]) < 0.35 + 0.45 * a.sz) { f.eaten = true; a.food = null; a.yum = KT + 1.6; a.fT = 0.3; }
  }
  if (a.yum > KT) { emo = 'mmh'; amp = 1.5; }
  if (crawl) ty = 0;
  if (!f && (tx || ty || tz)) for (let i = 0; i < 6; i++) {
    const x = B[0] + tx, y = B[1] + ty, z = B[2] + tz;
    if (crawl ? kGroundOk(x, z) : kSd(x, y, z) < -0.55 && y > kGround(x, z) + 0.5 && y < -1.6) break;
    if (i === 5) { tx = ty = tz = 0; break; }
    tx *= 0.6; ty *= 0.6; tz *= 0.6;
  }
  // ease toward the wanted push, no faster than it can swim (a shy one in a hurry, twice that)
  const o = a.off, ov = a.ov, e = 1 - exp(-dt * (hypot(tx, ty, tz) > hypot(o[0], o[1], o[2]) ? rate : 0.7));
  const vmax = (a.base === 'swim' ? 2 + a.speed * 1.5 : a.base === 'float' ? 0.9 : 1.2) * (a.trait === 'shy' && !f ? 2 : a.trait === 'calm' ? 0.7 : 1);
  let mx = (tx - o[0]) * e, my = (ty - o[1]) * e, mz = (tz - o[2]) * e; const ml = hypot(mx, my, mz), lim = vmax * dt;
  if (ml > lim) { mx *= lim / ml; my *= lim / ml; mz *= lim / ml; }
  o[0] += mx; o[1] += my; o[2] += mz; ov[0] = mx / max(dt, 1e-3); ov[1] = my / max(dt, 1e-3); ov[2] = mz / max(dt, 1e-3);
  const g = 1 - exp(-dt * 2.5);
  a.go += (go - a.go) * g; a.ampK += (amp - a.ampK) * g; a.ex += (k - a.ex) * g; a.emo = emo;
  // playful swimmers and floaters loop the loop now and then while you are near
  const ph = (KT * 0.28 + a.ph) % 1; if (ph < a.rph) a.rollOn = a.trait === 'playful' && !crawl && a.ex > 0.5; a.rph = ph;
  a.roll = a.rollOn ? TAU * sstep(0, 0.25, ph) : 0;
}
// The sheet the drawing is on (dT, dU, dS) turns to the camera, upright and leaning back a little when seen from
// above. It shows its front when the animal travels to the right on screen and its back (the drawing mirrored) when
// it travels to the left; when that changes, it turns over like a paper cut-out in about a second. Swimmers tilt
// the sheet nose up or down as they climb or dive. The travel frame (T, U, S) stays for the follow camera.
function kFace(a, dt) {
  let sx = F[CX] - a.P[0], sz = F[CZ] - a.P[2]; const hd = hypot(sx, sz) || 1; sx /= hd; sz /= hd;
  const t0x = sz, t0z = -sx; // up x (toward the camera): the sheet's right
  if (a.base !== 'float') {
    const d = a.T[0] * t0x + a.T[2] * t0z, h = hypot(a.T[0], a.T[2]) * 0.3;
    if (d > h) a.flip = 0; else if (d < -h) a.flip = 1;
  }
  const want = a.flip ? PI : 0;
  if (a.th === null) a.th = want; else a.th += clamp(want - a.th, -dt * 3, dt * 3);
  const c = cos(a.th), s = sin(a.th);
  const tx = c * t0x + s * sx, tz = c * t0z + s * sz, nx = -s * t0x + c * sx, nz = -s * t0z + c * sz;
  const p = (a.base === 'swim' || a.base === 'chain' ? Math.asin(clamp(a.T[1], -0.6, 0.6)) * 0.8 : 0) + a.roll * (a.flip ? -1 : 1), cp = cos(p), sp = sin(p);
  const b = clamp(atan2(F[CY] - a.P[1], hd) * 0.45, -0.6, 0.6), cb = cos(b), sb = sin(b);
  // in-plane tilt p, then lean back b around the sheet's x
  const Tx = cp * tx, Ty = sp, Tz = cp * tz, Ux = -sp * tx, Uy = cp, Uz = -sp * tz;
  a.dT[0] = Tx; a.dT[1] = Ty; a.dT[2] = Tz;
  a.dU[0] = cb * Ux - sb * nx; a.dU[1] = cb * Uy; a.dU[2] = cb * Uz - sb * nz;
  a.dS[0] = sb * Ux + cb * nx; a.dS[1] = sb * Uy; a.dS[2] = sb * Uz + cb * nz;
}
// fills the instance buffer (near animals first, they get the fine grid) and draws; called inside the scene pass
function krDraw(r) {
  const cx = F[CX], cy = F[CY], cz = F[CZ];
  let n = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (const a of KR.all) {
      if (pass === 0) {
        const dx = a.P[0] - cx, dy = a.P[1] - cy, dz = a.P[2] - cz, d = hypot(dx, dy, dz);
        a.vis = d < 170 && (dx * F[FX] + dy * F[FY] + dz * F[FZ] > -a.sz * 2 || d < 3) ? (d < 14 ? 1 : 2) : 0;
      }
      if (a.vis !== pass + 1) continue;
      const o = n++ * 16;
      KF[o] = a.P[0]; KF[o + 1] = a.P[1]; KF[o + 2] = a.P[2]; KF[o + 3] = a.sz;
      kQuat(a.dT, a.dU, a.dS, o + 4);
      KF[o + 8] = a.ly; KF[o + 9] = a.asp; KF[o + 10] = a.ph; KF[o + 11] = a.amp * a.ampK;
      KF[o + 12] = a.face * a.mt; KF[o + 13] = a.wsp; KF[o + 14] = a.glow; KF[o + 15] = a.sq;
      // a school: the companions weave around the one in front, turned the same way, each beating its tail in its own time
      for (let i = 0; i < a.cp; i++) {
        const w = a.sw, q = i * 5, p = n++ * 16, t = KT * w[q + 4] + i * 1.9, k = a.sz;
        const ax = (w[q] + sin(t) * 0.2) * k * a.asp, ay = (w[q + 1] + cos(t * 1.3) * 0.25) * k, az = (w[q + 2] + sin(t * 0.7) * 0.35) * k;
        for (let j = 0; j < 3; j++) KF[p + j] = a.P[j] + a.T[j] * ax + a.U[j] * ay + a.S[j] * az;
        KF[p + 3] = k * w[q + 3];
        for (let j = 4; j < 16; j++) KF[p + j] = KF[o + j];
        KF[p + 10] = a.ph + i * 2.3;
      }
    }
    if (pass === 0) KR.nNear = n;
  }
  KR.n = n;
  if (!n) return;
  Q.writeBuffer(KR.sb, 0, KF, 0, n * 16);
  r.setPipeline(KR.pipe); r.setBindGroup(1, KR.bg); r.setVertexBuffer(0, KR.vb); r.setIndexBuffer(KR.ib, 'uint32');
  if (KR.nNear) r.drawIndexed(KR.g1n, KR.nNear, 0, 0, 0);
  if (n > KR.nNear) r.drawIndexed(KR.g2n, n - KR.nNear, KR.g1n, KR.g2v, KR.nNear);
}
// rotation (columns T, U, S) as a quaternion into KF[o..o+3]
function kQuat(T, U, S, o) {
  const m00 = T[0], m10 = T[1], m20 = T[2], m01 = U[0], m11 = U[1], m21 = U[2], m02 = S[0], m12 = S[1], m22 = S[2], tr = m00 + m11 + m22;
  let x, y, z, w;
  if (tr > 0) { const s = sqrt(tr + 1) * 2; w = s / 4; x = (m21 - m12) / s; y = (m02 - m20) / s; z = (m10 - m01) / s; }
  else if (m00 > m11 && m00 > m22) { const s = sqrt(1 + m00 - m11 - m22) * 2; w = (m21 - m12) / s; x = s / 4; y = (m01 + m10) / s; z = (m02 + m20) / s; }
  else if (m11 > m22) { const s = sqrt(1 + m11 - m00 - m22) * 2; w = (m02 - m20) / s; x = (m01 + m10) / s; y = s / 4; z = (m12 + m21) / s; }
  else { const s = sqrt(1 + m22 - m00 - m11) * 2; w = (m10 - m01) / s; x = (m02 + m20) / s; y = (m12 + m21) / s; z = s / 4; }
  KF[o] = x; KF[o + 1] = y; KF[o + 2] = z; KF[o + 3] = w;
}

// --------------------------------------------------------------- camera: follow an animal, tour, places
// a short dip to dark water hides every jump of the camera
function krFade(fn) {
  const el = $('fd'); if (KR.fading) { KR.fading = fn; return; }
  KR.fading = fn; el.classList.add('on');
  setTimeout(() => { const f = KR.fading; KR.fading = null; f(); setTimeout(() => el.classList.remove('on'), 80); }, 340);
}
function krStopCam() { if (KR.cam) { KR.cam = null; krCamChanged(); } }
function krFollow(id) { krFade(() => { KR.cam = { m: 'follow', id, snap: 1 }; krCamChanged(); }); }
function krPlace(i) { krFade(() => { KR.cam = null; lookAt(...POSES[i]); F[VX] = F[VY] = F[VZ] = 0; krCamChanged(); }); }
function krRide() { krFade(() => { F[FLT] = 0; KR.cam = { m: 'fly', seen: new Set(), tgt: null, out: null, w: 0, v: 1, t1: 0, nx: 0, lx: 0, ly: 0, lz: 0 }; krCamChanged(); }); }
// The tour visits the residents one after another, each for KDWELL seconds, always the nearest one not seen yet;
// the camera glides over when the way is open and not far, otherwise the picture fades across
const KDWELL = 14;
function krTour(on) {
  if (on === undefined) on = !(KR.cam && (KR.cam.m === 'tour' || KR.cam.m === 'fly'));
  if (!on) { krStopCam(); return; }
  if (!KR.all.length) { krRide(); return; }
  const c = { m: 'tour', id: null, seen: new Set(), t0: 0 };
  krFade(() => { kTourSet(c, kTourPick(c)); c.snap = 1; KR.cam = c; krCamChanged(); });
}
function kTourPick(c) {
  const at = KR.byId.get(c.id), from = at ? at.P : [F[CX], F[CY], F[CZ]];
  const all = KR.all.filter((a) => !(a.ci > 0)); // a siphonophore once, at its first part
  let left = all.filter((a) => !c.seen.has(a.id));
  if (!left.length) { c.seen = new Set(c.id ? [c.id] : []); left = all.filter((a) => !c.seen.has(a.id)); if (!left.length) left = all; }
  let best = left[0], bd = Infinity;
  for (const a of left) { const d = hypot(a.P[0] - from[0], a.P[1] - from[1], a.P[2] - from[2]); if (d < bd) { bd = d; best = a; } }
  return best;
}
function kTourSet(c, a) {
  if (c.id && c.id !== a.id && !c.back) (c.hist || (c.hist = [])).push(c.id); // the way back (arrow left)
  c.back = 0; c.seen.add(a.id); c.id = a.id; c.t0 = KT; c.cut = 0; c.aim = 1; krTourShow(c, a); }
// back to the one before (arrow left in the tour)
function krTourBack() {
  const c = KR.cam; if (!c || c.m !== 'tour' || c.cut || !c.hist) return;
  let a = null; while (c.hist.length && !a) a = KR.byId.get(c.hist.pop()) || null;
  if (!a) return;
  c.back = 1; c.cut = 1; krFade(() => { kTourSet(c, a); c.snap = 1; });
}
// the arrow keys: the next or the previous resident; in the tour its own order, otherwise the order they came in
// (a siphonophore once, at its first part), the camera following each
function krStep(dir) {
  const c = KR.cam;
  if (c && c.m === 'tour') { if (dir > 0) krTourNext(); else krTourBack(); return; }
  const all = KR.all.filter((a) => !(a.ci > 0)).sort((a, b) => a.born - b.born); if (!all.length) return;
  const cur = c && c.m === 'follow' ? all.findIndex((a) => a.id === c.id) : -1;
  krFollow(all[cur < 0 ? (dir > 0 ? 0 : all.length - 1) : (cur + dir + all.length) % all.length].id);
}
// on to the next one (also the tour bar's "Weiter")
function krTourNext() {
  const c = KR.cam; if (!c || c.m !== 'tour' || c.cut) return;
  if (!KR.all.length) { krTour(false); return; }
  const a = kTourPick(c), D = 2.2 + (a.sz0 || a.sz) * 2.4, k = { dx: 0, dy: 0, dz: 0 };
  kAim(k, a, c.px, c.pz);
  const sp = kCamSpot(a, k, D);
  if (c.px !== undefined && hypot(sp[0] - c.px, sp[1] - c.py, sp[2] - c.pz) < 45 && kOpenLine(c.px, c.py, c.pz, sp[0], sp[1], sp[2])) { kTourSet(c, a); c.glide = 1; }
  else { c.cut = 1; krFade(() => { kTourSet(c, a); c.snap = 1; }); }
}
// the camera's side of the animal: its broad side nearer to (x, z), a little behind it
function kAim(c, a, x, z) {
  const sd = (x - a.P[0]) * a.S[0] + (z - a.P[2]) * a.S[2] >= 0 ? 1 : -1;
  c.dx = a.S[0] * sd - a.T[0] * 0.35; c.dy = a.base === 'crawl' ? 0.75 : 0.3; c.dz = a.S[2] * sd - a.T[2] * 0.35;
}
// open water all the way between two points
function kOpenLine(x0, y0, z0, x1, y1, z1) {
  const d = hypot(x1 - x0, y1 - y0, z1 - z0);
  for (let s = 0; s < d; s += 0.6) {
    const t = s / d, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, z = z0 + (z1 - z0) * t;
    if (kSd(x, y, z) > -0.4 || y < kGround(x, z) + 0.4) return false;
  }
  return true;
}
// The round trip keeps to its path, but when it passes a resident it turns the view to it for a few seconds, slows
// down and then goes on, from one to the next where several live together; each one once a round. The path's own view (P6 from flyAt) is the way forward.
const KGLANCE = 4.5;
function kRideLook(c, dt) {
  const px = P6[0], py = P6[1], pz = P6[2];
  let fx = P6[3] - px, fy = P6[4] - py, fz = P6[5] - pz; const fl = hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
  let a = c.tgt ? KR.byId.get(c.tgt) : null;
  if (c.tgt && !a) c.tgt = null;
  if (a) { // let go once it is behind, far off or hidden, or after a while
    const dx = a.P[0] - px, dy = a.P[1] - py, dz = a.P[2] - pz, d = hypot(dx, dy, dz);
    if (KT - c.t1 > KGLANCE || d > 22 || (dx * fx + dy * fy + dz * fz) / d < -0.7 || ((c.k = (c.k | 0) + 1) % 12 === 0 && !kSeen(px, py, pz, [a.P[0], a.P[1] + a.sz * 0.3, a.P[2]], a.sz))) {
      c.out = c.tgt; c.tgt = null; a = null; c.nx = 0; // straight on to the next one if there is one
    }
  }
  if (!a && KT > c.nx) { // someone close ahead (once it has stopped, also beside), in plain view, not looked at this round?
    c.nx = KT + 0.4; let bd = 20; const ahead = c.v < 0.5 ? -0.5 : 0.3;
    for (const b of KR.all) {
      if (c.seen.has(b.id) || b.ci > 0) continue;
      const dx = b.P[0] - px, dy = b.P[1] - py, dz = b.P[2] - pz, d = hypot(dx, dy, dz);
      if (d < bd && d > 1.2 && (dx * fx + dy * fy + dz * fz) / d > ahead && kSeen(px, py, pz, [b.P[0], b.P[1] + b.sz * 0.3, b.P[2]], b.sz)) { bd = d; a = b; }
    }
    if (a) { c.tgt = a.id; c.out = null; c.t1 = KT; c.seen.add(a.id); }
  }
  c.w += ((a ? 1 : 0) - c.w) * (1 - exp(-dt * 1.3));
  // the view eases from one to the next; while turning back it keeps following the one it just let go
  const b = a || (c.out && KR.byId.get(c.out));
  if (b) { const e = c.w < 0.05 ? 1 : 1 - exp(-dt * 2.5); c.lx += (b.P[0] - c.lx) * e; c.ly += (b.P[1] - c.ly) * e; c.lz += (b.P[2] - c.lz) * e; }
  if (c.w < 0.002) { c.w = 0; c.out = null; return; }
  const w = c.w * c.w * (3 - 2 * c.w);
  let gx = c.lx - px, gy = c.ly - py, gz = c.lz - pz; const gl = hypot(gx, gy, gz) || 1;
  gx = fx + (gx / gl - fx) * w; gy = fy + (gy / gl - fy) * w; gz = fz + (gz / gl - fz) * w;
  lookAt(px, py, pz, px + gx * 10, py + gy * 10, pz + gz * 10);
}
// returns true when it placed the camera this frame (main.js then skips the swimming controls)
// a camera spot D from the animal, in open water and with a clear view of it: the wanted direction first, then
// turning around the animal and rising; a turn sticks (c.dx/dy/dz), so the camera does not flip back into the rock
function kCamSpot(a, c, D) {
  const P = a.P;
  for (let i = 0; i < 13; i++) {
    const ang = (i & 1 ? 1 : -1) * ((i + 1) >> 1) * 0.5, cs = cos(ang), sn = sin(ang);
    const x = c.dx * cs - c.dz * sn, z = c.dx * sn + c.dz * cs, y = c.dy + i * 0.07, l = hypot(x, y, z) || 1;
    const px = P[0] + x / l * D, py = min(P[1] + y / l * D, -1.4), pz = P[2] + z / l * D;
    if (kSd(px, py, pz) < -0.6 && py > kGround(px, pz) + 0.7 && kSeen(px, py, pz, P, a.sz)) {
      if (i) { c.dx = x / l; c.dy = y / l; c.dz = z / l; }
      return [px, py, pz];
    }
  }
  // nothing free around it: slide in toward the animal (and up) until the rock is out of the way
  const l = hypot(c.dx, c.dy, c.dz) || 1; let px = P[0] + c.dx / l * D, py = P[1] + c.dy / l * D, pz = P[2] + c.dz / l * D;
  for (let k = 0; k < 14 && kSd(px, py, pz) > -0.55; k++) { px = mix(px, P[0], 0.18); py = mix(py, P[1], 0.18) + 0.3; pz = mix(pz, P[2], 0.18); }
  return [px, min(max(py, kGround(px, pz) + 0.8), -1.4), pz];
}
// nothing solid on the line from (x, y, z) to the animal
function kSeen(x, y, z, P, r) {
  const dx = P[0] - x, dy = P[1] - y, dz = P[2] - z, d = hypot(dx, dy, dz);
  for (let s = 0.5; s < d - r * 0.6; s += 0.5) {
    const t = s / d, qx = x + dx * t, qy = y + dy * t, qz = z + dz * t;
    if (kSd(qx, qy, qz) > -0.1 || qy < kGround(qx, qz) - 0.05) return false;
  }
  return true;
}
function krCamera(dt) {
  const c = KR.cam; if (!c) return false;
  F[VX] = F[VY] = F[VZ] = 0;
  if (c.m === 'fly') {
    if (!c.cut) { // the path runs at about 8 m/s; while it looks at someone it nearly stops
      c.v += ((c.tgt ? 0.1 : 1) - c.v) * (1 - exp(-dt * 2.2));
      F[FLT] += dt * c.v;
      if (F[FLT] > FLYT - 0.4) { c.cut = 1; krFade(() => { F[FLT] = 0; c.cut = 0; c.seen.clear(); c.tgt = c.out = null; c.w = 0; c.v = 1; }); }
    }
    flyAt(); kRideLook(c, dt); return true;
  }
  if (c.m === 'tour' && KT - c.t0 > KDWELL && !c.cut && !c.glide) krTourNext();
  const a = KR.byId.get(c.id);
  if (!a) {
    if (c.m === 'tour' && KR.all.length) { if (!c.cut) { c.cut = 1; krFade(() => { kTourSet(c, kTourPick(c)); c.snap = 1; }); } return true; }
    KR.cam = null; krCamChanged(); return false;
  }
  const D = 2.2 + (a.sz0 || a.sz) * 2.4, cy = a.base === 'crawl' ? 0.75 : 0.3; // crawlers are seen from a little above
  if (c.snap || c.aim) { // start beside the animal's broad side, the side nearer the old view
    kAim(c, a, F[CX], F[CZ]); c.aim = 0;
  } else { // drift toward the nearer broad side, keep the distance
    const sd = c.dx * a.S[0] + c.dz * a.S[2] >= 0 ? 1 : -1, k = 1 - exp(-dt * 0.5);
    c.dx += (a.S[0] * sd - a.T[0] * 0.35 - c.dx) * k; c.dz += (a.S[2] * sd - a.T[2] * 0.35 - c.dz) * k; c.dy += (cy - c.dy) * k;
  }
  const sp = kCamSpot(a, c, D), px = sp[0], py = sp[1], pz = sp[2];
  if (c.snap) { c.px = px; c.py = py; c.pz = pz; c.lx = a.P[0]; c.ly = a.P[1]; c.lz = a.P[2]; c.snap = 0; }
  // gliding over to the next one of the tour: slower, and the view turns along
  if (c.glide && hypot(px - c.px, py - c.py, pz - c.pz) < 0.6) c.glide = 0;
  const e = 1 - exp(-dt * (c.glide ? 0.6 : 2.5)), e2 = 1 - exp(-dt * (c.glide ? 1.4 : 6));
  c.px += (px - c.px) * e; c.py += (py - c.py) * e; c.pz += (pz - c.pz) * e;
  c.py = Math.max(c.py, kGround(c.px, c.pz) + 0.6);
  c.lx += (a.P[0] - c.lx) * e2; c.ly += (a.P[1] - c.ly) * e2; c.lz += (a.P[2] - c.lz) * e2;
  lookAt(c.px, c.py, c.pz, c.lx, c.ly, c.lz);
  return true;
}

// --------------------------------------------------------------- names over the animals, clicking them
// is the rock in the way between the camera and the animal?
function kOcc(a, d) {
  const dx = (a.P[0] - F[CX]) / d, dy = (a.P[1] - F[CY]) / d, dz = (a.P[2] - F[CZ]) / d;
  for (let s = 0.6; s < d - a.sz; s += 0.9) { const x = F[CX] + dx * s, y = F[CY] + dy * s, z = F[CZ] + dz * s; if (kSd(x, y, z) > 0.15 || y < kGround(x, z) - 0.2) return 1; }
  return 0;
}
function krLabels() {
  const box = $('lbl'), cw = canvas.clientWidth, ch = canvas.clientHeight, asp = W / H;
  kFoodDraw(cw, ch, asp);
  KR.fr = (KR.fr + 1) | 0;
  for (let i = 0; i < KR.all.length; i++) {
    const a = KR.all[i];
    if (!a.lab) { a.lab = document.createElement('span'); a.lab.textContent = a.rec.name; a.lab.style.opacity = 0; box.appendChild(a.lab); }
    let op = 0;
    // the mood sign (?, !, a heart, z) goes with the names: names off, signs off too
    const em = menu || !KR.names ? '' : a.emo;
    if (em !== a.lem) { a.lem = em; if (em) a.lab.dataset.emo = em; else delete a.lab.dataset.emo; }
    // the one the round trip looks at shows its name even with names off
    const foc = KR.cam && KR.cam.m === 'fly' && KR.cam.tgt === a.id;
    const nn = !KR.names && !foc; if (nn !== a.lnn) { a.lnn = nn; a.lab.classList.toggle('nn', nn); }
    if (!menu && (KR.names || em || foc) && a.vis && !(a.ci > 0 && KR.sel !== a.id)) {
      const x = a.P[0] - F[CX], y = a.P[1] + a.sz * 0.62 - F[CY], z = a.P[2] - F[CZ], zf = x * F[FX] + y * F[FY] + z * F[FZ], d = hypot(x, y, z);
      if (zf > 0.5 && d < 40) {
        if ((KR.fr + i) % 8 === 0) a.occ = kOcc(a, d);
        const sx = (x * F[RX] + z * F[RZ]) / (zf * TANH * asp), sy = (x * F[UX] + y * F[UY] + z * F[UZ]) / (zf * TANH);
        if (abs(sx) < 1.1 && abs(sy) < 1.1 && !a.occ) {
          op = clamp((40 - d) / 10, 0, 1);
          a.lab.style.transform = `translate(${((sx * 0.5 + 0.5) * cw).toFixed(1)}px,${((0.5 - sy * 0.5) * ch).toFixed(1)}px) translate(-50%,-100%) scale(${clamp(9 / d, 0.6, 1.25).toFixed(2)})`;
        }
      }
    }
    if (op !== a.lop) { a.lop = op; a.lab.style.opacity = op; }
    const tk = a.tk1 > performance.now() / 1000; if (tk !== !!a.ltk) { a.ltk = tk; a.lab.classList.toggle('talk', tk); }
  }
}
// the flakes, small and tumbling, on a canvas over the scene (they are always close to the camera, so no fog or rock
// hides them)
const KFC = ['#ffd27a', '#f2933d', '#d8683a'];
function kFoodDraw(cw, ch, asp) {
  const cv = $('food'), x = cv.getContext('2d'), dpr = min(devicePixelRatio || 1, 2), w = Math.round(cw * dpr), h = Math.round(ch * dpr);
  if (!KFL.length && !cv.dirty && !KR.nCh) return;
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h); cv.dirty = KFL.length > 0 || KR.nCh > 0;
  if (menu) return;
  if (KR.nCh) kStems(x, w, h, asp, dpr);
  for (const f of KFL) {
    const px = f.x - F[CX], py = f.y - F[CY], pz = f.z - F[CZ], zf = px * F[FX] + py * F[FY] + pz * F[FZ];
    if (zf < 0.3 || zf > 30) continue;
    const sx = (px * F[RX] + pz * F[RZ]) / (zf * TANH * asp), sy = (px * F[UX] + py * F[UY] + pz * F[UZ]) / (zf * TANH);
    if (abs(sx) > 1.1 || abs(sy) > 1.1) continue;
    const r = max(0.016 / (zf * TANH) * h * 0.5, 1.3 * dpr), an = f.ph + f.t * f.spin;
    x.setTransform(cos(an) * r, sin(an) * r, -sin(an) * r * (0.45 + 0.35 * abs(sin(f.t * 2 + f.ph))), cos(an) * r * (0.45 + 0.35 * abs(sin(f.t * 2 + f.ph))), (sx * 0.5 + 0.5) * w, (0.5 - sy * 0.5) * h);
    x.globalAlpha = clamp(1.3 - zf / 22, 0, 1) * (f.down ? clamp(1 - (f.t - f.down - 14) / 4, 0, 1) : 1);
    x.fillStyle = KFC[f.c]; x.beginPath(); x.arc(0, 0, 1, 0, TAU); x.fill();
  }
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1;
}
// The glowing stem of each siphonophore, from the back of one part to the front of the next, sagging and swaying,
// with a few short tentacles hanging from it. Drawn over the scene like the flakes; left out where the rock hides
// either end, and fading into the distance.
const KSP = [0, 0, 0], KSQ = [0, 0, 0];
function kProj(px, py, pz, w, h, asp, o) {
  px -= F[CX]; py -= F[CY]; pz -= F[CZ];
  const zf = px * F[FX] + py * F[FY] + pz * F[FZ]; o[2] = zf; if (zf < 0.3) return false;
  o[0] = ((px * F[RX] + pz * F[RZ]) / (zf * TANH * asp) * 0.5 + 0.5) * w; o[1] = (0.5 - (px * F[UX] + py * F[UY] + pz * F[UZ]) / (zf * TANH) * 0.5) * h;
  return true;
}
function kStems(x, w, h, asp, dpr) {
  x.save(); x.lineCap = 'round'; x.globalCompositeOperation = 'lighter';
  for (let i = 0; i < KR.all.length; i++) {
    const a = KR.all[i], p = a.pre;
    if (!p || !a.vis || !p.vis) continue;
    const d = hypot(a.P[0] - F[CX], a.P[1] - F[CY], a.P[2] - F[CZ]); if (d > 32) continue;
    if ((KR.fr + i) % 8 === 0) a.socc = kOcc(a, d) || kOcc(p, max(d, 1));
    if (a.socc) continue;
    const lp = p.sz * p.asp * 0.42, la = a.sz * a.asp * 0.42; // just inside each drawing's outline
    if (!kProj(p.P[0] - p.T[0] * lp, p.P[1] - p.T[1] * lp + p.sz * 0.15, p.P[2] - p.T[2] * lp, w, h, asp, KSP) ||
        !kProj(a.P[0] + a.T[0] * la, a.P[1] + a.T[1] * la + a.sz * 0.15, a.P[2] + a.T[2] * la, w, h, asp, KSQ)) continue;
    const zf = (KSP[2] + KSQ[2]) / 2, px = h / (zf * TANH * 2), al = clamp(1.25 - d / 26, 0, 1); // px: pixels per metre there
    const pulse = 0.6 + 0.4 * sin(KT * 2.2 - a.ci * 0.9 + (a.lead || a).ph);
    const mx = (KSP[0] + KSQ[0]) / 2 + sin(KT * 1.3 + i) * 0.08 * px, my = (KSP[1] + KSQ[1]) / 2 + 0.22 * px;
    x.globalAlpha = al * (0.55 + 0.45 * pulse); x.shadowColor = '#7ff3ff'; x.shadowBlur = 0.25 * px;
    x.strokeStyle = '#9ff6ff'; x.lineWidth = max(0.045 * px, 1.2 * dpr);
    x.beginPath(); x.moveTo(KSP[0], KSP[1]); x.quadraticCurveTo(mx, my, KSQ[0], KSQ[1]); x.stroke();
    // tentacles: three thin threads from the stem, swaying
    x.lineWidth = max(0.018 * px, 0.8 * dpr); x.strokeStyle = '#c9a7ff'; x.shadowColor = '#b48cff';
    for (let k = 1; k <= 3; k++) {
      const t = k / 4, u = 1 - t, sx = u * u * KSP[0] + 2 * u * t * mx + t * t * KSQ[0], sy = u * u * KSP[1] + 2 * u * t * my + t * t * KSQ[1];
      const sw = sin(KT * 1.7 + k * 2.1 + i) * 0.12 * px, len = (0.35 + 0.15 * k % 2) * px;
      x.beginPath(); x.moveTo(sx, sy); x.quadraticCurveTo(sx + sw, sy + len * 0.5, sx + sw * 1.8, sy + len); x.stroke();
    }
  }
  x.restore();
}
// the animal under a point of the canvas (CSS pixels), or null
function krPickAt(px, py) {
  const cw = canvas.clientWidth, ch = canvas.clientHeight, nx = (px / cw * 2 - 1) * TANH * W / H, ny = (1 - py / ch * 2) * TANH;
  let dx = F[FX] + F[RX] * nx + F[UX] * ny, dy = F[FY] + F[UY] * ny, dz = F[FZ] + F[RZ] * nx + F[UZ] * ny; const l = hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
  let best = null, bt = 1e9, box = null, xt = 1e9; // a hit on the drawing wins; inside its box (thin tentacles) is next
  for (const a of KR.all) {
    if (!a.vis) continue;
    const ox = F[CX] - a.P[0], oy = F[CY] - a.P[1], oz = F[CZ] - a.P[2];
    const T = a.dT, U = a.dU, S = a.dS; // the sheet as drawn this frame
    const d2 = dx * S[0] + dy * S[1] + dz * S[2]; if (abs(d2) < 1e-4) continue;
    const t = -(ox * S[0] + oy * S[1] + oz * S[2]) / d2; if (t <= 0 || t >= bt) continue;
    const lx = ((ox + dx * t) * T[0] + (oy + dy * t) * T[1] + (oz + dz * t) * T[2]) / a.sz, ly = ((ox + dx * t) * U[0] + (oy + dy * t) * U[1] + (oz + dz * t) * U[2]) / a.sz;
    let u = lx / a.asp + 0.5; const v = 0.5 - ly;
    if (u < 0 || u >= 1 || v < 0 || v >= 1) continue;
    if (a.face < 0) u = 1 - u;
    if (t < xt) { box = a; xt = t; }
    const pu = u * 32 | 0, pv = v * 32 | 0; let on = false; // the outline, thickened by a cell
    for (let j = max(pv - 1, 0); j <= min(pv + 1, 31) && !on; j++) for (let i = max(pu - 1, 0); i <= min(pu + 1, 31); i++) if (a.bk.pick[j * 32 + i] >= 90) { on = true; break; }
    if (!on) continue;
    best = a; bt = t;
  }
  if (!best) { best = box; bt = xt; }
  if (best) for (let s = 0.5; s < bt - 0.3; s += 0.5) if (kSd(F[CX] + dx * s, F[CY] + dy * s, F[CZ] + dz * s) > 0.1) return null;
  return best;
}
