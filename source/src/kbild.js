// ============================================================================
// Kritzel-Riff: from a photo of a drawing to a cut-out, and from a cut-out to the animal's textures
// ============================================================================
const kCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const kImg = (src) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('Bild nicht lesbar')); im.src = src; });

// Photo of a drawing on paper (or the drawing pad) -> cut-out in `out`, at most 320 px: everything inside the drawn
// outline, with the paper in it turned clean white and the strokes kept; outside the outline it is transparent.
// Small gaps in the outline are bridged; the table, the paper's edge and stray dots fall away. `lvl` (0..100) is how
// dark a stroke has to be to count. Returns false if no drawing was found.
function kCutout(src, lvl, out) {
  const k = 720 / Math.max(src.width, src.height), W = Math.max(24, Math.round(src.width * k)), H = Math.max(24, Math.round(src.height * k)), N = W * H;
  const wc = kCanvas(W, H), wx = wc.getContext('2d', { willReadFrequently: true });
  wx.fillStyle = '#fff'; wx.fillRect(0, 0, W, H); wx.imageSmoothingQuality = 'high'; wx.drawImage(src, 0, 0, W, H);
  const p = wx.getImageData(0, 0, W, H).data, bg = kPaper(p, W, H);
  // each pixel against the paper behind it, per channel; a stroke is where the channel that drops most drops below t
  // (so a yellow line on white counts as much as a grey one)
  const t = 0.93 - lvl * 0.0035, q = new Float32Array(N * 3), ink = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    let m = 9;
    for (let c = 0; c < 3; c++) { const v = p[i * 4 + c] / Math.max(bg[i * 3 + c], 8); q[i * 3 + c] = v; if (v < m) m = v; }
    ink[i] = m < t ? 1 : 0;
  }
  // paper grain and dust: specks of a few pixels are no strokes
  const I = kLabel(ink, W, H), amin = Math.max(6, N * 4e-5);
  for (let i = 0; i < N; i++) if (ink[i] && I.area[I.lab[i]] < amin) ink[i] = 0;
  // close the gaps a pen leaves in an outline (a stroke that stops short of the next one), then fill the inside
  const br = kBridge(ink, W, H, Math.round(Math.max(W, H) * 0.03));
  const S = kFill(br, kDist(br.map((v) => 1 - v), W, H, false), W, H, 2);
  if (!S) { out.width = out.height = 10; return false; }
  // colour: paper -> white, strokes and colours kept, measured against the paper so the light in the photo is gone
  const o = new ImageData(W, H), od = o.data, lo = 0.1, hi = 0.86;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let i = 0; i < N; i++) {
    if (!S.m[i]) continue;
    const x = i % W, y = (i / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    for (let c = 0; c < 3; c++) od[i * 4 + c] = Math.pow(Math.min(Math.max((q[i * 3 + c] - lo) / (hi - lo), 0), 1), 1.7) * 255; // pencil reads darker
    od[i * 4 + 3] = 255;
  }
  if (x1 - x0 < 6 || y1 - y0 < 6) { out.width = out.height = 10; return false; }
  const tmp = kCanvas(W, H); tmp.getContext('2d').putImageData(o, 0, 0);
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1, s = Math.min(1, 320 / Math.max(cw, ch));
  out.width = Math.max(1, Math.round(cw * s)); out.height = Math.max(1, Math.round(ch * s));
  const ox = out.getContext('2d'); ox.imageSmoothingQuality = 'high'; ox.drawImage(tmp, x0, y0, cw, ch, 0, 0, out.width, out.height);
  return true;
}
// Gaps in outlines: every free end of a stroke (on the strokes thinned to one pixel) is joined by a short line to the
// nearest stroke ahead of it within R px, unless that is just its own stroke a little further back. Closed shapes
// (a tentacle's tip, an eye) have no free ends, so the space between two tentacles stays open.
function kBridge(ink, W, H, R) {
  const N = W * H, sk = kThin(ink, W, H), out = ink.slice(), seen = new Int32Array(N), q = new Int32Array(N), gd = new Uint16Array(N);
  const nb = (i) => { const r = []; for (const o of [-W - 1, -W, -W + 1, -1, 1, W - 1, W, W + 1]) if (sk[i + o]) r.push(i + o); return r; };
  let id = 0; kBridge.n = 0;
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
    const e = y * W + x; if (!sk[e] || nb(e).length !== 1) continue;
    // its direction: from 8 px back along the stroke to the end
    let b = e, pb = -1;
    for (let s = 0; s < 8; s++) { const n = nb(b).filter((j) => j !== pb); if (!n.length) break; pb = b; b = n[0]; }
    let dx = x - b % W, dy = y - ((b / W) | 0); const dl = Math.hypot(dx, dy); if (dl < 2) continue; dx /= dl; dy /= dl;
    // its own stroke: everything reachable along the ink within 3R
    id++; let h = 0, t = 0; q[t++] = e; seen[e] = id; gd[e] = 0;
    while (h < t) {
      const i = q[h++]; if (gd[i] >= 3 * R) continue;
      for (const o of [-W - 1, -W, -W + 1, -1, 1, W - 1, W, W + 1]) { const j = i + o; if (j >= 0 && j < N && ink[j] && seen[j] !== id) { seen[j] = id; gd[j] = gd[i] + 1; q[t++] = j; } }
    }
    let best = -1, bs = 1e9;
    for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) {
      const xx = x + u, yy = y + v; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      const j = yy * W + xx; if (!ink[j] || seen[j] === id) continue;
      const d = Math.hypot(u, v); if (d > R) continue;
      const c = (u * dx + v * dy) / d; if (c < 0.3) continue;
      const sc = d * (2 - c); if (sc < bs) { bs = sc; best = j; }
    }
    if (best < 0) continue;
    // a two-pixel line to it
    const tx = best % W, ty = (best / W) | 0, n = Math.ceil(Math.hypot(tx - x, ty - y) * 2);
    for (let s = 0; s <= n; s++) {
      const px = Math.round(x + (tx - x) * s / n), py = Math.round(y + (ty - y) * s / n);
      out[py * W + px] = 1; if (px + 1 < W) out[py * W + px + 1] = 1; if (py + 1 < H) out[(py + 1) * W + px] = 1;
    }
    kBridge.n++;
  }
  return out;
}
// strokes thinned to one pixel wide (Zhang-Suen)
function kThin(M, W, H) {
  const S = M.slice(), del = [];
  for (let ch = 1, it = 0; ch && it < 40; it++) { // big dark areas (a table) need not thin all the way
    ch = 0;
    for (let pass = 0; pass < 2; pass++) {
      del.length = 0;
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const i = y * W + x; if (!S[i]) continue;
        const p2 = S[i - W], p3 = S[i - W + 1], p4 = S[i + 1], p5 = S[i + W + 1], p6 = S[i + W], p7 = S[i + W - 1], p8 = S[i - 1], p9 = S[i - W - 1];
        const b = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9; if (b < 2 || b > 6) continue;
        const a = (!p2 & p3) + (!p3 & p4) + (!p4 & p5) + (!p5 & p6) + (!p6 & p7) + (!p7 & p8) + (!p8 & p9) + (!p9 & p2); if (a !== 1) continue;
        if (pass ? p2 * p4 * p8 || p2 * p6 * p8 : p2 * p4 * p6 || p4 * p6 * p8) continue;
        del.push(i);
      }
      for (const i of del) S[i] = 0;
      if (del.length) ch = 1;
    }
  }
  return S;
}
// The drawing's shape with gaps up to 2g px bridged: flood the outside in from the picture's edge through everything
// farther than g from a stroke, take the biggest region left that is clear of the edge (plus any at least a tenth its
// size), shrink it back by g so it ends at the outline. Returns { m: mask, n: its size } or null.
function kFill(ink, dI, W, H, g) {
  const N = W * H, outs = new Uint8Array(N), st = new Int32Array(N); let sp = 0;
  const seed = (i) => { if (!outs[i] && dI[i] > g) { outs[i] = 1; st[sp++] = i; } };
  for (let x = 0; x < W; x++) { seed(x); seed((H - 1) * W + x); }
  for (let y = 0; y < H; y++) { seed(y * W); seed(y * W + W - 1); }
  while (sp) { const i = st[--sp], x = i % W; if (x > 0) seed(i - 1); if (x < W - 1) seed(i + 1); if (i >= W) seed(i - W); if (i < N - W) seed(i + W); }
  const cand = outs.map((v) => 1 - v), C = kLabel(cand, W, H), keep = new Uint8Array(C.n + 1);
  let big = 0; for (let r = 1; r <= C.n; r++) if (!C.edge[r] && C.area[r] > C.area[big]) big = r;
  if (C.area[big] >= N * 0.002) { for (let r = 1; r <= C.n; r++) if (!C.edge[r] && C.area[r] >= C.area[big] * 0.1) keep[r] = 1; }
  else { // the drawing runs off the picture: take the biggest regions there are, wherever they are
    big = 0; for (let r = 1; r <= C.n; r++) if (C.area[r] > C.area[big]) big = r;
    if (!big || C.area[big] < N * 0.002) return null;
    for (let r = 1; r <= C.n; r++) if (C.area[r] >= C.area[big] * 0.1) keep[r] = 1;
  }
  const dO = kDist(cand, W, H), m = new Uint8Array(N); let n = 0;
  for (let i = 0; i < N; i++) if (keep[C.lab[i]] && (dO[i] > g + 0.5 || ink[i])) { m[i] = 1; n++; }
  return { m, n };
}
// The paper's colour and light at every pixel: the bright end of each 12 px cell, dark things a few cells wide closed
// over, cells that do not look like the paper (table, coloured-in areas, deep shadow) filled in from the cells around
// them, smoothed and spread back out to the pixels.
function kPaper(p, W, H) {
  const cs = 12, gw = Math.ceil(W / cs), gh = Math.ceil(H / cs), n = gw * gh, tmp = new Uint8Array(cs * cs);
  let G = new Float32Array(n * 3);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) for (let c = 0; c < 3; c++) {
    let m = 0;
    for (let y = gy * cs; y < Math.min(H, gy * cs + cs); y++) for (let x = gx * cs; x < Math.min(W, gx * cs + cs); x++) tmp[m++] = p[(y * W + x) * 4 + c];
    G[(gy * gw + gx) * 3 + c] = tmp.subarray(0, m).sort()[Math.floor(m * 0.8)];
  }
  // closing: max then min over 5 x 5 cells, per channel (dense hatching is not paper)
  const pass = (A, r, hi, dx, dy) => {
    const B = new Float32Array(n * 3);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) for (let c = 0; c < 3; c++) {
      let v = A[(y * gw + x) * 3 + c];
      for (let d = -r; d <= r; d++) {
        const xx = x + d * dx, yy = y + d * dy; if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) continue;
        const w = A[(yy * gw + xx) * 3 + c]; v = hi ? Math.max(v, w) : Math.min(v, w);
      }
      B[(y * gw + x) * 3 + c] = v;
    }
    return B;
  };
  G = pass(pass(pass(pass(G, 2, 1, 1, 0), 2, 1, 0, 1), 2, 0, 1, 0), 2, 0, 0, 1);
  // the paper's own colour: the median of the brighter half of the cells
  const lum = (i) => G[i * 3] * 0.3 + G[i * 3 + 1] * 0.59 + G[i * 3 + 2] * 0.11;
  const ls = Array.from({ length: n }, (_, i) => lum(i)).sort((a, b) => a - b), lm = ls[n >> 1], br = [];
  for (let i = 0; i < n; i++) if (lum(i) >= lm) br.push(i);
  const med = (c) => { const v = br.map((i) => G[i * 3 + c]).sort((a, b) => a - b); return v[v.length >> 1]; };
  const pr = med(0), pg = med(1), pb = med(2), pl = Math.max(pr * 0.3 + pg * 0.59 + pb * 0.11, 1);
  const ok = new Uint8Array(n); let left = 0;
  for (let i = 0; i < n; i++) {
    const l = Math.max(lum(i), 1);
    ok[i] = l > pl * 0.5 && Math.abs(G[i * 3] / l - pr / pl) + Math.abs(G[i * 3 + 1] / l - pg / pl) + Math.abs(G[i * 3 + 2] / l - pb / pl) < 0.16 ? 1 : 0;
    if (!ok[i]) left++;
  }
  if (left === n) { ok.fill(1); left = 0; } // nothing looks like paper: take the picture as it is
  while (left) {
    const nw = [];
    for (let i = 0; i < n; i++) if (!ok[i]) {
      const x = i % gw, y = (i / gw) | 0; let r = 0, g = 0, b = 0, m = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) continue;
        const j = yy * gw + xx; if (ok[j]) { r += G[j * 3]; g += G[j * 3 + 1]; b += G[j * 3 + 2]; m++; }
      }
      if (m) { G[i * 3] = r / m; G[i * 3 + 1] = g / m; G[i * 3 + 2] = b / m; nw.push(i); }
    }
    if (!nw.length) break;
    for (const i of nw) ok[i] = 1; left -= nw.length;
  }
  // smooth (two 3 x 3 box passes), then bilinear between cell centres
  for (let k = 0; k < 2; k++) {
    const B = new Float32Array(n * 3);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) for (let c = 0; c < 3; c++) {
      let s = 0, m = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) continue; s += G[(yy * gw + xx) * 3 + c]; m++; }
      B[(y * gw + x) * 3 + c] = s / m;
    }
    G = B;
  }
  const bg = new Float32Array(W * H * 3);
  for (let y = 0; y < H; y++) {
    const fy = Math.min(Math.max((y + 0.5) / cs - 0.5, 0), gh - 1), y0 = fy | 0, y1 = Math.min(y0 + 1, gh - 1), ty = fy - y0;
    for (let x = 0; x < W; x++) {
      const fx = Math.min(Math.max((x + 0.5) / cs - 0.5, 0), gw - 1), x0 = fx | 0, x1 = Math.min(x0 + 1, gw - 1), tx = fx - x0;
      for (let c = 0; c < 3; c++) {
        const a = G[(y0 * gw + x0) * 3 + c], b = G[(y0 * gw + x1) * 3 + c], d = G[(y1 * gw + x0) * 3 + c], e = G[(y1 * gw + x1) * 3 + c];
        bg[(y * W + x) * 3 + c] = (a + (b - a) * tx) * (1 - ty) + (d + (e - d) * tx) * ty;
      }
    }
  }
  return bg;
}
// connected regions of a mask (8 neighbours): a label per pixel (0 = none), and per region its size and whether it
// touches the picture's edge
function kLabel(M, W, H) {
  const N = W * H, lab = new Int32Array(N), st = new Int32Array(N), area = [0], edge = [0];
  let n = 0;
  for (let i0 = 0; i0 < N; i0++) {
    if (!M[i0] || lab[i0]) continue;
    n++; let sp = 0, a = 0, e = 0; st[sp++] = i0; lab[i0] = n;
    while (sp) {
      const i = st[--sp], x = i % W, y = (i / W) | 0; a++;
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) e = 1;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy; if (yy < 0 || yy >= H) continue;
        for (let dx = -1; dx <= 1; dx++) { const xx = x + dx; if (xx < 0 || xx >= W) continue; const j = yy * W + xx; if (M[j] && !lab[j]) { lab[j] = n; st[sp++] = j; } }
      }
    }
    area.push(a); edge.push(e);
  }
  return { lab, area, edge, n };
}
// a cut-out as a data URL (WebP where the browser can write it, else PNG)
function kEncode(c) { let u = c.toDataURL('image/webp', 0.9); if (!u.startsWith('data:image/webp')) u = c.toDataURL('image/png'); return u; }

