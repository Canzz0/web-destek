// Embeds the support panel into the company's own admin page:
// <script src="https://destek.firma.com/panel.js" data-token="..." data-links='{"Faturalar":"/faturalar"}'></script>
// The token comes from the company's backend (POST /api/staff-token).
(function () {
  const script = document.currentScript;
  const hash = new URLSearchParams({ token: script.dataset.token || '', links: script.dataset.links || '{}' });
  const frame = document.createElement('iframe');
  frame.src = `${new URL(script.src).origin}/panel.html#${hash}`;
  frame.title = 'Destek paneli';
  frame.style.cssText = `width:100%;height:${script.dataset.height || '720px'};border:0;display:block`;
  script.after(frame);
})();
