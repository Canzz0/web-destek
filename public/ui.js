// Shared by every module page (pano, panel, oturumlar, personel): language, theme, accent colour,
// the page height for panel.js, and small helpers. panel.js passes token, lang=tr|en,
// theme=light|dark|auto and accent=#rrggbb in the URL hash, which is never sent to the server.
// Texts are written in Turkish; t() gives the English.
(function () {
  const params = new URLSearchParams(location.hash.slice(1));
  const english = params.get('lang') === 'en';
  const EN = {
    // Board
    'İş Takip Panosu': 'Work Board', 'İş takip': 'Work board', 'Pano': 'Board', 'Oturumlar': 'Sessions', 'Personel': 'Staff',
    'Sadece bana atananlar': 'Only mine', 'Kodla bağlan': 'Connect with code', 'Yeni kart': 'New card', 'Hepsi': 'All',
    'Başlangıç': 'Start', 'Bitiş': 'End', 'Müşteri': 'Customer', 'Kart': 'Card', 'Süre': 'Duration', 'Bitiren': 'Ended by',
    'Personel, firmanızın sistemi onlar için ilk kez token aldığında buraya eklenir. Pasif personel atama listesinde görünmez.':
      'Staff are added here the first time your system gets a token for them. Inactive staff are not offered for assignment.',
    'Ad': 'Name', 'Kimlik': 'ID', 'Son görülme': 'Last seen', 'Aktif': 'Active', 'Müşteriye bağlan': 'Connect to customer',
    'Başlık': 'Title', 'Açıklama': 'Description', 'Müşteri bilgisi (ad, müşteri no, telefon…)': 'Customer (name, number, phone…)',
    'Durum': 'Status', 'Atanan': 'Assignee', 'Kapat': 'Close', 'Kaydet': 'Save', 'Hata bilgisi': 'Error details',
    'Yorumlar': 'Comments', 'Yorum yazın': 'Write a comment', 'Ekle': 'Add', 'Atanmadı': 'Unassigned', 'Sistem': 'System',
    'Yeni': 'New', 'Yapılıyor': 'In progress', 'Bekliyor': 'Waiting', 'Çözüldü': 'Done',
    'Görev': 'Task', 'Hata': 'Error', 'Müşteri talebi': 'Customer request', 'Elle': 'Manual',
    'Yarım kaldı': 'Interrupted', 'Detay': 'Details', 'Bu kartta henüz oturum yok.': 'No sessions on this card yet.',
    '{n} kez': '{n} times', '{n} sn': '{n} s', '{n} dk': '{n} min', 'açılış': 'opened',
    '{n} kez görüldü. İlk: {first}, son: {last}': 'Seen {n} times. First: {first}, last: {last}',
    'İstek başarısız': 'Request failed',
    'Bu pano doğrudan açılmaz, personel sayfasının içinden açılır': 'This board only opens inside your staff page',
    'Bu ekran doğrudan açılmaz, personel sayfasının içinden açılır': 'This view only opens inside your staff page',
    'Kart yok': 'No cards', 'Henüz yorum yok.': 'No comments yet.', 'Henüz oturum yok': 'No sessions yet', 'Henüz personel yok': 'No staff yet',
    'Filtreye uyan oturum yok. Tarihi veya personeli değiştirin.': 'No sessions match. Change the dates or staff member.',
    'Müşteriyle yapılan canlı destek oturumları burada listelenir.': 'Live support sessions with customers are listed here.',
    'Kartı açmak için tıklayın veya Enter’a basın': 'Click or press Enter to open the card',
    // Live support panel
    'Destek Masası': 'Support Desk', 'Destek masası': 'Support desk', '← Panoya dön': '← Back to board',
    'Müşterinin 6 haneli kodu': "Customer's 6-digit code", 'Kod 6 haneli olmalı': 'The code must have 6 digits',
    'Müşteriye bağlanın': 'Connect to a customer', 'Bağlanıyor…': 'Connecting…', 'Bağlan': 'Connect', 'Bağlı oturum': 'Connected session',
    'Müşteri sitede Destek al’a basar.': 'The customer clicks Get support on your site.',
    'Kodu söyler, siz buraya yazarsınız.': 'They tell you the code and you type it here.',
    'İzin verince ekranı görür ve formu doldurursunuz.': 'Once they allow it, you see their screen and can fill in forms.',
    'Şifre alanları müşteri ekranında maskeli gelir.': 'Password fields are masked.',
    '/sayfa-adresi': '/page-address', 'Git': 'Go', 'Bağlantıyı bitir': 'End connection', 'Bağlı değil': 'Not connected',
    'Canlı ekran burada': 'Live screen appears here',
    'Müşteri izin verdikten sonra sitedeki sayfası bu alana gelir. Tıklama, yazma ve kaydırma müşterinin tarayıcısında uygulanır.':
      "After the customer allows it, their page shows up here. Your clicks, typing and scrolling happen in the customer's browser.",
    'Bağlı — müşterinin ekranı': "Connected — customer's screen", 'Bağlantı koptu, yeniden bağlanılıyor…': 'Connection lost, reconnecting…',
    'Bağlantı sona erdi': 'Connection ended', 'Bağlanılamadı': 'Could not connect', 'Müşterinin izni bekleniyor…': "Waiting for the customer's permission…",
    'Bu panel doğrudan açılmaz, personel sayfasının içinden açılır': 'This panel only opens inside your staff page',
    'Bu oturum #{id} numaralı karta kaydedilecek.': 'This session will be saved on card #{id}.',
    // Server messages
    'Oturum süresi doldu, paneli yenileyin': 'Your session expired, reload the page',
    'Kod geçersiz veya kullanılmış': 'The code is invalid or already used',
    'Kart bulunamadı': 'Card not found', 'Personel bulunamadı': 'Staff member not found', 'Başlık gerekli': 'Title is required',
    'Yorum boş olamaz': 'Comment cannot be empty', 'Detay bulunamadı': 'Details not found', 'Sunucu hatası': 'Server error',
  };

  const t = window.t = (text, values = {}) => ((english && EN[text]) || text).replace(/\{(\w+)\}/g, (_, key) => values[key]);
  const locale = window.locale = english ? 'en-GB' : 'tr-TR';
  window.params = params;
  window.token = params.get('token');
  window.$ = id => document.getElementById(id);

  window.api = async (method, url, body) => {
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: body && JSON.stringify(body),
    });
    const result = await res.json();
    if (!res.ok) throw new Error(t(result.error || 'İstek başarısız'));
    return result;
  };

  window.el = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children.filter(c => c !== null && c !== undefined));
    return node;
  };

  window.formatTime = time => time ? new Date(time).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' }) : '';

  // Session list, used by the sessions module and inside a board card.
  const ENDED_BY = { staff: t('Personel'), customer: t('Müşteri'), yarim: t('Yarım kaldı') };
  const duration = sec => t(sec < 60 ? '{n} sn' : '{n} dk', { n: sec < 60 ? sec : Math.round(sec / 60) });
  // A table cell that keeps its column name, shown when the table turns into stacked rows.
  const cell = window.cell = (label, ...content) => {
    const td = el('td', {}, ...content);
    td.dataset.label = label;
    return td;
  };

  window.sessionTable = (sessions, staffName) => {
    const row = s => {
      const cells = [
        cell(t('Başlangıç'), formatTime(s.startedAt)),
        cell(t('Personel'), staffName(s.staffId)),
        cell(t('Müşteri'), s.customerInfo || '—'),
        cell(t('Kart'), s.cardId ? el('span', { className: 'mono' }, `#${s.cardId}`) : '—'),
        cell(t('Süre'), duration(s.durationSec)),
        cell(t('Bitiren'), ENDED_BY[s.endedBy] || s.endedBy),
      ];
      const detail = el('button', { className: 'secondary', type: 'button', textContent: t('Detay'), onclick: () => openDetail(s.id, detail) });
      return el('tr', {}, ...cells, el('td', {}, detail));
    };
    const head = el('thead', {}, el('tr', {}, ...['Başlangıç', 'Personel', 'Müşteri', 'Kart', 'Süre', 'Bitiren', ''].map(h => el('th', {}, t(h)))));
    return el('div', { className: 'table-wrap' }, el('table', {}, head, el('tbody', {}, ...sessions.map(row))));
  };

  // The link expires after a few minutes, so it is asked for only when needed.
  async function openDetail(id, button) {
    try {
      const { url } = await api('GET', `/api/sessions/${id}/detail`);
      window.open(url, '_blank');
    } catch (err) {
      button.textContent = err.message;
      button.disabled = true;
    }
  }

  const root = document.documentElement;
  root.lang = english ? 'en' : 'tr';
  const theme = params.get('theme');
  if (theme === 'light' || (['auto', 'system'].includes(theme) && matchMedia('(prefers-color-scheme: light)').matches)) root.dataset.theme = 'light';
  const accent = params.get('accent');
  if (/^#[0-9a-f]{6}$/i.test(accent)) {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(accent.slice(i, i + 2), 16));
    root.style.setProperty('--primary', accent);
    root.style.setProperty('--primary-text', accent);
    root.style.setProperty('--focus', accent);
    root.style.setProperty('--on-primary', r * 0.299 + g * 0.587 + b * 0.114 > 150 ? '#171717' : '#ffffff');
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (english) {
      document.title = t(document.title);
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let node; (node = walker.nextNode());) {
        const text = node.nodeValue.trim();
        if (EN[text]) node.nodeValue = node.nodeValue.replace(text, EN[text]);
      }
      for (const el of document.querySelectorAll('[placeholder]')) el.placeholder = t(el.placeholder);
    }
    // panel.js resizes the iframe to the page unless the company set data-height.
    new ResizeObserver(() => parent.postMessage({ webDestekHeight: document.body.offsetHeight }, '*')).observe(document.body);
  });
})();
