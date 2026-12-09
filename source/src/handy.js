// ============================================================================
// Kritzel-Riff: phone page (address ending in #handy, what the QR code opens)
// ============================================================================
// Only the form: no WebGPU, no world. Everything below this file is skipped.
if (location.hash === '#handy') {
  document.documentElement.classList.add('handy');
  document.body.className = '';
  kq('pAdd').querySelector('h2').textContent = 'Dein Tier fürs Kritzel-Riff';
  // a way back into the reef (the same address without #handy); leaving the hash any way loads the reef again
  const back = document.createElement('a'); back.id = 'back'; back.className = 'link'; back.href = location.pathname + location.search; back.textContent = '← Zum Riff';
  kq('pAdd').prepend(back);
  addEventListener('hashchange', () => location.reload());
  kAddInit(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  kStoreStart((recs) => kAddNote(recs.length), null);
  return;
}
