// Optional attributes on the script tag: data-lang="tr|en" (default: the page's lang),
// data-theme="light|dark|auto", data-accent="#2563eb".
(function () {
  const script = document.currentScript;
  const SERVER = new URL(script.src).origin;
  const RRWEB_URL = SERVER + '/rrweb.min.js';
  const SOCKET_URL = SERVER.replace(/^http/, 'ws') + '/ws';
  const STORAGE_KEY = 'web-destek';

  const EN = {
    'Destek al': 'Get support',
    'Destek kodunuz:': 'Your support code:',
    'Bu kodu destek ekibine söyleyin.': 'Tell this code to the support team.',
    'İptal': 'Cancel',
    'Destek ekibi bu sayfayı görmek ve sizin yerinize işlem yapmak istiyor.': 'The support team wants to see this page and act on it for you.',
    'İzin ver': 'Allow',
    'Reddet': 'Decline',
    'Destek ekibi bağlı': 'Support team connected',
    'Bağlantıyı kes': 'Disconnect',
    'Bağlantı koptu, yeniden bağlanılıyor…': 'Connection lost, reconnecting…',
  };
  const english = (script.dataset.lang || document.documentElement.lang || 'tr').startsWith('en');
  const t = text => (english && EN[text]) || text;
  const theme = script.dataset.theme;
  const dark = theme === 'dark' || (theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  const accent = /^#[0-9a-f]{6}$/i.test(script.dataset.accent) ? script.dataset.accent : '#2563eb';

  let session = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null');
  let socket = null;
  let stopRecording = null;
  let queue = [];

  // ---------- UI ----------
  const widget = document.createElement('div');
  widget.className = 'rr-block';
  widget.style.cssText =
    'position:fixed;right:20px;bottom:20px;z-index:2147483647;font:14px system-ui,sans-serif;' +
    (dark ? 'background:#181b21;color:#f3efe6;border:1px solid #2c313b;' : 'background:#fff;color:#111;border:1px solid #ddd;') +
    'border-radius:12px;padding:14px;' +
    'box-shadow:0 6px 24px rgba(0,0,0,.15);min-width:220px;text-align:center';
  document.body.appendChild(widget);

  const cursor = document.createElement('div');
  cursor.className = 'rr-block';
  cursor.style.cssText =
    'position:fixed;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;background:#e11d48;' +
    'border:2px solid #fff;box-shadow:0 0 0 2px #e11d48;pointer-events:none;z-index:2147483647;display:none';
  document.body.appendChild(cursor);

  function button(label, onClick, color = accent) {
    const b = document.createElement('button');
    b.textContent = t(label);
    b.style.cssText = `margin:4px;padding:8px 14px;border:0;border-radius:8px;background:${color};color:#fff;cursor:pointer;font:inherit`;
    b.onclick = onClick;
    return b;
  }

  function render(state) {
    widget.innerHTML = '';
    const text = document.createElement('div');
    text.style.marginBottom = '8px';
    widget.appendChild(text);

    if (state === 'idle') {
      widget.appendChild(button('Destek al', start));
      text.remove();
    } else if (state === 'waiting') {
      text.innerHTML = `${t('Destek kodunuz:')}<div style="font-size:28px;font-weight:700;letter-spacing:4px;margin:6px 0">${session.code}</div>${t('Bu kodu destek ekibine söyleyin.')}`;
      widget.appendChild(button('İptal', end, '#6b7280'));
    } else if (state === 'consent') {
      text.textContent = t('Destek ekibi bu sayfayı görmek ve sizin yerinize işlem yapmak istiyor.');
      widget.appendChild(button('İzin ver', allow, '#16a34a'));
      widget.appendChild(button('Reddet', end, '#dc2626'));
    } else if (state === 'connected') {
      text.innerHTML = `<span style="color:#16a34a">●</span> ${t('Destek ekibi bağlı')}`;
      widget.appendChild(button('Bağlantıyı kes', end, '#dc2626'));
    } else if (state === 'reconnecting') {
      text.innerHTML = `<span style="color:#d97706">●</span> ${t('Bağlantı koptu, yeniden bağlanılıyor…')}`;
      widget.appendChild(button('Bağlantıyı kes', end, '#dc2626'));
    }
  }

  // ---------- Server communication ----------
  // Messages wait in the queue while the socket is (re)connecting.
  function send(message) {
    queue.push(message);
    flush();
  }

  function flush() {
    while (queue.length && socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(queue.shift()));
  }

  function saveSession() {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  }

  function connect() {
    const current = socket = new WebSocket(SOCKET_URL);
    current.onopen = () => {
      current.send(JSON.stringify({ type: 'auth', code: session.code, key: session.key }));
      if (session.allowed) render('connected');
      flush();
    };
    current.onmessage = e => handleMessage(JSON.parse(e.data));
    current.onclose = e => {
      if (socket !== current || !session || e.code === 4000) return;
      if (session.allowed) render('reconnecting');
      setTimeout(() => socket === current && session && connect(), 2000);
    };
  }

  // ---------- Session lifecycle ----------
  async function start() {
    const res = await fetch(SERVER + '/api/session', { method: 'POST' });
    if (!res.ok) return console.error('Web Destek:', (await res.json()).error, '- site adresi kurulumda izinli sitelere eklenmeli');
    session = await res.json();
    saveSession();
    connect();
    render('waiting');
  }

  function allow() {
    session.allowed = true;
    saveSession();
    logAction('consent');
    startRecording();
    render('connected');
  }

  function end() {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'end' }));
    reset();
  }

  function reset() {
    const current = socket;
    socket = null;
    current?.close();
    stopRecording?.();
    stopRecording = null;
    session = null;
    queue = [];
    sessionStorage.removeItem(STORAGE_KEY);
    cursor.style.display = 'none';
    render('idle');
  }

  // ---------- Recording (what the admin sees) ----------
  // The library must be loaded only once: a second copy replaces window.rrweb
  // with an empty element map, and the admin's clicks can no longer find their targets.
  let rrwebLoading = null;
  function loadRrweb() {
    if (window.rrweb) return Promise.resolve();
    return rrwebLoading ||= new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = RRWEB_URL;
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    });
  }

  async function startRecording() {
    await loadRrweb();
    if (stopRecording || !session) return;
    stopRecording = rrweb.record({
      emit: event => send({ type: 'rrweb', event }),
      // Password fields are masked by default.
      maskInputOptions: { password: true },
      // Smaller snapshots and fewer events: drop scripts/comments, sample scrolling.
      slimDOMOptions: 'all',
      sampling: { scroll: 150 },
    });
    logAction('page');
  }

  // ---------- Audit log of what the admin does (kept on the server in audit.log) ----------
  function logAction(action, el, value) {
    flushInputLogs();
    send({ type: 'audit', action, url: location.href, title: document.title, target: el && describe(el), value });
  }

  function describe(el) {
    const label = el.labels?.[0]?.innerText || el.getAttribute('aria-label') || el.placeholder;
    const text = ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName) ? '' : el.innerText;
    return {
      tag: el.tagName.toLowerCase(),
      id: el.id || undefined,
      name: el.name || undefined,
      type: el.type || undefined,
      label: label?.trim().slice(0, 100) || undefined,
      text: text?.trim().slice(0, 100) || undefined,
      href: el.href || undefined,
    };
  }

  // Card numbers, ID numbers and fields marked data-destek-gizle are never written to the log.
  function safeValue(el, value) {
    const sensitive = el.closest('[data-destek-gizle]') || /^cc-/.test(el.autocomplete) || /^\d[\d\s-]{9,}$/.test(value);
    return sensitive ? '[gizli]' : String(value).slice(0, 500);
  }

  // Typing is logged once the admin pauses, not on every key.
  const inputLogs = new Map();
  function logInputLater(el) {
    clearTimeout(inputLogs.get(el));
    inputLogs.set(el, setTimeout(() => {
      inputLogs.delete(el);
      logAction('input', el, safeValue(el, el.value));
    }, 800));
  }

  function flushInputLogs() {
    for (const [el, timer] of inputLogs) {
      clearTimeout(timer);
      inputLogs.delete(el);
      send({ type: 'audit', action: 'input', url: location.href, title: document.title, target: describe(el), value: safeValue(el, el.value) });
    }
  }

  // ---------- Commands from the admin ----------
  function nodeById(id) {
    return window.rrweb && rrweb.record.mirror.getNode(id);
  }

  function setValue(el, value) {
    // Use the native setter so frameworks like React notice the change.
    const proto = Object.getPrototypeOf(el);
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    setter ? setter.call(el, value) : (el.value = value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function handleMessage(msg) {
    if (msg.type === 'ended') return reset();
    if (msg.type === 'admin-joined') return session.allowed ? startRecording().then(() => render('connected')) : render('consent');
    if (!session.allowed) return;

    if (msg.type === 'admin-online') {
      if (stopRecording) rrweb.record.takeFullSnapshot();
    } else if (msg.type === 'click') {
      const el = nodeById(msg.id);
      if (el) logAction('click', el);
      el?.focus?.();
      el?.click?.();
    } else if (msg.type === 'input') {
      const el = nodeById(msg.id);
      if (el && 'value' in el && el.type !== 'password') {
        setValue(el, msg.value);
        logInputLater(el);
      }
    } else if (msg.type === 'scroll') {
      window.scrollBy(msg.dx, msg.dy);
    } else if (msg.type === 'cursor') {
      cursor.style.display = 'block';
      cursor.style.left = msg.x + 'px';
      cursor.style.top = msg.y + 'px';
    } else if (msg.type === 'navigate') {
      const url = new URL(msg.url, location.href);
      if (url.origin === location.origin) {
        logAction('navigate', null, url.href);
        location.href = url.href;
      }
    }
  }

  // ---------- Resume after page navigation ----------
  if (session) {
    connect();
    if (session.allowed) {
      startRecording();
      render('connected');
    } else {
      render('waiting');
    }
  } else {
    render('idle');
  }
})();
