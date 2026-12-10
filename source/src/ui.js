// ============================================================================
// Kritzel-Riff: buttons, panels, card and the link to the store (runs once the reef is built)
// ============================================================================
const kPanels = ['pAdd', 'pQr', 'pList', 'pPlaces'];
function kOpen(id) {
  const open = !$(id).classList.contains('open');
  for (const p of kPanels) $(p).classList.toggle('open', open && p === id);
  for (const [b, p] of [['bAdd', 'pAdd'], ['bQr', 'pQr'], ['bList', 'pList'], ['bPlaces', 'pPlaces']]) $(b).classList.toggle('on', open && p === id);
  if (open && id === 'pQr') kQr();
  if (open && id === 'pList') kList();
  if (open && id === 'pPlaces') kPlacesList();
  if (open) $('card').classList.remove('open');
  if (!$('pAdd').classList.contains('open')) kForm.stop(); // closing the form ends editing
}
$('bAdd').onclick = () => (mob ? kPhoneForm() : kOpen('pAdd')); $('bQr').onclick = () => kOpen('pQr'); $('bList').onclick = () => kOpen('pList'); $('bPlaces').onclick = () => kOpen('pPlaces');
// phones: the form in the turned, fullscreen reef is hard to scroll and type in (the keyboard flips the page), so
// "Neues Tier" opens the phone page (#handy) in this tab instead; "Zum Riff" there or Back comes back
function kPhoneForm() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => 0);
  location.hash = 'handy'; location.reload();
}
addEventListener('hashchange', () => { if (location.hash === '#handy') location.reload(); });
$('bTour').onclick = () => krTour(); $('bNames').onclick = () => krNames(); $('bFeed').onclick = () => kFeed();
// a pinch of fish food in front of you; the first time, say what happens
function kFeed() {
  if (!krFeed()) return;
  const b = $('bFeed'); b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake');
  if (!kFeed.told) { kFeed.told = true; kToast('Futter gestreut! Wer in der Nähe ist, kommt angeschwommen.'); }
}
$('bSnd').onclick = () => { sound(); mute(); };
function krSnd() { $('bSnd').classList.toggle('on', !muted); $('bSnd').querySelector('span').textContent = muted ? 'Ton aus' : 'Ton an'; }
krSnd();
$('bRide').onclick = () => { kOpen('pPlaces'); krRide(); };
document.querySelectorAll('[data-close]').forEach((b) => b.onclick = () => kOpen(b.closest('.pn').id));
$('bLic').onclick = () => $('lic').showModal(); $('licX').onclick = () => $('lic').close();
const kForm = kAddInit(() => kOpen('pAdd'));
// change an animal: the form opens filled in
function kEdit(a) {
  $('card').classList.remove('open'); KR.sel = null;
  if (!$('pAdd').classList.contains('open')) kOpen('pAdd');
  kForm.edit((KR.byId.get(a.id) || a).rec); // the newest version
}

function krKey(code) {
  if (code === 'KeyT') krTour();
  else if (code === 'KeyN') krNames();
  else if (code === 'KeyG') kFeed();
  else if (code === 'KeyB') kOpen('pList');
  else if (code === 'KeyF') krFull();
  else if (code === 'ArrowRight') krStep(1);
  else if (code === 'ArrowLeft') krStep(-1);
}
// F: fullscreen, F again: only the reef (html.rein hides every button, name and panel), F a third time: back
function krFull() {
  const h = document.documentElement;
  if (!document.fullscreenElement) h.requestFullscreen?.().catch(() => 0);
  else if (!h.classList.contains('rein')) h.classList.add('rein');
  else document.exitFullscreen();
}
// leaving fullscreen any way (Esc too) brings the buttons back
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) document.documentElement.classList.remove('rein'); });
function krNames() { KR.names = !KR.names; $('bNames').classList.toggle('on', KR.names); }
function krCamChanged() {
  $('bTour').classList.toggle('on', !!(KR.cam && (KR.cam.m === 'tour' || KR.cam.m === 'fly')));
  $('tour').hidden = !(KR.cam && KR.cam.m === 'tour');
}
// the bar at the top during the tour: who this is, how long until the next one
function krTourShow(c, a) {
  const by = a.rec.von, n = KR.all.length, i = Math.min(c.seen.size, n);
  $('tImg').src = a.rec.img; $('tName').textContent = a.rec.name;
  $('tBy').textContent = `Tier ${i} von ${n}` + (by ? `, gemalt von ${by}` : '');
  const bar = $('tBar'); bar.style.animation = 'none'; void bar.offsetWidth; bar.style.animation = `kTour ${KDWELL}s linear forwards`;
}
$('tNext').onclick = () => krTourNext(); $('tStop').onclick = () => krTour(false);
function krChanged() {
  const n = KR.all.length, w = KR.want.size;
  const st = kOnline() && KST.state !== 'ok' && !w ? (KST.state === 'loading' ? 'Riff wird geladen …' : 'Riff gerade nicht erreichbar') : '';
  $('cnt').textContent = st || (w ? `${w} Bewohner` : 'Noch niemand eingezogen') + (kOnline() ? '' : ' · nur in diesem Browser');
  kAddNote(w);
  if (n < w) $('cnt').textContent += ' · ' + (w - n) + ' tauchen auf …';
  if ($('pList').classList.contains('open')) kList();
  if ($('pPlaces').classList.contains('open')) kPlacesList();
}
const kAge = (born) => { const d = Math.floor((Date.now() - born) / 864e5); return d < 1 ? 'seit heute' : d === 1 ? 'seit gestern' : `seit ${d} Tagen`; };
// "Schwimmt im Wrack", for the list and the card
const kWhere = (a) => `${KDOES[a.move]} ${KPLACES_IN[a.zone]}`;
// its character, for the card
const KTRAIT = { curious: ['Neugierig', 'kommt näher, wenn du da bist.'], shy: ['Scheu', 'haut ab, wenn du ihm zu nahe kommst.'],
  playful: ['Verspielt', 'tanzt vor dir herum und schlägt Purzelbäume.'], calm: ['Gemütlich', 'döst ein, wenn du ihm zu nahe kommst.'] };
