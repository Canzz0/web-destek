// Embeds the support panel into the company's own admin page:
// <script src="https://destek.firma.com/panel.js" data-token="..." data-links='{"Faturalar":"/faturalar"}'></script>
// data-view="pano" opens the work board, from which staff can also start live support.
// The token comes from the company's backend (POST /api/staff-token).
(function () {
  const script = document.currentScript;
  const hash = new URLSearchParams({ token: script.dataset.token || '', links: script.dataset.links || '{}' });
  const frame = document.createElement('iframe');
  const page = script.dataset.view === 'pano' ? 'pano.html' : 'panel.html';
  frame.src = `${new URL(script.src).origin}/${page}#${hash}`;
  frame.title = page === 'pano.html' ? 'İş takip panosu' : 'Destek paneli';
  frame.style.cssText = `width:100%;height:${script.dataset.height || '720px'};border:0;display:block`;
  script.after(frame);
})();