// distance (px) from each pixel inside the mask to the nearest pixel outside it (two-pass chamfer); with `edge`, the
// space beyond the picture counts as outside
function kDist(M, W, H, edge = true) {
  const D = new Float32Array(W * H), A = 1, B = Math.SQRT2, E = edge ? A : 1e6;
  for (let i = 0; i < W * H; i++) D[i] = M[i] ? 1e6 : 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; if (!D[i]) continue; let d = D[i];
    d = Math.min(d, x > 0 ? D[i - 1] + A : E);
    if (y > 0) { d = Math.min(d, D[i - W] + A); if (x > 0) d = Math.min(d, D[i - W - 1] + B); if (x < W - 1) d = Math.min(d, D[i - W + 1] + B); } else d = Math.min(d, E);
    D[i] = d;
  }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
    const i = y * W + x; if (!D[i]) continue; let d = D[i];
    d = Math.min(d, x < W - 1 ? D[i + 1] + A : E);
    if (y < H - 1) { d = Math.min(d, D[i + W] + A); if (x < W - 1) d = Math.min(d, D[i + W + 1] + B); if (x > 0) d = Math.min(d, D[i + W - 1] + B); } else d = Math.min(d, E);
    D[i] = d;
  }
  return D;
}
// largest value within r px (square window, two separable passes)
function kMaxF(D, W, H, r) {
  const A = new Float32Array(W * H), B = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = 0; for (let d = Math.max(0, x - r); d <= Math.min(W - 1, x + r); d++) v = Math.max(v, D[y * W + d]); A[y * W + x] = v; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = 0; for (let d = Math.max(0, y - r); d <= Math.min(H - 1, y + r); d++) v = Math.max(v, A[d * W + x]); B[y * W + x] = v; }
  return B;
}

