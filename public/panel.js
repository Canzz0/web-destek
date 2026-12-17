// Embeds the work board or the live support panel into the company's own admin page:
// <script src="https://destek.firma.com/panel.js" data-view="pano" data-token="..."></script>
// The token comes from the company's backend: a JWT it signs with the staff secret, or POST /api/staff-token.
// Optional: data-view="pano" (the board; without it only live support), data-lang="tr|en",
// data-theme="light|dark|auto", data-accent="#2563eb", data-links='{"Faturalar":"/faturalar"}',
// data-height (without it the frame follows the page's height).
(function () {
  const script = document.currentScript;
  const { token = '', links = '{}', lang, theme, accent, view, height } = script.dataset;
  const hash = new URLSearchParams({ token, links });
  for (const [key, value] of Object.entries({ lang, theme, accent })) if (value) hash.set(key, value);
  const origin = new URL(script.src).origin;
  const page = view === 'pano' ? 'pano.html' : 'panel.html';
  const frame = document.createElement('iframe');
  frame.src = `${origin}/${page}#${hash}`;
  frame.title = page === 'pano.html' ? 'İş takip panosu' : 'Destek paneli';
  frame.style.cssText = `width:100%;height:${height || '720px'};border:0;display:block`;
  script.after(frame);
  if (!height) {
    window.addEventListener('message', e => {
      if (e.source === frame.contentWindow && e.origin === origin && e.data?.webDestekHeight) {
        frame.style.height = `${e.data.webDestekHeight}px`;
      }
    });
  }
})();