// a button that acts on the second tap (confirm() is refused in the claude.ai frame); it keeps its own look until then
function kTwoTap(b, ask, fn) {
  if (b.look === undefined) b.look = b.innerHTML;
  clearTimeout(b.tm); b.innerHTML = b.look; b.classList.remove('warn');
  b.onclick = () => {
    if (!b.classList.contains('warn')) {
      b.classList.add('warn'); b.textContent = ask; clearTimeout(b.tm);
      b.tm = setTimeout(() => { b.classList.remove('warn'); b.innerHTML = b.look; }, 4000); return;
    }
    clearTimeout(b.tm); fn();
  };
}
const kIcon = (id) => `<svg class=ic aria-hidden=true><use href=#i-${id} /></svg>`;
// take an animal out of the reef, for everyone
async function kRemove(a) {
  try { await kStoreRemove(a.id); kToast(`${a.rec.name} ist rausgeflogen`); } catch (e) { console.warn(e); kToast('Entfernen ging nicht'); }
}
function kList() {
  const L = $('list'), all = KR.all.slice().sort((a, b) => b.born - a.born), any = all.some((a) => kMayRemove(a.rec));
  $('listNote').textContent = all.length ? 'Antippen, um hinzuschwimmen.' + (any ? (KST.canEdit || KST.kind === 'local' ? ' Mit dem Stift änderst du ein Tier, mit dem Mülleimer nimmst du es aus dem Riff.' : ' Deine eigenen Tiere kannst du mit dem Stift ändern und mit dem Mülleimer wieder rausnehmen.') : '')
    : 'Noch keine Tiere. Mit „Neues Tier“ oder vom Handy das erste malen.';
  L.replaceChildren(...all.map((a) => {
    const li = document.createElement('div'), b = document.createElement('button'), im = document.createElement('img'), t = document.createElement('span'), sm = document.createElement('small');
    const where = kWhere(a), by = a.rec.von;
    im.src = a.rec.img; im.alt = ''; t.textContent = a.rec.name; sm.textContent = by ? `von ${by}, ${where[0].toLowerCase() + where.slice(1)}` : where; t.append(sm);
    b.className = 'go'; b.append(im, t); b.onclick = () => { kOpen('pList'); krFollow(a.id); };
    li.className = 'li'; li.append(b);
    if (kMayRemove(a.rec)) {
      const ed = document.createElement('button'), rm = document.createElement('button');
      ed.innerHTML = kIcon('edit'); ed.title = 'Bearbeiten'; ed.setAttribute('aria-label', a.rec.name + ' bearbeiten'); ed.onclick = () => kEdit(a);
      rm.innerHTML = kIcon('trash'); rm.title = 'Rauswerfen'; rm.setAttribute('aria-label', a.rec.name + ' rauswerfen'); kTwoTap(rm, 'Sicher?', () => kRemove(a));
      li.append(ed, rm);
    }
    return li;
  }));
  // the owner of a Supabase reef unlocks removing every animal with the code set in the database
  $('adm').hidden = KST.kind !== 'supa' || KST.canEdit;
}
$('admGo').onclick = async () => {
  const c = $('admCode').value.trim(); if (!c) return;
  $('admGo').disabled = true;
  try { if (await kSupaAdmin(c)) { $('admCode').value = ''; kToast('Freigeschaltet: du kannst jetzt jedes Tier bearbeiten und rauswerfen'); } else kToast('Der Code stimmt nicht'); }
  catch (e) { console.warn(e); kToast('Freischalten ging nicht'); }
  $('admGo').disabled = false;
};
$('admCode').onkeydown = (e) => { if (e.key === 'Enter') $('admGo').click(); e.stopPropagation(); };
function kPlacesList() {
  const cnt = KPLACES.map(() => 0); for (const a of KR.all) cnt[a.zone]++;
  $('places').replaceChildren(...KPLACES.map((p, i) => {
    const b = document.createElement('button'), n = document.createElement('b'), s = document.createElement('small');
    n.textContent = i + 1; s.textContent = cnt[i] ? `${cnt[i]} Tier${cnt[i] > 1 ? 'e' : ''}` : 'leer'; b.append(n, p, s);
    b.onclick = () => { kOpen('pPlaces'); krPlace(i); };
    return b;
  }));
}
// QR code: the library is fetched only when the panel opens
function kQr() {
  const url = kShareUrl(), el = $('qr');
  $('qrNote').textContent = KST.kind === 'claude' ? 'Wer scannt, braucht einen claude.ai-Login mit Zugriff auf dieses Riff.'
    : KST.kind === 'supa' ? 'Jeder mit diesem Link kann ein Tier ins Riff malen.'
    : 'Achtung: Ohne Online-Speicher landen Tiere vom Handy nicht hier, sondern nur im Browser des Handys.';
  if (el.dataset.url === url) return;
  const draw = () => { el.replaceChildren(); new QRCode(el, { text: url, width: 360, height: 360, colorDark: '#03131c', colorLight: '#ffffff', correctLevel: QRCode.CorrectLevel.M }); el.dataset.url = url; };
  if (window.QRCode) { draw(); return; }
  el.textContent = 'QR-Code lädt …';
  const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js';
  s.onload = draw; s.onerror = () => { el.textContent = url; }; document.head.appendChild(s);
}
$('bCopy').onclick = () => navigator.clipboard.writeText(kShareUrl()).then(() => kToast('Link kopiert'), () => kToast(kShareUrl()));