// The rig: a KRIG x KRIG grid over the cut-out where whoever adds the animal can paint what moves (1) and what stays
// still (2); 0 leaves it to the drawing. Stored with the animal as base64, two bits a cell (768 characters).
const KRIG = 48, KRIG_RE = /^[A-Za-z0-9+/]{768}$/;
function kRigEnc(g) {
  let s = '';
  for (let i = 0; i < KRIG * KRIG; i += 4) s += String.fromCharCode(g[i] | g[i + 1] << 2 | g[i + 2] << 4 | g[i + 3] << 6);
  return btoa(s);
}
function kRigDec(t) {
  if (!t || !KRIG_RE.test(t)) return null;
  const s = atob(t), g = new Uint8Array(KRIG * KRIG);
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); for (let k = 0; k < 4; k++) g[i * 4 + k] = (c >> (k * 2)) & 3; }
  return g;
}
// Motion map over a W x H picture with alpha mask M, the drawing at (P, P) sized w x h: how freely each spot moves,
// 0 on the body, rising with the distance from it to 1 (reached 0.3 of the picture's size away). The body is where
// the drawing is thick (some spot within r is at least `thick` in from the outline), changed where the rig says so.
// Defined around the outline too, so the grid that carries the drawing bends smoothly.
function kMotion(M, W, H, rig, P, w, h) {
  const L = Math.max(W, H), D = kDist(M, W, H), Tk = kMaxF(D, W, H, Math.round(0.08 * L));
  let dm = 0; for (let i = 0; i < W * H; i++) if (D[i] > dm) dm = D[i];
  const thick = Math.min(0.06 * L, dm * 0.6), body = new Uint8Array(W * H); let nb = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; let b = M[i] && Tk[i] >= thick ? 1 : 0;
    if (rig) {
      const gx = Math.floor((x + 0.5 - P) / w * KRIG), gy = Math.floor((y + 0.5 - P) / h * KRIG);
      if (gx >= 0 && gy >= 0 && gx < KRIG && gy < KRIG) { const r = rig[gy * KRIG + gx]; if (r === 1) b = 0; else if (r === 2) b = 1; }
    }
    body[i] = b; nb += b;
  }
  if (!nb) for (let i = 0; i < W * H; i++) body[i] = D[i] >= dm * 0.6 ? 1 : 0; // everything moves: hold it by its thickest part
  const db = kDist(body.map((v) => 1 - v), W, H, false), Lr = 0.3 * L, out = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) out[i] = Math.min(db[i] / Lr, 1);
  return out;
}
// the drawing as kBake lays it out: fitted into 232 px, 12 px of margin all round
function kLayout(im) {
  const k = 232 / Math.max(im.width, im.height), w = Math.max(8, Math.round(im.width * k)), h = Math.max(8, Math.round(im.height * k)), P = 12;
  return { w, h, P, W: w + 2 * P, H: h + 2 * P };
}

