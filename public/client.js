// Optional attributes on the script tag: data-lang="tr|en" (default: the page's lang),
// data-theme="light|dark|auto", data-accent="#2563eb", data-position="right|left",
// data-z-index (default 2147483647), data-inline (the button appears where the script tag is,
// instead of fixed at the bottom corner; the code/permission window still opens in the corner),
// data-label (button text; data-label="" shows only the icon).
(function () {
  const script = document.currentScript;
  const SERVER = new URL(script.src).origin;
  const RRWEB_URL = SERVER + '/rrweb.min.js';
  const SOCKET_URL = SERVER.replace(/^http/, 'ws') + '/ws';
  const STORAGE_KEY = 'web-destek';

  const EN = {
    'Destek al': 'Get support',
    'Destek kodunuz': 'Your support code',
    'Destek ekibi bağlanmak istiyor': 'The support team wants to connect',
    'Destek ekibi bu sayfayı görmek ve sizin yerinize işlem yapmak istiyor. Şifre alanlarınızı göremez. İstediğiniz an bağlantıyı kesebilirsiniz.':
      'The support team wants to see this page and act on it for you. They cannot see your password fields. You can disconnect at any time.',
    'Bu kodu destek ekibine söyleyin.': 'Tell this code to the support team.',
    'İptal': 'Cancel',
    'Kopyala': 'Copy',
    'Kopyalandı': 'Copied',
    'Kopyalamak için tıklayın': 'Click to copy',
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
  const accent = /^#[0-9a-f]{6}$/i.test(script.dataset.accent) ? script.dataset.accent : '#e5a32d';
  const [r, g, b] = [1, 3, 5].map(i => parseInt(accent.slice(i, i + 2), 16));
  const onAccent = r * 0.299 + g * 0.587 + b * 0.114 > 150 ? '#171717' : '#ffffff';
  const side = script.dataset.position === 'left' ? 'left' : 'right';
  const zIndex = Number(script.dataset.zIndex) || 2147483647;
  const inline = 'inline' in script.dataset;
  const label = script.dataset.label ?? t('Destek al');

  let session = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null');
  let socket = null;
  let stopRecording = null;
  let queue = [];

  // ---------- UI ----------
  // The widget lives in shadow roots, so the site's CSS and ours never touch each other.
  // Inline, the button sits where the script tag is and the window opens in its own corner box,
  // so it stays visible even when the button's part of the page is hidden.
  function shadowBox(css, place) {
    const host = document.createElement('div');
    host.className = 'rr-block';
    host.style.cssText = css;
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>
    :host { all: initial; color: inherit; }
    * { box-sizing: border-box; }
    .w { --surface: #fff; --border: #e2e4e9; --text: #202228; --muted: #626873; --success: #16794b; --warn: #996000;
      --accent: ${accent}; --on-accent: ${onAccent};
      display: flex; flex-direction: column; align-items: ${side === 'left' ? 'flex-start' : 'flex-end'};
      font: 14px/1.45 Inter, system-ui, -apple-system, "Segoe UI", sans-serif; }
    .panel { color: var(--text); }
    .w.dark { --surface: #1d1f23; --border: #303238; --text: #f4f4f5; --muted: #a4a8b2; --success: #65d6a0; --warn: #f2b84b; }
    button { font: inherit; font-weight: 600; min-height: 40px; padding: 0 16px; border-radius: 6px; cursor: pointer;
      border: 1px solid var(--accent); background: var(--accent); color: var(--on-accent); transition: filter .15s; }
    button:hover { filter: brightness(1.06); }
    button:focus-visible { outline: 2px solid var(--text); outline-offset: 2px; }
    button.secondary { background: transparent; color: var(--text); border-color: var(--border); }
    /* The trigger has no accent background: in the corner it sits on a neutral surface so it stays
       visible over any page; inline it is transparent and takes the site's own text colour. */
    .trigger { display: inline-flex; align-items: center; gap: 8px; border-radius: 999px; background: var(--surface);
      color: var(--text); border-color: var(--border); box-shadow: 0 4px 16px rgba(0,0,0,.12); }
    .trigger svg { width: 18px; height: 18px; }
    .inline .trigger { background: transparent; border-color: transparent; color: inherit; box-shadow: none; padding: 0 8px; }
    .inline .trigger:hover { filter: none; text-decoration: underline; }
    .trigger.icon-only { width: 44px; height: 44px; padding: 0; justify-content: center; }
    .trigger.icon-only svg { width: 22px; height: 22px; }
    .panel { width: min(320px, calc(100vw - 40px)); padding: 16px; border: 1px solid var(--border); border-radius: 12px;
      background: var(--surface); box-shadow: 0 12px 32px rgba(0,0,0,.2); display: grid; gap: 12px; }
    .head { display: flex; align-items: center; gap: 8px; font-weight: 600; }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--muted); flex: none; }
    .dot.ok { background: var(--success); }
    .dot.warn { background: var(--warn); }
    p { margin: 0; color: var(--muted); font-size: 13px; }
    .code-wrap { position: relative; }
    .code { display: block; width: 100%; background: transparent; font: 700 30px/1 ui-monospace, "SF Mono", Menlo, Consolas, monospace; letter-spacing: .3em; text-align: center;
      padding: 12px 0 12px .3em; border: 1px dashed var(--border); border-radius: 8px; color: var(--text); }
    .code:hover { border-color: var(--muted); filter: none; }
    .copied { position: absolute; left: 50%; bottom: calc(100% + 6px); transform: translateX(-50%); padding: 4px 8px; border-radius: 6px;
      background: var(--text); color: var(--surface); font-size: 12px; font-weight: 600; white-space: nowrap; pointer-events: none; }
    .actions { display: flex; gap: 8px; justify-content: flex-end; }
    @media (max-width: 480px) { button { min-height: 44px; } .actions button { flex: 1; } }
    @media (prefers-reduced-motion: reduce) { button { transition: none; } }
  </style><div class="w${dark ? ' dark' : ''}${inline ? ' inline' : ''}" aria-live="polite"></div>`;
    place(host);
    return root;
  }
  const corner = `position:fixed;bottom:20px;${side}:20px;z-index:${zIndex}`;
  const panelRoot = shadowBox(corner, host => document.body.appendChild(host));
  const triggerRoot = !inline ? panelRoot : shadowBox('display:inline-block', host =>
    script.parentNode && script.parentNode !== document.head ? script.after(host) : document.body.appendChild(host));
  const panelBox = panelRoot.querySelector('.w');
  const triggerBox = triggerRoot.querySelector('.w');

  const cursor = document.createElement('div');
  cursor.className = 'rr-block';
  cursor.style.cssText =
    'position:fixed;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;background:#e11d48;' +
    `border:2px solid #fff;box-shadow:0 0 0 2px #e11d48;pointer-events:none;z-index:${zIndex};display:none`;
  document.body.appendChild(cursor);

  const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/></svg>';

  function button(label, onClick, secondary) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = t(label);
    if (secondary) b.className = 'secondary';
    b.onclick = onClick;
    return b;
  }

  // Each state: a dot, a title, an optional text/code, and its buttons. The last button gets focus.
  const STATES = {
    waiting: () => ({ title: 'Destek kodunuz', code: session.code, text: 'Bu kodu destek ekibine söyleyin.', buttons: [button('Kopyala', copyCode, true), button('İptal', end, true)] }),
    consent: () => ({
      title: 'Destek ekibi bağlanmak istiyor',
      text: 'Destek ekibi bu sayfayı görmek ve sizin yerinize işlem yapmak istiyor. Şifre alanlarınızı göremez. İstediğiniz an bağlantıyı kesebilirsiniz.',
      buttons: [button('Reddet', end, true), button('İzin ver', allow)],
    }),
    connected: () => ({ dot: 'ok', title: 'Destek ekibi bağlı', buttons: [button('Bağlantıyı kes', end, true)] }),
    reconnecting: () => ({ dot: 'warn', title: 'Bağlantı koptu, yeniden bağlanılıyor…', buttons: [button('Bağlantıyı kes', end, true)] }),
  };

  let current = null;
  function render(state) {
    const hadFocus = panelRoot.activeElement !== null || triggerRoot.activeElement !== null;
    current = state;
    panelBox.replaceChildren();
    triggerBox.replaceChildren();
    if (state === 'idle') {
      const trigger = button(label, start);
      trigger.className = label ? 'trigger' : 'trigger icon-only';
      // Without text the button still has a name for screen readers and a tooltip.
      if (!label) trigger.setAttribute('aria-label', trigger.title = t('Destek al'));
      trigger.insertAdjacentHTML('afterbegin', ICON);
      triggerBox.append(trigger);
      if (hadFocus) trigger.focus();
      return;
    }
    const { dot, title, code, text, buttons } = STATES[state]();
    const panel = document.createElement('div');
    panel.className = 'panel';
    panel.setAttribute('role', state === 'consent' ? 'alertdialog' : 'dialog');
    panel.setAttribute('aria-label', t(title));
    const head = document.createElement('div');
    head.className = 'head';
    head.innerHTML = `<span class="dot ${dot || ''}"></span>`;
    head.append(t(title));
    panel.append(head);
    if (code) {
      const box = button(code, copyCode);
      box.className = 'code';
      box.title = t('Kopyalamak için tıklayın');
      const wrap = document.createElement('div');
      wrap.className = 'code-wrap';
      wrap.append(box);
      panel.append(wrap);
    }
    if (text) panel.append(Object.assign(document.createElement('p'), { textContent: t(text) }));
    const actions = document.createElement('div');
    actions.className = 'actions';
    actions.append(...buttons);
    panel.append(actions);
    panelBox.append(panel);
    // Move focus only when the customer was already using the widget, never steal it from the site.
    if (hadFocus || state === 'consent') buttons.at(-1).focus();
  }

  // Copies the code and shows "Kopyalandı" above it for a moment.
  async function copyCode() {
    try {
      await navigator.clipboard.writeText(session.code);
    } catch {
      return;
    }
    const wrap = panelRoot.querySelector('.code-wrap');
    if (!wrap || wrap.querySelector('.copied')) return;
    const note = Object.assign(document.createElement('span'), { className: 'copied', textContent: t('Kopyalandı') });
    note.setAttribute('role', 'status');
    wrap.append(note);
    setTimeout(() => note.remove(), 1500);
  }

  // Escape cancels a code that is waiting, or declines the permission request.
  panelRoot.addEventListener('keydown', e => {
    if (e.key === 'Escape' && (current === 'waiting' || current === 'consent')) end();
  });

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
