// Embeds one Web Destek module into the company's own admin page. Every module is independent:
// add only the ones you use, wherever you like, with the company's own menu around them.
//   <script src="https://destek.firma.com/pano.js" data-token="..."></script>       work board
//   <script src="https://destek.firma.com/destek.js" data-token="..."></script>     live support ("Kodla bağlan")
//   <script src="https://destek.firma.com/oturumlar.js" data-token="..."></script>  session history
//   <script src="https://destek.firma.com/personel.js" data-token="..."></script>   staff list
// All four names serve this same file; the module comes from the file name.
// (panel.js still works: data-view="pano" for the board, otherwise live support.)
// The token comes from the company's backend: a JWT it signs with the staff secret, or POST /api/staff-token.
// Optional: data-lang="tr|en", data-theme="light|dark|auto", data-accent="#2563eb",
// data-links='{"Faturalar":"/faturalar"}' (live support quick links), data-support="off" (hides
// "Kodla bağlan" on the board), data-height (without it the frame follows the page's height).
(function () {
  const PAGES = { pano: 'pano.html', destek: 'panel.html', oturumlar: 'oturumlar.html', personel: 'personel.html' };
  const TITLES = { pano: 'İş takip panosu', destek: 'Destek paneli', oturumlar: 'Destek oturumları', personel: 'Personel' };
  const script = document.currentScript;
  const { token = '', links = '{}', lang, theme, accent, support, view, height } = script.dataset;
  const url = new URL(script.src);
  const file = url.pathname.split('/').pop().replace('.js', '');
  const module = PAGES[file] ? file : view === 'pano' ? 'pano' : 'destek';
  const hash = new URLSearchParams({ token, links });
  for (const [key, value] of Object.entries({ lang, theme, accent, support })) if (value) hash.set(key, value);
  const frame = document.createElement('iframe');
  frame.src = `${url.origin}/${PAGES[module]}#${hash}`;
  frame.title = TITLES[module];
  frame.style.cssText = `width:100%;height:${height || '720px'};border:0;display:block`;
  script.after(frame);
  if (!height) {
    window.addEventListener('message', e => {
      if (e.source === frame.contentWindow && e.origin === url.origin && e.data?.webDestekHeight) {
        frame.style.height = `${e.data.webDestekHeight}px`;
      }
    });
  }
})();