// Cut-out -> what the GPU needs: colour with its mip chain (256 px square, stretched; the true width/height ratio is
// `asp`), the motion map (256 px, see kMotion), a 32 px alpha grid for clicks, and `mg`, the empty margin below the
// animal as a share of its height. A drawing stored before cut-outs worked (a whole photo, nearly no transparency) is
// cut out here first. `rig` is the painted rig (base64) or empty.
async function kBake(src, rig) {
  let im = await kImg(src);
  {
    const c = kCanvas(im.width, im.height), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0);
    const d = x.getImageData(0, 0, im.width, im.height).data; let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 200) n++;
    if (n > d.length / 4 * 0.9) { const o = kCanvas(10, 10); if (kCutout(c, 50, o)) im = o; }
  }
  const { w, h, P, W, H } = kLayout(im), S = 256;
  const c = kCanvas(W, H), x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(im, P, P, w, h);
  const org = x.getImageData(0, 0, W, H), M = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) M[i] = org.data[i * 4 + 3] > 127 ? 1 : 0;
  // colour bleeds past the outline (blurred copies underneath), so filtering never pulls in paper white or black
  x.clearRect(0, 0, W, H);
  x.filter = 'blur(4px)'; for (let i = 0; i < 4; i++) x.drawImage(im, P, P, w, h);
  x.filter = 'none'; x.drawImage(im, P, P, w, h);
  // strokes one pixel bolder, so a pencil line still reads when the animal is small on screen
  x.globalCompositeOperation = 'darken';
  for (const [u, v] of [[1, 0], [0, 1], [1, 1]]) x.drawImage(im, P + u, P + v, w, h);
  x.globalCompositeOperation = 'source-over';
  const col = x.getImageData(0, 0, W, H);
  for (let i = 0; i < W * H; i++) col.data[i * 4 + 3] = org.data[i * 4 + 3];
  x.putImageData(col, 0, 0);
  const mo = kMotion(M, W, H, kRigDec(rig), P, w, h);
  const mc = kCanvas(W, H), mx = mc.getContext('2d'), md = mx.createImageData(W, H);
  for (let i = 0; i < W * H; i++) { const v = mo[i] * 255; md.data[i * 4] = md.data[i * 4 + 1] = md.data[i * 4 + 2] = v; md.data[i * 4 + 3] = 255; }
  mx.putImageData(md, 0, 0);
  const sq = kCanvas(S, S), sx = sq.getContext('2d', { willReadFrequently: true });
  sx.imageSmoothingQuality = 'high';
  sx.filter = 'blur(3px)'; sx.drawImage(mc, 0, 0, S, S); sx.filter = 'none';
  const mp = sx.getImageData(0, 0, S, S).data, mot = new Uint8Array(S * S);
  for (let i = 0; i < S * S; i++) mot[i] = mp[i * 4];
  sx.clearRect(0, 0, S, S); sx.drawImage(c, 0, 0, S, S);
  const lv = [sx.getImageData(0, 0, S, S)];
  for (let s = S, prev = sq; s > 1;) {
    s >>= 1; const m = kCanvas(s, s), mm = m.getContext('2d', { willReadFrequently: true });
    mm.imageSmoothingQuality = 'high'; mm.drawImage(prev, 0, 0, s, s); lv.push(mm.getImageData(0, 0, s, s)); prev = m;
  }
  const pick = new Uint8Array(32 * 32), p32 = lv[3].data;
  for (let i = 0; i < 1024; i++) pick[i] = p32[i * 4 + 3];
  return { lv, mot, pick, asp: W / H, mg: P / H };
}
