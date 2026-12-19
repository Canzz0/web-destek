// Every module is mounted on its own, into any element of the company's page.
// Nothing here draws a menu: the company's own navigation decides which module is shown where.
//   import { pano } from 'web-destek';
//   const modul = pano(document.getElementById('pano'), { server: 'https://destek.firma.com', token });
//   modul.destroy();
const PAGES = { pano: 'pano.html', destek: 'panel.html', oturumlar: 'oturumlar.html', personel: 'personel.html' };
const TITLES = { pano: 'İş takip panosu', destek: 'Destek paneli', oturumlar: 'Destek oturumları', personel: 'Personel' };

function mount(module, container, { server, token = '', lang, theme, accent, links = {}, support = true, height } = {}) {
  const origin = new URL(server).origin;
  // The token goes in the hash, which the browser never sends to the server.
  const hash = new URLSearchParams({ token, links: JSON.stringify(links) });
  for (const [key, value] of Object.entries({ lang, theme, accent })) if (value) hash.set(key, value);
  if (!support) hash.set('support', 'off');
  const frame = document.createElement('iframe');
  frame.src = `${origin}/${PAGES[module]}#${hash}`;
  frame.title = TITLES[module];
  frame.style.cssText = `width:100%;height:${height || '720px'};border:0;display:block`;
  container.append(frame);
  // Without a fixed height the frame follows the module's own height.
  const onMessage = e => {
    if (e.source === frame.contentWindow && e.origin === origin && e.data?.webDestekHeight) {
      frame.style.height = `${e.data.webDestekHeight}px`;
    }
  };
  if (!height) window.addEventListener('message', onMessage);
  return {
    destroy() {
      window.removeEventListener('message', onMessage);
      frame.remove();
    },
  };
}

export const pano = (container, options) => mount('pano', container, options);
export const destek = (container, options) => mount('destek', container, options);
export const oturumlar = (container, options) => mount('oturumlar', container, options);
export const personel = (container, options) => mount('personel', container, options);

// For the customer site: adds the "Destek al" button. It needs no token and none of the staff modules.
// Without a container the button is fixed at the bottom corner; with one, it appears inside it.
export function destekButonu({ server, container, label, lang, theme, accent, position, zIndex } = {}) {
  const src = `${new URL(server).origin}/client.js`;
  if (document.querySelector(`script[src="${src}"]`)) return;
  const script = document.createElement('script');
  script.src = src;
  for (const [key, value] of Object.entries({ lang, theme, accent, position, zIndex })) if (value) script.dataset[key] = value;
  if (container) script.dataset.inline = '';
  if (label !== undefined) script.dataset.label = label;
  (container || document.body).append(script);
}