// card for a clicked animal
function krClick(x, y) {
  if (rot.matches) { const t = x; x = y; y = innerWidth - t; } // an upright phone shows the page turned on its side
  const a = krPickAt(x, y), c = $('card');
  if (!a) { c.classList.remove('open'); KR.sel = null; return; }
  KR.sel = a.id;
  $('cImg').src = a.rec.img; $('cName').textContent = a.rec.name;
  $('cBy').hidden = !a.rec.von; $('cBy').textContent = 'Gemalt von ' + a.rec.von;
  const part = a.base === 'chain' && a.cn > 1 ? ` Glied ${a.ci + 1} von ${a.cn} einer Staatsqualle${a.ci ? `, angeführt von ${a.lead.rec.name}` : ''}.` : '';
  $('cInfo').textContent = `${kWhere(a)}, ${kAge(a.born)} da.${part}${a.rec.snd ? ' Ruft, wenn man nahekommt.' : ''}`;
  const tr = KTRAIT[a.trait]; $('cTrait').firstChild.textContent = tr[0]; $('cTrait').lastChild.textContent = ' ' + tr[1];
  $('cFollow').onclick = () => { c.classList.remove('open'); krFollow(a.id); };
  $('cPlay').hidden = !a.rec.snd; $('cPlay').onclick = () => { sound(); kVoicePlay(AC, a, true); };
  // only for its creator and whoever runs the reef (artifact editors, the Supabase reef's unlocked owner)
  $('cOwn').hidden = !kMayRemove(a.rec);
  $('cEdit').onclick = () => kEdit(a);
  kTwoTap($('cDel'), 'Für alle raus?', () => { c.classList.remove('open'); kRemove(a); });
  const cw = canvas.clientWidth, ch = canvas.clientHeight;
  c.classList.add('open');
  c.style.left = clamp(x + 18, 8, cw - c.offsetWidth - 8) + 'px'; c.style.top = clamp(y - c.offsetHeight / 2, 8, ch - c.offsetHeight - 8) + 'px';
}
$('cClose').onclick = () => { $('card').classList.remove('open'); KR.sel = null; };

// a friend's animal arrives: say so, and during a tour (or when nobody is steering) swim over to it
let kSteer = performance.now();
addEventListener('keydown', () => kSteer = performance.now()); canvas.addEventListener('pointerdown', () => kSteer = performance.now());
function kArrive(r) {
  const where = r.home >= 0 ? ` (${KPLACES[r.home]})` : '';
  const go = () => { const t0 = performance.now(), wait = () => { if (KR.byId.has(r.id)) krFollow(r.id); else if (performance.now() - t0 < 15e3) setTimeout(wait, 300); }; wait(); };
  if (Date.now() - (KST.mine || 0) < 15e3) { KST.mine = 0; go(); return; }
  if (!menu && (KR.cam && KR.cam.m !== 'follow' || performance.now() - kSteer > 20e3)) { kToast(`${r.name} ist eingezogen${where}!`); go(); }
  else kToast(`${r.name} ist eingezogen${where}!`, 'Ansehen', go);
}
kStoreStart((recs) => krSync(recs), kArrive);
// the QR code's address can arrive after the page started: the phone form is a page of its own
addEventListener('hashchange', () => { if (location.hash === '#handy') location.reload(); });
