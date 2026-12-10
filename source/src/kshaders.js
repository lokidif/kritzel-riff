// ============================================================================
// Kritzel-Riff: shader for the drawn animals
// ============================================================================
// Every animal is a flat sheet with its drawing on it, like a paper cut-out held up in the water. kritzel.js turns
// the sheet toward the camera and shows its back (the drawing mirrored) when the animal travels the other way. A
// grid over the sheet bends it: the whole animal by how it moves (a tail that beats, a bell that breathes, a crawler
// that rocks), and the thin parts (tentacles, legs, fins) by the motion map, which is 0 on the thick body and rises
// along every thin part to its end. Colour and motion map sit in texture arrays (one layer per animal); position,
// rotation and animation values come from a storage buffer that kritzel.js fills each frame. Lighting uses the
// scene's own sun, caustics, ambient, shadow map and fog, so the drawings belong to the reef.
const W_KRITZEL = S_B + /*wgsl*/`
const AAX = ${AA};
struct KI { p: vec4f, q: vec4f, a: vec4f, b: vec4f };
@group(1) @binding(0) var tKA: texture_2d_array<f32>;
@group(1) @binding(1) var tKM: texture_2d_array<f32>;
@group(1) @binding(2) var<storage, read> KS: array<KI>;
struct KO { @builtin(position) cp: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f,
  @location(3) @interpolate(flat) ly: i32, @location(4) @interpolate(flat) hl: f32, @location(5) lt: f32 };
// p: centre + height in metres; q: rotation (sheet x toward the head, y up, z out of the drawing); a: layer,
// width/height, phase, wiggle; b: facing as the sign and the way it moves as the size (1 swims, 2 floats, 3 crawls,
// 4 slithers like a moray),
// wiggle speed, glow, squash
@vertex fn vs(@location(0) gv: vec3f, @builtin(instance_index) ii: u32) -> KO {
  var o: KO;
  let k = KS[ii];
  let ly = i32(k.a.x + .5); let asp = k.a.y; let ph = k.a.z; let amp = k.a.w;
  let fc = k.b.x; let mt = i32(abs(fc) + .5); let spd = k.b.y; let sq = k.b.w;
  let u = gv.x; let v = gv.y;
  // a drawing that looks left is read mirrored, so every animal looks along its local +x
  let tuv = vec2f(select(1. - u, u, fc > 0.), v);
  let m = textureSampleLevel(tKM, sC, tuv, ly, 0.).r;
  let t = g.cam.w;
  var x = (u - .5) * asp; var y = .5 - v;
  let tl = 1. - u; // 0 at the head, 1 at the tail end
  // thin parts trail a wave that runs out along them (and differs a little from one to the next)
  let tr = sin(t * spd * .7 + ph - m * 5. + x * 2.);
  if (mt == 1) { // swims: the back half beats up and down, the more the nearer the tail; fins flutter
    let wl = clamp(tl * 1.4 - .35, 0., 1.);
    y += sin(t * spd + ph - tl * 3.) * amp * 1.2 * wl * wl;
    y += m * tr * amp * .9;
  } else if (mt == 2) { // floats: the bell breathes (squash), the tentacles sway behind it
    x += m * tr * amp * 4.;
    y += m * cos(t * spd * .7 + ph - m * 5.) * amp * .6;
  } else if (mt == 4) { // slithers (moray): a wave runs down the whole body, growing toward the tail
    let w = .25 + .75 * tl;
    y += sin(t * spd + ph - tl * 9.) * amp * 6. * w;
    y += m * tr * amp * .6;
  } else { // crawls: rocks from foot to foot, the legs shuffle
    let r = sin(t * spd * .5 + ph) * .06; let x0 = x; let y0 = y + .45;
    x = x0 * cos(r) - y0 * sin(r); y = x0 * sin(r) + y0 * cos(r) - .45;
    x += m * sin(t * spd + ph + x0 * 9.) * amp * 2.5;
  }
  x *= 1. - sq; y *= 1. + sq;
  let w = k.p.xyz + qrot(k.q, vec3f(x, y, 0.) * k.p.w);
  o.cp = g.vp * vec4f(w, 1.); o.wp = w; o.n = qrot(k.q, vec3f(0., 0., 1.)); o.uv = tuv; o.ly = ly; o.hl = k.b.z;
  o.lt = shadow1(w);
  return o;
}
@fragment fn fs(i: KO) -> @location(0) vec4f {
  // every texture read and derivative before the outline test (they need uniform control flow)
  let tc = textureSample(tKA, sR, i.uv, i.ly);
  let cov = sat((tc.a - .5) / max(fwidth(tc.a), 1e-3) + .5);
  let d = length(i.wp - g.cam.xyz);
  let ca = caus(i.wp, d);
  if (cov <= 0. || (AAX < 2 && tc.a < .5)) { discard; }
  var n = normalize(i.n);
  let V = normalize(g.cam.xyz - i.wp);
  if (dot(n, V) < 0.) { n = -n; }
  let z = zone(i.wp); let vv = vol(i.wp);
  let E = sunE(i.wp.y, z) * i.lt;
  let alb = tc.rgb;
  let sky = amb(i.wp, vec3f(0., 1., 0.), vv.g, z);
  // a sheet of paper: lit from the front, never dark from behind, so the drawing stays as it was drawn
  var c = alb * (E * (.55 + .45 * sat(dot(n, g.sun.xyz))) * (.4 + .6 * ca) + amb(i.wp, n, vv.g, z) * 1.2);
  // drawings keep some of their paper colour, so they still read in the deep and the shade
  c += alb * sky * .6;
  // and never sink below a fifth of open-water sunlight at their depth, even in kelp shade or under an overhang
  c = max(c, alb * dot(sunE(i.wp.y, z), vec3f(.2126, .7152, .0722)) * .28); // grey light: a red crab stays red
  // glow: a new arrival or the animal the card is open for
  c += i.hl * vec3f(.5, .9, 1.) * .3;
  let o = fin(fog(c, i.wp, z));
  return vec4f(o.rgb, select(1., cov, AAX > 1));
}
`;
