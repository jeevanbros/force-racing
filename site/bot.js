(function () {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/bot-sw.js').catch(() => {});
  const app = document.getElementById('app');
  const LOGO = '/force-racing-logo-white-1x1.png';
  const CMDS = ['/start', '/status', '/settings', '/submissions', '/members', '/recruitment', '/shortlist', '/select', '/sponsors', '/contact', '/whatsapp', '/email', '/help'];
  const WALLPAPERS = [
    { key: 'default', theme: 'dark', label: 'Dark', swatch: ['#0e1621', '#17212b', '#5288c1'], meta: '#0e1621' },
    { key: 'carbon', theme: 'dark', label: 'Carbon', swatch: ['#0b0f17', '#131924', '#38bdf8'], meta: '#0b0f17' },
    { key: 'racing', theme: 'dark', label: 'Racing', swatch: ['#12090d', '#1c1015', '#ff1801'], meta: '#12090d' },
    { key: 'blueprint', theme: 'dark', label: 'Blueprint', swatch: ['#07131f', '#0c1d2e', '#00d4ff'], meta: '#07131f' },
    { key: 'midnight', theme: 'dark', label: 'Midnight', swatch: ['#050508', '#111119', '#8b5cf6'], meta: '#050508' },
    { key: 'emerald', theme: 'dark', label: 'Emerald', swatch: ['#071512', '#0e221d', '#10b981'], meta: '#071512' },
    { key: 'amber', theme: 'dark', label: 'Amber', swatch: ['#14100b', '#211a11', '#f59e0b'], meta: '#14100b' },
    { key: 'light', theme: 'light', label: 'Light', swatch: ['#dfe6ec', '#ffffff', '#3390ec'], meta: '#dfe6ec' },
    { key: 'frost', theme: 'light', label: 'Frost', swatch: ['#eef4f8', '#ffffff', '#0284c7'], meta: '#eef4f8' },
    { key: 'sand', theme: 'light', label: 'Sand', swatch: ['#f3efe6', '#fcfaf5', '#d97706'], meta: '#f3efe6' }
  ];
  let wpIdx = Number(localStorage.getItem('fr_bot_wp') || 0);
  if (!WALLPAPERS[wpIdx]) wpIdx = 0;
  function applyWp() {
    const w = WALLPAPERS[wpIdx];
    document.documentElement.setAttribute('data-theme', w.theme);
    document.documentElement.setAttribute('data-wallpaper', w.key);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', w.meta);
    try { window.ForceRacingNative?.setStatusBarTheme?.(w.theme === 'light', w.meta); } catch {}
  }
  applyWp();
  const ICO = {
    menu: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>',
    home: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/></svg>',
    gear: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
    palette: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/></svg>',
    send: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>',
    qr: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM17 17h4v4h-4zM14 20h3"/></svg>',
    pin: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>'
  };
  let st = {
    access: localStorage.getItem('fr_bot_access') || '',
    refresh: localStorage.getItem('fr_bot_refresh') || '',
    user: null, threads: [], thread: null, messages: [],
    mode: 'login', err: '', okMsg: '', modal: null, sideMobile: false, lastMsgId: '', filter: '', memberFilter: '', toast: '',
    booting: true, offline: false, forgotStep: 'email', forgotEmail: '', showForgot: false
  };
  let toastTimer = 0;
  function showToast(msg) {
    st.toast = msg;
    clearTimeout(toastTimer);
    render();
    toastTimer = setTimeout(() => { st.toast = ''; render(); }, 2600);
  }
  function saveCache() {
    try {
      localStorage.setItem('fr_bot_cache', JSON.stringify({
        user: st.user,
        threads: st.threads,
        thread: st.thread,
        messages: st.messages
      }));
    } catch {}
  }
  function loadCache() {
    try {
      const raw = localStorage.getItem('fr_bot_cache');
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  }
  function clearCache() {
    try { localStorage.removeItem('fr_bot_cache'); } catch {}
  }
  function isOfflineError(err) {
    if (!navigator.onLine) return true;
    if (err instanceof TypeError) return true;
    if (err && typeof err.status === 'number' && err.status !== 401 && err.status !== 403) return true;
    return false;
  }
  function getPins() {
    try { return JSON.parse(localStorage.getItem('fr_bot_pins') || '{}') || {}; }
    catch { return {}; }
  }
  function savePins(pins) {
    localStorage.setItem('fr_bot_pins', JSON.stringify(pins));
  }

  async function api(path, opts = {}) {
    const h = { ...(opts.headers || {}) };
    if (st.access) h.Authorization = 'Bearer ' + st.access;
    if (opts.body && !h['Content-Type']) h['Content-Type'] = 'application/json';
    let r = await fetch(path, { ...opts, headers: h });
    if (r.status === 401 && st.refresh && (path === '/api/bot/auth/me' || !path.includes('/auth/'))) {
      const rr = await fetch('/api/bot/auth/refresh', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: st.refresh })
      });
      if (rr.ok) {
        const d = await rr.json();
        st.access = d.access_token; st.refresh = d.refresh_token;
        localStorage.setItem('fr_bot_access', st.access);
        localStorage.setItem('fr_bot_refresh', st.refresh);
        try { window.ForceRacingNative?.setSession?.(st.access, st.refresh); } catch {}
        h.Authorization = 'Bearer ' + st.access;
        r = await fetch(path, { ...opts, headers: h });
      }
    }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      const err = new Error(data.error || 'Request failed');
      err.status = r.status;
      throw err;
    }
    return data;
  }

  function esc(s) {
    return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function md(s) {
    return esc(s)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code>$1</code>');
  }
  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = atob(base64);
    const out = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) out[i] = rawData.charCodeAt(i);
    return out;
  }

  async function ensurePushSubscribed() {
    try {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        const { publicKey } = await api('/api/bot/push/vapid-key');
        if (!publicKey) return;
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey)
        });
      }
      await api('/api/bot/push/subscribe', {
        method: 'POST',
        body: JSON.stringify(sub.toJSON ? sub.toJSON() : sub)
      });
    } catch {}
  }

  function syncNativeSession() {
    try {
      if (st.access || st.refresh) window.ForceRacingNative?.setSession?.(st.access, st.refresh);
      else window.ForceRacingNative?.clearSession?.();
    } catch {}
  }

  function isApplicationSubmissionMsg(text) {
    if (typeof text !== 'string') return false;
    return /NEW\s+(RECRUITMENT|SPONSOR|DONAT|CONTACT|REGISTRATION|SUBMISSION)|SUBMISSION\s+RECEIVED|FR-(REC|SPN|CNT)-2026-|FR26-SIM-|Force Racing ID:/i.test(text);
  }

  function notifyNew(msgs) {
    if (!msgs.length || st.user?.role !== 'admin') return;
    const last = msgs[msgs.length - 1];
    const isNewBotMsg = typeof last.text === 'string' && last.sender === 'bot' && isApplicationSubmissionMsg(last.text);
    if (st.lastMsgId && last.id !== st.lastMsgId && isNewBotMsg) {
      st.unread = (st.unread || 0) + 1;
      try { navigator.setAppBadge && navigator.setAppBadge(st.unread); } catch {}
      const cleanBody = last.text.replace(/[*`]/g, '').slice(0, 140);
      try { window.ForceRacingNative?.notify?.('Force Racing', cleanBody); } catch {}
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        const opts = { body: cleanBody, icon: LOGO, badge: LOGO, tag: 'fr-bot-alert-' + Date.now(), renotify: true, data: { url: '/bot?launch=1' } };
        (async () => {
          try {
            const reg = await navigator.serviceWorker?.ready;
            if (reg?.showNotification) return await reg.showNotification('Force Racing', opts);
          } catch {}
          try { new Notification('Force Racing', { body: opts.body, icon: LOGO }); } catch {}
        })();
      }
    }
    st.lastMsgId = last.id;
  }

  async function loadChat(quiet) {
    const tData = await api('/api/bot/threads');
    st.threads = tData.threads || [];
    const tid = st.thread?.id || st.threads[0]?.id;
    const mData = await api('/api/bot/messages' + (tid ? '?thread_id=' + encodeURIComponent(tid) : ''));
    st.thread = mData.thread;
    const prevLen = st.messages.length;
    st.messages = mData.messages || [];
    const wasOffline = st.offline;
    st.offline = false;
    saveCache();
    notifyNew(st.messages);
    if (!quiet || prevLen !== st.messages.length || wasOffline) render();
  }

  async function boot() {
    render();
    try {
      const nativeVer = window.ForceRacingNative?.getAppVersion?.();
      if (nativeVer) {
        const prevVer = localStorage.getItem('fr_bot_app_ver');
        if (prevVer && prevVer !== String(nativeVer)) {
          st.access = ''; st.refresh = '';
          localStorage.removeItem('fr_bot_access'); localStorage.removeItem('fr_bot_refresh');
          syncNativeSession();
        }
        localStorage.setItem('fr_bot_app_ver', String(nativeVer));
      }
    } catch {}
    const checkAuth = async () => {
      if (!st.access) return;
      try {
        st.user = (await api('/api/bot/auth/me')).user;
        syncNativeSession();
        await loadChat();
        st.offline = false;
        saveCache();
        if (st.user?.role === 'admin') ensurePushSubscribed();
      } catch (err) {
        const cache = isOfflineError(err) ? loadCache() : null;
        if (cache && cache.user && Array.isArray(cache.messages)) {
          st.user = cache.user;
          st.threads = Array.isArray(cache.threads) ? cache.threads : [];
          st.thread = cache.thread || st.threads[0] || null;
          st.messages = cache.messages;
          st.offline = true;
        } else {
          st.access = ''; st.refresh = '';
          localStorage.removeItem('fr_bot_access'); localStorage.removeItem('fr_bot_refresh');
          syncNativeSession();
        }
      }
    };
    await Promise.all([checkAuth(), new Promise(r => setTimeout(r, 2200))]);
    st.booting = false;
    render();
  }

  setInterval(() => {
    if (!st.user) return;
    loadChat(true).catch((err) => {
      if (isOfflineError(err) && !st.offline) {
        st.offline = true;
        render();
      }
    });
  }, 4000);

  function render() {
    if (st.booting) {
      app.innerHTML = `<div class="auth-wrap"><div class="auth-card boot-card">
        <div class="auth-head">
          <img src="${LOGO}" alt="Force Racing">
          <div>
            <div class="bot-boot-title">FORCE RACING</div>
            <div class="bot-boot-sub">Initializing Force Racing...</div>
          </div>
        </div>
        <div class="bot-boot-track"><div class="bot-boot-bar"></div></div>
      </div></div>`;
      return;
    }

    if (!st.user) {
      const notices = `${st.okMsg ? `<div class="ok-msg">${esc(st.okMsg)}</div>` : ''}${st.err ? `<div class="err">${esc(st.err)}</div>` : ''}`;
      let bodyHtml = '';
      if (st.mode === 'forgot') {
        if (st.forgotStep === 'email') {
          bodyHtml = `<form id="forgot-email-f">
            <div class="field"><input name="email" type="email" placeholder="Enter your registered email ID" value="${esc(st.forgotEmail)}" required></div>
            ${notices}
            <button class="btn pri" type="submit">Send Reset Code</button>
            <button type="button" class="btn-link" id="forgot-back">Sign In</button>
          </form>`;
        } else if (st.forgotStep === 'code') {
          bodyHtml = `<form id="forgot-code-f">
            <div class="forgot-badge">${esc(st.forgotEmail)}</div>
            <div class="field"><input name="code" type="text" inputmode="numeric" maxlength="6" placeholder="Enter 6-digit code" required></div>
            ${notices}
            <button class="btn pri" type="submit">Verify Code</button>
            <button type="button" class="btn-link" id="forgot-back">Sign In</button>
          </form>`;
        } else {
          bodyHtml = `<form id="forgot-reset-f">
            <div class="forgot-badge">${esc(st.forgotEmail)}</div>
            <div class="field pw"><input id="new-pw-in" name="new_password" type="password" placeholder="New Password" required><button type="button" class="pw-eye" id="new-pw-eye" aria-label="Show password">&#128065;</button></div>
            <div class="field"><input name="confirm_password" type="password" placeholder="Re-enter Password" required></div>
            ${notices}
            <button class="btn pri" type="submit">Done</button>
            <button type="button" class="btn-link" id="forgot-back">Sign In</button>
          </form>`;
        }
      } else {
        bodyHtml = `<form id="auth-f">
          ${st.mode === 'signup'
            ? `<div class="field"><input name="username" placeholder="Username (e.g. alex_99)" required></div>
               <div class="field"><input name="email" type="email" placeholder="Email address" required></div>
               <div class="field"><select name="team_role" required>
                 <option value="" disabled selected>Select your subsystem / role</option>
                 <option value="Aerodynamics">Aerodynamics</option>
                 <option value="Chassis & Frame">Chassis &amp; Frame</option>
                 <option value="Powertrain & Drivetrain">Powertrain &amp; Drivetrain</option>
                 <option value="Suspension & Steering">Suspension &amp; Steering</option>
                 <option value="Brakes">Brakes</option>
                 <option value="Electronics & Telemetry">Electronics &amp; Telemetry</option>
                 <option value="Management & Sponsorship">Management &amp; Sponsorship</option>
                 <option value="Media & Design">Media &amp; Design</option>
                 <option value="Driver / Testing">Driver / Testing</option>
               </select></div>`
            : '<div class="field"><input name="username" type="text" placeholder="Username" autocomplete="username" required></div>'}
          <div class="field pw"><input id="pw-in" name="password" type="password" placeholder="Password" required><button type="button" class="pw-eye" id="pw-eye" aria-label="Show password">&#128065;</button></div>
          ${notices}
          <button class="btn pri" type="submit">${st.mode === 'login' ? 'Sign In' : 'Create Account'}</button>
          ${(st.mode === 'login' && st.showForgot) ? '<button type="button" class="btn-link" id="forgot-btn">Forget Password</button>' : ''}
        </form>`;
      }

      app.innerHTML = `<div class="auth-wrap"><div class="auth-card">
        <div class="auth-head">
          <img src="${LOGO}" alt="Force Racing">
          <div><strong style="font-size:1.15rem">Force Racing</strong><div style="font-size:.82rem;color:var(--mu)">KITS Warangal · Private Team Feed</div></div>
        </div>
        <div class="auth-tabs">
          <button type="button" id="m-login" class="${st.mode === 'login' ? 'act' : ''}">Sign In</button>
          <button type="button" id="m-signup" class="${st.mode === 'signup' ? 'act' : ''}">Sign Up</button>
        </div>
        ${bodyHtml}
      </div></div>`;

      document.getElementById('m-login').onclick = () => { st.mode = 'login'; st.forgotStep = 'email'; st.err = ''; st.okMsg = ''; render(); };
      document.getElementById('m-signup').onclick = () => { st.mode = 'signup'; st.forgotStep = 'email'; st.err = ''; st.okMsg = ''; render(); };

      if (st.mode === 'forgot') {
        document.getElementById('forgot-back').onclick = () => { st.mode = 'login'; st.forgotStep = 'email'; st.forgotCode = ''; st.err = ''; st.okMsg = ''; render(); };
        if (st.forgotStep === 'email') {
          document.getElementById('forgot-email-f').onsubmit = async (e) => {
            e.preventDefault();
            const email = String(new FormData(e.target).get('email') || '').trim().toLowerCase();
            try {
              const d = await api('/api/bot/auth/forgot', { method: 'POST', body: JSON.stringify({ email }) });
              st.forgotEmail = email;
              st.forgotStep = 'code';
              st.okMsg = d.message || 'Verification code sent to your email.';
              st.err = '';
              render();
            } catch (err) { st.err = err.message; st.okMsg = ''; render(); }
          };
        } else if (st.forgotStep === 'code') {
          document.getElementById('forgot-code-f').onsubmit = async (e) => {
            e.preventDefault();
            const code = String(new FormData(e.target).get('code') || '').trim();
            try {
              await api('/api/bot/auth/verify-code', { method: 'POST', body: JSON.stringify({ email: st.forgotEmail, code }) });
              st.forgotCode = code;
              st.forgotStep = 'newpass';
              st.okMsg = 'Code verified. Set your new password.';
              st.err = '';
              render();
            } catch (err) { st.err = err.message; st.okMsg = ''; render(); }
          };
        } else {
          document.getElementById('new-pw-eye').onclick = () => {
            const pw = document.getElementById('new-pw-in');
            pw.type = pw.type === 'password' ? 'text' : 'password';
          };
          document.getElementById('forgot-reset-f').onsubmit = async (e) => {
            e.preventDefault();
            const fd = Object.fromEntries(new FormData(e.target));
            const new_password = String(fd.new_password || '');
            const confirm_password = String(fd.confirm_password || '');
            if (new_password.length < 6) { st.err = 'Password must be at least 6 characters.'; render(); return; }
            if (new_password !== confirm_password) { st.err = 'Passwords do not match.'; render(); return; }
            try {
              const d = await api('/api/bot/auth/reset', {
                method: 'POST',
                body: JSON.stringify({ email: st.forgotEmail, code: st.forgotCode, new_password, confirm_password })
              });
              st.mode = 'login';
              st.forgotStep = 'email';
              st.forgotCode = '';
              st.okMsg = d.message || 'Password updated. Please sign in.';
              st.err = '';
              render();
            } catch (err) { st.err = err.message; render(); }
          };
        }
        return;
      }

      document.getElementById('pw-eye').onclick = () => {
        const pw = document.getElementById('pw-in');
        pw.type = pw.type === 'password' ? 'text' : 'password';
      };
      const fb = document.getElementById('forgot-btn');
      if (fb) fb.onclick = () => { st.mode = 'forgot'; st.forgotStep = 'email'; st.err = ''; st.okMsg = ''; render(); };
      document.getElementById('auth-f').onsubmit = async (e) => {
        e.preventDefault();
        if (st.user) { render(); return; }
        const payload = Object.fromEntries(new FormData(e.target));
        if (payload.username) payload.username = String(payload.username).trim().toLowerCase();
        if (payload.email) payload.email = String(payload.email).trim().toLowerCase();
        try {
          const d = await api('/api/bot/auth/' + st.mode, { method: 'POST', body: JSON.stringify(payload) });
          st.access = d.access_token; st.refresh = d.refresh_token; st.user = d.user; st.err = ''; st.okMsg = ''; st.showForgot = false;
          localStorage.setItem('fr_bot_access', st.access); localStorage.setItem('fr_bot_refresh', st.refresh);
          syncNativeSession();
          if (st.user?.role === 'admin') {
            try { window.ForceRacingNative?.requestNotifications?.(); } catch {}
          }
          await loadChat();
          if (st.user?.role === 'admin') ensurePushSubscribed();
        } catch (err) {
          st.err = err.message;
          st.okMsg = '';
          st.showForgot = (st.mode === 'login' && /password is incorrect/i.test(err.message));
          render();
        }
      };
      return;
    }

    const isAdmin = st.user.role === 'admin';
    const shownThreads = st.threads.filter(t => t.title.toLowerCase().includes(st.filter.toLowerCase()));
    app.innerHTML = `<div class="shell">
      <aside class="side ${st.sideMobile ? '' : 'hide-m'}">
        <div class="side-top">
          <button type="button" class="side-brand" id="bot-home-btn" title="Force Racing Feed" style="border:0;background:transparent;padding:0;text-align:left;cursor:pointer">
            <img src="${LOGO}" alt="Force Racing">
            <div style="min-width:0"><strong style="display:block;font-size:.95rem">Force Racing</strong><small style="color:var(--mu)">@${esc(st.user.username)}${isAdmin ? ' <span class="role-badge">ADMIN</span>' : ''}</small></div>
          </button>
          <button type="button" class="btn icon" id="bot-home-icon" title="Force Racing Home" aria-label="Force Racing Home">${ICO.home}</button>
          ${(isAdmin && st.threads.length < 1) ? '<button type="button" class="btn icon" id="new-th" title="New Topic (+)">+</button>' : ''}
        </div>
        <div class="side-search"><input id="th-search" placeholder="Search chats..." value="${esc(st.filter)}"></div>
        <div class="threads">${shownThreads.map(t => `
          <div class="th-wrap">
            <button class="th ${t.id === st.thread?.id ? 'act' : ''}" data-tid="${t.id}">
              <img class="th-av" src="${LOGO}" alt="">
              <div class="th-meta">
                <div class="th-title">${esc(!t.title || /dispatch|feed|bot/i.test(t.title) ? 'Force Racing' : t.title)}</div>
                <div class="th-sub">@ForceRacing</div>
              </div>
            </button>
            ${isAdmin ? `<button class="del-x" data-del-th="${t.id}" title="Delete chat">&times;</button>` : ''}
          </div>`).join('')}
        </div>
        <div class="side-foot">
          <button class="btn" id="menu-modal-btn" style="justify-content:center">${ICO.gear} Settings</button>
        </div>
      </aside>
      <section class="main ${st.sideMobile ? 'hide-m' : ''}">
        <header class="topbar">
          <div class="top-peer">
            <img src="${LOGO}" data-bot-info="1" alt="Force Racing" title="Force Racing">
            <div class="top-peer-meta">
              <div class="top-peer-title"><span class="top-peer-title-tx">Force Racing</span>${isAdmin ? '<span class="role-badge">ADMIN</span>' : ''}</div>
              <small>@ForceRacing · ${st.offline ? 'Offline' : isAdmin ? 'Admin' : 'Live'}${st.unread ? ` · <span style="color:#ff3b3b;font-weight:700">${st.unread} unread</span>` : ''}</small>
            </div>
          </div>
          <div class="top-actions">
            <button type="button" class="btn icon" id="top-theme-btn" title="UI Themes" aria-label="UI Themes">${ICO.palette}</button>
            <button type="button" class="btn icon" id="top-menu-btn" title="Menu" aria-label="Settings">${ICO.gear}</button>
            <button class="btn icon mob-menu-btn" id="back-m" title="Settings" aria-label="Settings">${ICO.menu}</button>
          </div>
        </header>
        ${(() => { const p = st.thread?.id ? getPins()[st.thread.id] : null; return p ? `<div class="pin-bar" id="pin-bar" title="Jump to pinned message"><span class="pin-bar-tx">${ICO.pin} <strong>Pinned:</strong> ${esc(p.text)}</span><button type="button" class="pin-unpin" id="pin-unpin" title="Unpin" aria-label="Unpin">&times;</button></div>` : ''; })()}
        <div class="ptr-bar" id="ptr-bar"><span class="ptr-spin"></span><span id="ptr-tx">Pull to refresh</span></div>
        ${st.offline ? '<div class="offline-bar">Offline mode — check your internet connection</div>' : ''}
        <div class="msgs" id="msgs">${st.messages.length ? st.messages.map(m => `
          <div class="msg-row ${m.sender}" data-msg-id="${m.id}">
            ${m.sender === 'bot' ? `<img class="msg-av" data-bot-info="1" src="${LOGO}" alt="FR" title="Force Racing & QR Scanner">` : ''}
            <div class="msg"><div class="msg-txt">${md(m.text)}</div>${(isAdmin && m.inline_keyboard) ? `<div class="ikb">${m.inline_keyboard.map(row => `<div class="ikb-row">${row.map(b => b.url
              ? `<a href="${esc(b.url)}" target="_blank" rel="noopener" class="${b.url.includes('wa.me') || b.url.includes('whatsapp.com') ? 'wa' : ''}">${esc(b.text)}</a>`
              : `<button type="button" data-cb="${esc(b.callback_data)}" data-mid="${m.id}">${esc(b.text)}</button>`
            ).join('')}</div>`).join('')}</div>` : ''}<div class="msg-meta">${new Date(m.created_at * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} ${m.sender === 'user' ? '✓✓' : ''}<button class="msg-pin${st.thread?.id && String(getPins()[st.thread.id]?.id) === String(m.id) ? ' act' : ''}" data-pin-msg="${m.id}" title="Pin message" aria-label="Pin message">${ICO.pin}</button>${isAdmin ? `<button class="msg-del" data-del-msg="${m.id}" title="Delete message" aria-label="Delete message">&times;</button>` : ''}</div></div>
          </div>`).join('') : `<div class="empty-chat"><img src="${LOGO}" alt="Force Racing"><strong>No updates yet</strong><p>${isAdmin ? 'Pull down to refresh or tap / below to run an admin command.' : 'Pull down to refresh. New applications and team updates appear here.'}</p></div>`}
        </div>
        <form class="comp" id="comp-f">
          ${isAdmin ? '<div class="slash" id="slash" hidden></div><button class="btn icon" type="button" id="slash-btn" title="Commands" aria-label="Commands">/</button>' : ''}
          <input id="msg-in" placeholder="${isAdmin ? 'Write a message or /command...' : 'Write a message...'}" autocomplete="off">
          <button class="btn icon" type="submit" style="background:var(--ac);border-color:var(--ac);color:#fff" title="Send" aria-label="Send">${ICO.send}</button>
        </form>
      </section>
    </div>${renderModal()}${st.toast ? `<div class="toast">${esc(st.toast)}</div>` : ''}`;

    const box = document.getElementById('msgs');
    if (box) {
      box.scrollTop = box.scrollHeight;
      const ptr = document.getElementById('ptr-bar');
      const ptrTx = document.getElementById('ptr-tx');
      let startY = 0, pullDist = 0, pulling = false;
      box.addEventListener('touchstart', (e) => {
        if (box.scrollTop <= 0 && e.touches.length === 1) {
          startY = e.touches[0].clientY;
          pullDist = 0;
          pulling = true;
        }
      }, { passive: true });
      box.addEventListener('touchmove', (e) => {
        if (!pulling || !ptr) return;
        const dy = e.touches[0].clientY - startY;
        if (dy > 8 && box.scrollTop <= 0) {
          pullDist = Math.min(dy * 0.55, 64);
          ptr.style.height = pullDist + 'px';
          ptr.classList.add('on');
          if (ptrTx) ptrTx.textContent = pullDist >= 44 ? 'Release to refresh' : 'Pull to refresh';
        } else if (dy < 0) {
          pulling = false;
          ptr.style.height = '0px';
          ptr.classList.remove('on');
        }
      }, { passive: true });
      box.addEventListener('touchend', async () => {
        if (!pulling || !ptr) return;
        pulling = false;
        if (pullDist >= 44) {
          ptr.style.height = '38px';
          ptr.classList.add('on', 'loading');
          if (ptrTx) ptrTx.textContent = 'Refreshing...';
          try {
            await loadChat();
            st.unread = 0;
            try { navigator.clearAppBadge && navigator.clearAppBadge(); } catch {}
          } catch {
            showToast('Unable to refresh');
          } finally {
            ptr.classList.remove('loading', 'on');
            ptr.style.height = '0px';
          }
        } else {
          ptr.classList.remove('on');
          ptr.style.height = '0px';
        }
      });
    }

    document.getElementById('back-m').onclick = () => { st.modal = 'menu'; render(); };
    const topQrBtn = document.getElementById('top-qr-btn');
    if (topQrBtn) topQrBtn.onclick = () => { st.modal = 'bot_info'; render(); };
    document.getElementById('top-theme-btn').onclick = () => { st.modal = 'themes'; render(); };
    document.getElementById('top-menu-btn').onclick = () => { st.modal = 'menu'; render(); };
    const goBotHome = async () => { st.thread = st.threads[0] || null; st.sideMobile = false; await loadChat(); };
    document.getElementById('bot-home-btn').onclick = () => { st.modal = 'profile'; render(); };
    document.getElementById('bot-home-icon').onclick = goBotHome;
    const thSearch = document.getElementById('th-search');
    thSearch.oninput = (e) => {
      const pos = e.target.selectionStart;
      st.filter = e.target.value;
      render();
      const next = document.getElementById('th-search');
      if (next) { next.focus(); try { next.setSelectionRange(pos, pos); } catch {} }
    };
    document.getElementById('menu-modal-btn').onclick = () => { st.modal = 'menu'; render(); };
    const newThBtn = document.getElementById('new-th');
    if (newThBtn) newThBtn.onclick = async () => {
      const title = prompt('Topic title:'); if (!title) return;
      const d = await api('/api/bot/threads', { method: 'POST', body: JSON.stringify({ title }) });
      st.thread = d.thread; st.sideMobile = false; await loadChat();
    };
    document.querySelectorAll('[data-tid]').forEach(b => b.onclick = async () => {
      st.thread = st.threads.find(t => t.id === b.dataset.tid);
      st.sideMobile = false;
      st.filter = '';
      await loadChat();
      const msgIn = document.getElementById('msg-in');
      if (msgIn) msgIn.focus();
    });
    document.querySelectorAll('[data-del-th]').forEach(b => b.onclick = async () => {
      const d = await api('/api/bot/threads?thread_id=' + encodeURIComponent(b.dataset.delTh), { method: 'DELETE' });
      if (st.thread?.id === b.dataset.delTh) st.thread = d.thread;
      await loadChat();
    });
    document.querySelectorAll('[data-bot-info]').forEach(el => el.onclick = (e) => {
      e.stopPropagation();
      st.modal = 'bot_info';
      render();
    });
    const pinBar = document.getElementById('pin-bar');
    if (pinBar) {
      pinBar.onclick = () => {
        const tid = st.thread?.id;
        const p = tid ? getPins()[tid] : null;
        if (!p) return;
        const target = Array.from(document.querySelectorAll('[data-msg-id]')).find(el => el.dataset.msgId === String(p.id));
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      };
    }
    const pinUnpin = document.getElementById('pin-unpin');
    if (pinUnpin) {
      pinUnpin.onclick = (e) => {
        e.stopPropagation();
        const tid = st.thread?.id;
        if (!tid) return;
        const pins = getPins();
        delete pins[tid];
        savePins(pins);
        render();
      };
    }
    document.querySelectorAll('[data-pin-msg]').forEach(b => b.onclick = () => {
      const tid = st.thread?.id;
      const m = st.messages.find(x => String(x.id) === String(b.dataset.pinMsg));
      if (!tid || !m) return;
      const pins = getPins();
      if (pins[tid] && String(pins[tid].id) === String(m.id)) delete pins[tid];
      else pins[tid] = { id: m.id, text: String(m.text || '').replace(/\s+/g, ' ').trim() };
      savePins(pins);
      render();
    });
    document.querySelectorAll('[data-del-msg]').forEach(b => b.onclick = async () => {
      if (st.user?.role !== 'admin') return;
      const tid = st.thread?.id;
      if (tid) {
        const pins = getPins();
        if (pins[tid] && String(pins[tid].id) === String(b.dataset.delMsg)) {
          delete pins[tid];
          savePins(pins);
        }
      }
      st.messages = st.messages.filter(m => m.id !== b.dataset.delMsg);
      render();
      await api('/api/bot/messages?message_id=' + encodeURIComponent(b.dataset.delMsg), { method: 'DELETE' });
    });
    document.querySelectorAll('[data-cmd]').forEach(b => b.onclick = () => sendMsg(b.dataset.cmd));
    document.querySelectorAll('[data-cb]').forEach(b => b.onclick = async () => {
      try {
        b.disabled = true;
        const isStatus = b.dataset.cb.endsWith(':shortlisted') || b.dataset.cb.endsWith(':selected');
        if (isStatus) showToast('Updating...');
        const res = await api('/api/bot/callback', { method: 'POST', body: JSON.stringify({ callback_data: b.dataset.cb, message_id: b.dataset.mid }) });
        if (isStatus) {
          showToast(res?.emailDispatched ? 'Confirmed! Sending email & opening WhatsApp...' : 'Status updated!');
          if (res?.whatsappUrl) {
            if (window.ForceRacingNative?.openExternal) {
              window.ForceRacingNative.openExternal(res.whatsappUrl);
            } else if (window.parent && window.parent !== window) {
              window.parent.postMessage({ type: 'fr_open_external', url: res.whatsappUrl }, '*');
            } else {
              const win = window.open(res.whatsappUrl, '_blank', 'noopener');
              if (!win) window.location.href = res.whatsappUrl;
            }
          }
        } else {
          showToast('Updated');
        }
        loadChat();
      } catch (err) {
        showToast(err?.message || 'Action failed');
      } finally {
        b.disabled = false;
      }
    });
    document.querySelectorAll('.ikb a[href]').forEach(a => a.onclick = (e) => {
      if (window.ForceRacingNative?.openExternal) {
        e.preventDefault();
        window.ForceRacingNative.openExternal(a.href);
      } else if (window.parent && window.parent !== window) {
        e.preventDefault();
        window.parent.postMessage({ type: 'fr_open_external', url: a.href }, '*');
      }
    });

    const inp = document.getElementById('msg-in'), slash = document.getElementById('slash');
    const slashBtn = document.getElementById('slash-btn');
    if (isAdmin && slash && slashBtn) {
      const showSlash = (q) => {
        const hits = CMDS.filter(c => c.startsWith(q));
        slash.hidden = !hits.length;
        slash.innerHTML = hits.map(c => `<button type="button" data-pick="${c}">${c}</button>`).join('');
        slash.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { inp.value = b.dataset.pick + ' '; slash.hidden = true; inp.focus(); });
      };
      slashBtn.onclick = () => { slash.hidden ? showSlash('/') : (slash.hidden = true); };
      inp.oninput = () => { const v = inp.value.trim(); v.startsWith('/') ? showSlash(v) : (slash.hidden = true); };
    }
    document.getElementById('comp-f').onsubmit = (e) => { e.preventDefault(); const v = inp.value.trim(); if (v) { inp.value = ''; sendMsg(v); } };
    bindModal();
  }

  async function sendMsg(text) {
    const tempId = 'tmp-' + Date.now();
    st.messages.push({ id: tempId, sender: 'user', text, created_at: Math.floor(Date.now() / 1000) });
    render();
    const res = await api('/api/bot/messages', { method: 'POST', body: JSON.stringify({ thread_id: st.thread?.id, text }) });
    if (res.appended) {
      st.messages = st.messages.filter(m => m.id !== tempId).concat(res.appended);
      render();
    } else {
      await loadChat();
    }
  }

  function renderModal() {
    if (!st.modal) return '';
    if (st.modal === 'menu') {
      return `<div class="modal-bg"><div class="modal modal-menu"><div class="modal-hd"><h3>Settings</h3><button type="button" class="modal-x" id="cls-x" aria-label="Close">&times;</button></div>
        <a class="menu-item" href="/finance/" style="text-decoration:none;color:inherit;display:flex;align-items:center;gap:8px;padding:10px 12px;border-radius:8px;background:rgba(214,0,28,.12);border:1px solid rgba(214,0,28,.35);margin-bottom:8px;font-weight:700;"><span>💳</span><span>Open Force Racing Finance</span></a>
        <div style="display:flex;flex-direction:column;gap:6px">
          ${st.user.role === 'admin' ? '<button class="btn pri" id="adm-btn" style="width:100%;justify-content:flex-start">Admin Panel (Priority)</button>' : ''}
          <button class="btn" id="members-btn" style="width:100%;justify-content:flex-start">Registered Members</button>
          <button class="btn" id="theme-btn" style="width:100%;justify-content:space-between"><span>Theme: ${WALLPAPERS[wpIdx].label}</span><span class="theme-dots">${WALLPAPERS[wpIdx].swatch.map(c => `<i style="background:${c}"></i>`).join('')}</span></button>
          <button class="btn" id="prof-btn" style="width:100%;justify-content:flex-start">Account</button>
          <button class="btn" id="out-btn" style="width:100%;justify-content:flex-start;color:#ff4d6d;border-color:rgba(255,77,109,.35)">Logout</button>
          <button class="btn" id="cls-m" style="width:100%;margin-top:2px">Close</button>
        </div></div></div>`;
    }
    if (st.modal === 'themes') {
      return `<div class="modal-bg"><div class="modal modal-menu"><div class="modal-hd"><h3>UI Themes</h3><button type="button" class="modal-x" id="cls-x" aria-label="Close">&times;</button></div>
        <div style="font-size:.78rem;color:var(--mu);margin-bottom:4px">Choose a look for your workspace.</div>
        <div class="theme-grid">${WALLPAPERS.map((w, i) => `
          <button type="button" class="theme-card${i === wpIdx ? ' act' : ''}" data-pick-wp="${i}">
            <span class="theme-dots">${w.swatch.map(c => `<i style="background:${c}"></i>`).join('')}</span>
            <span class="theme-name">${esc(w.label)}</span>
            ${i === wpIdx ? '<span style="margin-left:auto;color:var(--ac)">&#10003;</span>' : ''}
          </button>`).join('')}
        </div>
        <button class="btn pri" id="cls-m" style="width:100%;margin-top:10px">Done</button>
      </div></div>`;
    }
    if (st.modal === 'members') {
      const allReg = (st.membersList || st.adminUsers || []).filter(u => !u.is_guest);
      const q = st.memberFilter.trim().toLowerCase();
      const regUsers = q ? allReg.filter(u => (u.username || '').toLowerCase().includes(q) || (u.team_role || '').toLowerCase().includes(q)) : allReg;
      return `<div class="modal-bg"><div class="modal"><div class="modal-hd"><h3>Registered Members (${allReg.length})</h3><button type="button" class="modal-x" id="cls-x" aria-label="Close">&times;</button></div>
        <div class="field" style="margin-bottom:10px"><input id="member-search" placeholder="Search by username or subsystem..." value="${esc(st.memberFilter)}"></div>
        <div style="max-height:50vh;overflow:auto;margin-bottom:14px">${regUsers.length ? regUsers.map(u => {
          const joined = u.created_at ? new Date(u.created_at * 1000).toLocaleDateString() : 'Active';
          const init = esc((u.username || '?').slice(0, 2));
          return `<div class="member-row">
            <div class="member-av">${init}</div>
            <div style="flex:1;min-width:0">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
                <strong style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">@${esc(u.username)}</strong>
                <span class="role-badge">${esc((u.role || 'member').toUpperCase())}</span>
              </div>
              <div style="color:var(--mu);font-size:.78rem;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${u.team_role ? `${esc(u.team_role)} · ` : ''}Joined ${esc(joined)}</div>
            </div>
          </div>`;
        }).join('') : '<div style="color:var(--mu);font-size:.86rem;padding:12px 0;text-align:center">No matching members found.</div>'}</div>
        <button class="btn" id="cls-m" style="width:100%;padding:10px">Close</button>
      </div></div>`;
    }
    if (st.modal === 'profile') {
      const joined = st.user.created_at ? new Date(st.user.created_at * 1000).toLocaleDateString() : 'Active';
      return `<div class="modal-bg"><div class="modal">
        <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px">
          <img src="${LOGO}" alt="Force Racing" style="width:48px;height:48px;border-radius:50%;object-fit:cover;border:2px solid var(--fr)">
          <div>
            <h3 style="margin:0">Account</h3>
            <div style="font-size:.82rem;color:var(--mu)">@${esc(st.user.username)}</div>
          </div>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;font-size:.9rem;background:var(--bg);padding:12px;border-radius:10px;border:1px solid var(--bd)">
          <div><span style="color:var(--mu)">Username:</span> <strong>@${esc(st.user.username)}</strong></div>
          <div><span style="color:var(--mu)">Email:</span> <strong>${esc(st.user.email || 'N/A')}</strong></div>
          <div><span style="color:var(--mu)">Subsystem / Role:</span> <strong>${esc(st.user.team_role || 'Team Member')}</strong></div>
          <div><span style="color:var(--mu)">Access:</span> <strong style="text-transform:uppercase">${esc(st.user.role || 'user')}</strong></div>
          <div><span style="color:var(--mu)">Member Since:</span> <strong>${esc(joined)}</strong></div>
        </div>
        <button class="btn" id="cls-m" style="width:100%;padding:10px;margin-top:14px">Close</button>
      </div></div>`;
    }
    if (st.modal === 'bot_info') {
      return `<div class="modal-bg"><div class="modal">
        <div style="display:flex;align-items:center;gap:14px">
          <img src="${LOGO}" alt="Force Racing" style="width:62px;height:62px;border-radius:50%;object-fit:cover;border:2px solid var(--fr)">
          <div>
            <h3 style="margin:0;display:flex;align-items:center;gap:6px">Force Racing <span style="font-size:.72rem;padding:2px 7px;border-radius:99px;background:rgba(0,240,255,.15);color:var(--ac)">OFFICIAL</span></h3>
            <div style="font-size:.82rem;color:var(--mu);margin-top:2px">@ForceRacing · KITS Warangal</div>
          </div>
        </div>
        <div class="bot-sec">
          <div class="bot-sec-lbl">About</div>
          <div style="font-size:.88rem;line-height:1.5;color:var(--tx)">Official Force Racing Formula Student team platform. Delivers live recruitment applications, sponsorships, and workshop inquiries, and cross-checks member &amp; event QR passes against the team database.</div>
        </div>
        <div class="bot-sec">
          <div class="bot-sec-lbl">ID Cross-Check</div>
          <div style="font-size:.82rem;color:var(--mu);margin-bottom:10px">Enter a Force Racing ID, Reference, or Email to cross-check with the database.</div>
          <div style="display:flex;gap:8px;margin-top:8px">
            <input id="qr-manual-in" placeholder="Enter ID / Ref / Email..." style="flex:1;padding:8px 10px;border-radius:8px;border:1px solid var(--bd);background:var(--bg);color:var(--tx);font-size:.84rem">
            <button class="btn" type="button" id="qr-manual-btn">Verify</button>
          </div>
          <div id="qr-status" style="font-size:.82rem;color:var(--mu);margin-top:8px"></div>
          <div id="qr-result" style="margin-top:8px"></div>
        </div>
        <button class="btn" id="cls-m" style="width:100%;padding:10px;margin-top:14px">Close</button>
      </div></div>`;
    }
    if (st.modal === 'members' && st.user.role === 'admin') {
      const regUsers = (st.adminUsers || []).filter(u => !u.is_guest);
      return `<div class="modal-bg"><div class="modal"><h3 style="margin-top:0">Registered Members (${regUsers.length})</h3>
        <div style="max-height:55vh;overflow:auto;margin:10px 0 14px">${regUsers.length ? regUsers.map(u => {
          const joined = u.created_at ? new Date(u.created_at * 1000).toLocaleDateString() : 'Active';
          return `<div style="padding:9px 0;border-bottom:1px solid var(--bd);font-size:.86rem">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
              <strong>@${esc(u.username)}</strong>
              <span class="role-badge">${esc((u.role || 'member').toUpperCase())}</span>
            </div>
            <div style="color:var(--mu);font-size:.8rem;margin-top:2px">${esc(u.email || 'N/A')} · Joined ${esc(joined)}</div>
          </div>`;
        }).join('') : '<div style="color:var(--mu);font-size:.88rem">No registered members yet.</div>'}</div>
        <button class="btn" id="cls-m" style="width:100%;padding:10px">Close</button>
      </div></div>`;
    }
    if (st.modal === 'admin' && st.user.role === 'admin') {
      const regUsers = (st.adminUsers || []).filter(u => !u.is_guest);
      return `<div class="modal-bg"><div class="modal"><h3 style="margin-top:0">Admin Panel</h3>
        <form id="bc-f" style="margin-bottom:14px">
          <div class="field"><input name="text" placeholder="Broadcast announcement..." required></div>
          <button class="btn pri" type="submit">Broadcast to All</button>
        </form>
        <div class="bot-sec-lbl" style="margin-bottom:6px">Registered Members (${regUsers.length})</div>
        <div style="max-height:180px;overflow:auto;margin-bottom:12px">${regUsers.map(u => `<div style="padding:6px 0;border-bottom:1px solid var(--bd);font-size:.85rem">@${esc(u.username)} · ${esc(u.role)} · ${esc(u.email || 'N/A')}</div>`).join('')}</div>
        <div style="display:flex;flex-direction:column;gap:8px">
          <button class="btn" id="csv-btn" style="width:100%;padding:10px">Export Submissions (CSV)</button>
          <button class="btn" id="outall-btn" style="width:100%;padding:10px">Log out of all devices</button>
          <button class="btn" id="del-btn" style="width:100%;padding:10px;color:#ff4d6d;border-color:rgba(255,77,109,.35)">Delete account</button>
          <button class="btn" id="cls-m" style="width:100%;padding:10px">Close</button>
        </div></div></div>`;
    }
    return '';
  }

  let qrStream = null, qrRaf = 0;
  function stopQrScanner() {
    if (qrRaf) { cancelAnimationFrame(qrRaf); qrRaf = 0; }
    if (qrStream) { qrStream.getTracks().forEach(t => t.stop()); qrStream = null; }
  }
  async function showQrResult(val) {
    const resEl = document.getElementById('qr-result');
    if (!resEl || !val) return;
    resEl.innerHTML = `<div style="padding:10px;border-radius:8px;background:var(--bg);border:1px solid var(--bd);font-size:.84rem">Checking database for <strong>${esc(val)}</strong>...</div>`;
    try {
      const d = await api('/api/bot/verify-qr?code=' + encodeURIComponent(val.trim()));
      if (!d.verified) {
        resEl.innerHTML = `<div style="padding:12px;border-radius:8px;background:rgba(255,77,109,.1);border:1px solid #ff4d6d;font-size:.84rem">
          <div style="font-weight:700;color:#ff4d6d;margin-bottom:4px">NOT FOUND IN DATABASE</div>
          <div style="color:var(--tx);word-break:break-all">Query: ${esc(d.query || val)}</div>
          <div style="color:var(--mu);margin-top:4px">${esc(d.message || 'This ID or QR code does not match any team member or event record.')}</div>
        </div>`;
        return;
      }
      const badgeColor = d.existsInTeam ? '#10b981' : '#38bdf8';
      const badgeText = d.existsInTeam ? 'VERIFIED · EXISTS IN TEAM' : `VERIFIED · ${String(d.category || 'RECORD').toUpperCase()}`;
      const r = d.record, m = d.member;
      resEl.innerHTML = `<div style="padding:12px;border-radius:8px;background:var(--bg);border:1px solid ${badgeColor};font-size:.84rem;line-height:1.5">
        <div style="font-weight:700;color:${badgeColor};margin-bottom:6px">${esc(badgeText)}</div>
        ${r ? `
          <div><strong>Name:</strong> ${esc(r.name || 'N/A')}</div>
          ${r.forceRacingId ? `<div><strong>Force Racing ID:</strong> <code>${esc(r.forceRacingId)}</code></div>` : ''}
          <div><strong>Reference:</strong> <code>${esc(r.reference || 'N/A')}</code></div>
          <div><strong>Category:</strong> ${esc(d.category || 'N/A')} · <strong>Status:</strong> ${esc(String(r.status || 'new').toUpperCase())}</div>
          ${r.role ? `<div><strong>Role / Event:</strong> ${esc(r.role)}</div>` : ''}
          ${r.organization ? `<div><strong>Roll No / Org:</strong> ${esc(r.organization)}</div>` : ''}
          <div><strong>Email:</strong> ${esc(r.email || 'N/A')} · <strong>Phone:</strong> ${esc(r.phone || 'N/A')}</div>
        ` : ''}
        ${m ? `<div style="margin-top:6px;padding-top:6px;border-top:1px solid var(--bd)"><strong>Team Account:</strong> @${esc(m.username)} (${esc(String(m.role || 'user').toUpperCase())}${m.teamRole ? ' · ' + esc(m.teamRole) : ''})</div>` : ''}
      </div>`;
    } catch (err) {
      resEl.innerHTML = `<div style="padding:10px;border-radius:8px;background:rgba(255,77,109,.1);border:1px solid #ff4d6d;font-size:.84rem">Verification error: ${esc(err?.message || 'Unable to verify')}</div>`;
    }
  }

  function bindModal() {
    const closeModal = () => { stopQrScanner(); st.modal = null; st.memberFilter = ''; render(); };
    const cls = document.getElementById('cls-m');
    if (cls) cls.onclick = closeModal;
    const clsX = document.getElementById('cls-x');
    if (clsX) clsX.onclick = closeModal;
    const mSearch = document.getElementById('member-search');
    if (mSearch) mSearch.oninput = (e) => {
      const pos = e.target.selectionStart;
      st.memberFilter = e.target.value;
      render();
      const next = document.getElementById('member-search');
      if (next) { next.focus(); try { next.setSelectionRange(pos, pos); } catch {} }
    };
    const qrBtn = document.getElementById('qr-start-btn');
    if (qrBtn) qrBtn.onclick = async () => {
      try { window.ForceRacingNative?.requestCamera?.(); } catch {}
      const video = document.getElementById('qr-video');
      const statusEl = document.getElementById('qr-status');
      if (qrStream) { stopQrScanner(); video?.classList.remove('on'); qrBtn.textContent = 'Scan QR Code'; if (statusEl) statusEl.textContent = ''; return; }
      if (!navigator.mediaDevices?.getUserMedia) { if (statusEl) statusEl.textContent = 'Camera unavailable in this browser. Use Upload QR instead.'; return; }
      try {
        qrStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        video.srcObject = qrStream;
        video.classList.add('on');
        qrBtn.textContent = 'Stop Camera';
        if (!('BarcodeDetector' in window)) { if (statusEl) statusEl.textContent = 'Camera active, but live QR decoding is unsupported here. Try Chrome/Android or Upload QR.'; return; }
        const detector = new BarcodeDetector({ formats: ['qr_code'] });
        if (statusEl) statusEl.textContent = 'Point camera at a QR code...';
        const tick = async () => {
          if (!qrStream) return;
          try {
            if (video.readyState >= 2) {
              const codes = await detector.detect(video);
              if (codes.length && codes[0].rawValue) {
                stopQrScanner(); video.classList.remove('on'); qrBtn.textContent = 'Scan QR Code';
                if (statusEl) statusEl.textContent = 'QR Code detected!';
                showQrResult(codes[0].rawValue);
                return;
              }
            }
          } catch {}
          qrRaf = requestAnimationFrame(tick);
        };
        qrRaf = requestAnimationFrame(tick);
      } catch (err) {
        if (statusEl) statusEl.textContent = 'Camera permission denied or unavailable.';
      }
    };
    const qrManualBtn = document.getElementById('qr-manual-btn');
    const qrManualIn = document.getElementById('qr-manual-in');
    if (qrManualBtn && qrManualIn) {
      const runManual = () => { const v = qrManualIn.value.trim(); if (v) showQrResult(v); };
      qrManualBtn.onclick = runManual;
      qrManualIn.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); runManual(); } };
    }
    const qrFile = document.getElementById('qr-file-in');
    if (qrFile) qrFile.onchange = async (e) => {
      const file = e.target.files?.[0];
      const statusEl = document.getElementById('qr-status');
      if (!file) return;
      if (!('BarcodeDetector' in window)) { if (statusEl) statusEl.textContent = 'QR image decoding requires Chrome/Edge/Android BarcodeDetector.'; return; }
      try {
        const bmp = await createImageBitmap(file);
        const codes = await new BarcodeDetector({ formats: ['qr_code'] }).detect(bmp);
        if (codes.length && codes[0].rawValue) {
          if (statusEl) statusEl.textContent = 'QR Code decoded from image!';
          showQrResult(codes[0].rawValue);
        } else if (statusEl) {
          statusEl.textContent = 'No QR code found in image.';
        }
      } catch {
        if (statusEl) statusEl.textContent = 'Could not decode image.';
      }
    };
    const tb = document.getElementById('theme-btn');
    if (tb) tb.onclick = () => {
      st.modal = 'themes';
      render();
    };
    document.querySelectorAll('[data-pick-wp]').forEach(b => b.onclick = () => {
      wpIdx = Number(b.dataset.pickWp) || 0;
      if (!WALLPAPERS[wpIdx]) wpIdx = 0;
      applyWp();
      localStorage.setItem('fr_bot_wp', String(wpIdx));
      render();
    });
    const pb = document.getElementById('prof-btn');
    if (pb) pb.onclick = () => { st.modal = 'profile'; render(); };
    const ab = document.getElementById('adm-btn');
    if (ab) ab.onclick = async () => {
      st.adminUsers = (await api('/api/bot/admin/users')).users;
      st.modal = 'admin'; render();
    };
    const mb = document.getElementById('members-btn');
    if (mb) mb.onclick = async () => {
      st.membersList = (await api('/api/bot/members')).users;
      st.modal = 'members'; render();
    };
    const ob = document.getElementById('out-btn');
    if (ob) ob.onclick = () => {
      st.access = ''; st.refresh = ''; st.user = null; st.modal = null; st.offline = false;
      clearCache();
      localStorage.removeItem('fr_bot_access'); localStorage.removeItem('fr_bot_refresh'); syncNativeSession(); render();
    };
    const pf = document.getElementById('prof-f');
    if (pf) pf.onsubmit = async (e) => {
      e.preventDefault();
      st.user = (await api('/api/bot/auth/profile', { method: 'PATCH', body: JSON.stringify(Object.fromEntries(new FormData(e.target))) })).user;
      st.modal = null; render();
    };
    const eb = document.getElementById('exp-btn');
    if (eb) eb.onclick = async () => {
      const d = await api('/api/bot/export');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' }));
      a.download = 'force-racing-bot-export.json'; a.click();
    };
    const cb = document.getElementById('csv-btn');
    if (cb) cb.onclick = async () => {
      const r = await fetch('/api/bot/admin/export-csv', { headers: st.access ? { Authorization: 'Bearer ' + st.access } : {} });
      if (!r.ok) return showToast('CSV export failed.');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(await r.blob());
      a.download = 'force-racing-submissions.csv'; a.click();
    };
    const oa = document.getElementById('outall-btn');
    if (oa) oa.onclick = async () => {
      await api('/api/bot/auth/logout-all', { method: 'POST', body: '{}' });
      st.access = ''; st.refresh = ''; st.user = null; st.modal = null; st.offline = false;
      clearCache();
      localStorage.removeItem('fr_bot_access'); localStorage.removeItem('fr_bot_refresh'); syncNativeSession(); render();
    };
    const db = document.getElementById('del-btn');
    if (db) db.onclick = async () => {
      if (!confirm('Delete your account permanently?')) return;
      await api('/api/bot/auth/account', { method: 'DELETE' });
      st.access = ''; st.refresh = ''; st.user = null; st.modal = null; st.offline = false;
      clearCache();
      localStorage.removeItem('fr_bot_access'); localStorage.removeItem('fr_bot_refresh'); syncNativeSession(); render();
    };
    const bf = document.getElementById('bc-f');
    if (bf) bf.onsubmit = async (e) => {
      e.preventDefault();
      await api('/api/bot/admin/broadcast', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target))) });
      st.modal = null; await loadChat();
    };
  }

  boot();
})();
