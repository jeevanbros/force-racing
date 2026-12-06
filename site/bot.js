(function () {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/bot-sw.js').catch(() => {});
  const app = document.getElementById('app');
  const LOGO = '/force-racing-logo-white-1x1.png';
  const CMDS = ['/start', '/status', '/settings', '/submissions', '/whatsapp', '/email', '/help', '/clear'];
  const WALLPAPERS = [
    { key: 'default', theme: 'dark', label: 'Dark' },
    { key: 'carbon', theme: 'dark', label: 'Carbon' },
    { key: 'racing', theme: 'dark', label: 'Racing' },
    { key: 'blueprint', theme: 'dark', label: 'Blueprint' },
    { key: 'light', theme: 'light', label: 'Light' }
  ];
  let wpIdx = Number(localStorage.getItem('fr_bot_wp') || 0);
  if (!WALLPAPERS[wpIdx]) wpIdx = 0;
  function applyWp() {
    const w = WALLPAPERS[wpIdx];
    document.documentElement.setAttribute('data-theme', w.theme);
    document.documentElement.setAttribute('data-wallpaper', w.key);
  }
  applyWp();
  let st = {
    access: localStorage.getItem('fr_bot_access') || '',
    refresh: localStorage.getItem('fr_bot_refresh') || '',
    user: null, threads: [], thread: null, messages: [],
    mode: 'login', err: '', modal: null, sideMobile: false, lastMsgId: '', filter: ''
  };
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
    if (r.status === 401 && st.refresh && !path.includes('/auth/')) {
      const rr = await fetch('/api/bot/auth/refresh', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: st.refresh })
      });
      if (rr.ok) {
        const d = await rr.json();
        st.access = d.access_token; st.refresh = d.refresh_token;
        localStorage.setItem('fr_bot_access', st.access);
        localStorage.setItem('fr_bot_refresh', st.refresh);
        h.Authorization = 'Bearer ' + st.access;
        r = await fetch(path, { ...opts, headers: h });
      }
    }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || 'Request failed');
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

  function notifyNew(msgs) {
    if (!msgs.length) return;
    const last = msgs[msgs.length - 1];
    if (st.lastMsgId && last.id !== st.lastMsgId && last.sender === 'bot' && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      const opts = { body: last.text.replace(/[*`]/g, '').slice(0, 120), icon: LOGO, badge: LOGO, tag: 'fr-bot-alert', renotify: true, data: { url: '/bot' } };
      (async () => {
        try {
          const reg = await navigator.serviceWorker?.ready;
          if (reg?.showNotification) return await reg.showNotification('Force Racing Bot', opts);
        } catch {}
        try { new Notification('Force Racing Bot', { body: opts.body, icon: LOGO }); } catch {}
      })();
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
    notifyNew(st.messages);
    if (!quiet || prevLen !== st.messages.length) render();
  }

  async function boot() {
    if (!st.access) return render();
    try {
      st.user = (await api('/api/bot/auth/me')).user;
      await loadChat();
      ensurePushSubscribed();
    } catch {
      st.access = ''; st.refresh = '';
      localStorage.removeItem('fr_bot_access'); localStorage.removeItem('fr_bot_refresh');
      render();
    }
  }

  setInterval(() => { if (st.user) loadChat(true).catch(() => {}); }, 4000);

  function render() {
    if (!st.user) {
      app.innerHTML = `<div class="auth-wrap"><div class="auth-card">
        <div class="auth-head">
          <img src="${LOGO}" alt="Force Racing">
          <div><strong style="font-size:1.15rem">Force Racing Bot</strong><div style="font-size:.82rem;color:var(--mu)">KITS Warangal · Private Team Dispatch</div></div>
        </div>
        <div class="auth-tabs">
          <button type="button" id="m-login" class="${st.mode === 'login' ? 'act' : ''}">Sign In</button>
          <button type="button" id="m-signup" class="${st.mode === 'signup' ? 'act' : ''}">Sign Up</button>
        </div>
        <form id="auth-f">
          ${st.mode === 'signup' ? '<div class="field"><input name="display_name" placeholder="Display Name" required></div><div class="field"><input name="username" placeholder="Username (e.g. jeevan)" required></div>' : ''}
          <div class="field"><input name="email" type="email" placeholder="Email address" required></div>
          <div class="field pw"><input id="pw-in" name="password" type="password" placeholder="Password" required><button type="button" class="pw-eye" id="pw-eye" aria-label="Show password">&#128065;</button></div>
          ${st.err ? `<div class="err">${esc(st.err)}</div>` : ''}
          <button class="btn pri" type="submit">${st.mode === 'login' ? 'Sign In' : 'Create Account'}</button>
        </form>
      </div></div>`;
      document.getElementById('m-login').onclick = () => { st.mode = 'login'; st.err = ''; render(); };
      document.getElementById('m-signup').onclick = () => { st.mode = 'signup'; st.err = ''; render(); };
      document.getElementById('pw-eye').onclick = () => {
        const pw = document.getElementById('pw-in');
        pw.type = pw.type === 'password' ? 'text' : 'password';
      };
      document.getElementById('auth-f').onsubmit = async (e) => {
        e.preventDefault();
        try {
          const d = await api('/api/bot/auth/' + st.mode, { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target))) });
          st.access = d.access_token; st.refresh = d.refresh_token; st.user = d.user; st.err = '';
          localStorage.setItem('fr_bot_access', st.access); localStorage.setItem('fr_bot_refresh', st.refresh);
          await loadChat();
          ensurePushSubscribed();
        } catch (err) { st.err = err.message; render(); }
      };
      return;
    }

    const shownThreads = st.threads.filter(t => t.title.toLowerCase().includes(st.filter.toLowerCase()));
    app.innerHTML = `<div class="shell">
      <aside class="side ${st.sideMobile ? '' : 'hide-m'}">
        <div class="side-top">
          <button type="button" class="side-brand" id="bot-home-btn" title="Force Racing Dispatch" style="border:0;background:transparent;padding:0;text-align:left;cursor:pointer">
            <img src="${LOGO}" alt="Force Racing">
            <div style="min-width:0"><strong style="display:block;font-size:.95rem">Force Racing</strong><small style="color:var(--mu)">@${esc(st.user.username)}</small></div>
          </button>
          <button type="button" class="btn icon" id="bot-home-icon" title="Bot Home">&#8962;</button>
          <button type="button" class="btn icon" id="new-th" title="New Topic (+)">+</button>
        </div>
        <div class="side-search"><input id="th-search" placeholder="Search chats..." value="${esc(st.filter)}"></div>
        <div class="threads">${shownThreads.map(t => `
          <div class="th-wrap">
            <button class="th ${t.id === st.thread?.id ? 'act' : ''}" data-tid="${t.id}">
              <img class="th-av" src="${LOGO}" alt="">
              <div class="th-meta">
                <div class="th-title">${esc(t.title)}</div>
                <div class="th-sub">@ForceRacingBot</div>
              </div>
            </button>
            <button class="del-x" data-del-th="${t.id}" title="Delete chat">&times;</button>
          </div>`).join('')}
        </div>
        <div class="side-foot">
          <button class="btn" id="menu-modal-btn" style="justify-content:center">&#9881; Settings</button>
        </div>
      </aside>
      <section class="main ${st.sideMobile ? 'hide-m' : ''}">
        <button class="btn icon mob-menu-btn" id="back-m" aria-label="Menu">&#9776;</button>
        ${(() => { const p = st.thread?.id ? getPins()[st.thread.id] : null; return p ? `<div class="pin-bar" id="pin-bar" title="Jump to pinned message"><span class="pin-bar-tx">&#128204; <strong>Pinned:</strong> ${esc(p.text)}</span><button type="button" class="pin-unpin" id="pin-unpin" title="Unpin">&times;</button></div>` : ''; })()}
        <div class="msgs" id="msgs">${st.messages.map(m => `
          <div class="msg-row ${m.sender}" data-msg-id="${m.id}">
            ${m.sender === 'bot' ? `<img class="msg-av" data-bot-info="1" src="${LOGO}" alt="FR" title="Force Racing Bot Info">` : ''}
            <div class="msg">${md(m.text)}
              ${m.inline_keyboard ? `<div class="ikb">${m.inline_keyboard.map(row => `<div class="ikb-row">${row.map(b => b.url
                ? `<a href="${esc(b.url)}" target="_blank" rel="noopener" class="${b.url.includes('wa.me') || b.url.includes('whatsapp.com') ? 'wa' : ''}">${esc(b.text)}</a>`
                : `<button type="button" data-cb="${esc(b.callback_data)}" data-mid="${m.id}">${esc(b.text)}</button>`
              ).join('')}</div>`).join('')}</div>` : ''}
              <div class="msg-meta">${new Date(m.created_at * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} ${m.sender === 'user' ? '✓✓' : ''}<button class="msg-pin${st.thread?.id && String(getPins()[st.thread.id]?.id) === String(m.id) ? ' act' : ''}" data-pin-msg="${m.id}" title="Pin message">&#128204;</button><button class="msg-del" data-del-msg="${m.id}" title="Delete message">&times;</button></div>
            </div>
          </div>`).join('')}
        </div>
        <form class="comp" id="comp-f">
          <div class="slash" id="slash" hidden></div>
          <button class="btn icon" type="button" id="slash-btn" title="Commands">/</button>
          <input id="msg-in" placeholder="Write a message or /command..." autocomplete="off">
          <button class="btn icon" type="submit" style="background:var(--ac);border-color:var(--ac);color:#fff" title="Send">&#10148;</button>
        </form>
      </section>
    </div>${renderModal()}`;

    const box = document.getElementById('msgs');
    if (box) box.scrollTop = box.scrollHeight;

    document.getElementById('back-m').onclick = () => { st.sideMobile = !st.sideMobile; render(); };
    const goBotHome = async () => { st.thread = st.threads[0] || null; st.sideMobile = false; await loadChat(); };
    document.getElementById('bot-home-btn').onclick = goBotHome;
    document.getElementById('bot-home-icon').onclick = goBotHome;
    document.getElementById('th-search').oninput = (e) => { st.filter = e.target.value; render(); };
    document.getElementById('menu-modal-btn').onclick = () => { st.modal = 'menu'; render(); };
    document.getElementById('new-th').onclick = async () => {
      const title = prompt('Topic title:'); if (!title) return;
      const d = await api('/api/bot/threads', { method: 'POST', body: JSON.stringify({ title }) });
      st.thread = d.thread; st.sideMobile = false; await loadChat();
    };
    document.querySelectorAll('[data-tid]').forEach(b => b.onclick = async () => {
      st.thread = st.threads.find(t => t.id === b.dataset.tid); st.sideMobile = false; await loadChat();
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
      await api('/api/bot/callback', { method: 'POST', body: JSON.stringify({ callback_data: b.dataset.cb, message_id: b.dataset.mid }) });
      await loadChat();
    });

    const inp = document.getElementById('msg-in'), slash = document.getElementById('slash');
    const showSlash = (q) => {
      const hits = CMDS.filter(c => c.startsWith(q));
      slash.hidden = !hits.length;
      slash.innerHTML = hits.map(c => `<button type="button" data-pick="${c}">${c}</button>`).join('');
      slash.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { inp.value = b.dataset.pick + ' '; slash.hidden = true; inp.focus(); });
    };
    document.getElementById('slash-btn').onclick = () => { slash.hidden ? showSlash('/') : (slash.hidden = true); };
    inp.oninput = () => { const v = inp.value.trim(); v.startsWith('/') ? showSlash(v) : (slash.hidden = true); };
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
      return `<div class="modal-bg"><div class="modal"><h3 style="margin-top:0">Menu</h3>
        <div style="display:flex;flex-direction:column;gap:8px;margin-top:14px">
          <button class="btn" id="notif-btn" style="width:100%;justify-content:flex-start;padding:11px">Alerts</button>
          <button class="btn" id="theme-btn" style="width:100%;justify-content:flex-start;padding:11px">Theme: ${WALLPAPERS[wpIdx].label}</button>
          <button class="btn" id="prof-btn" style="width:100%;justify-content:flex-start;padding:11px">Account</button>
          ${st.user.role === 'admin' ? '<button class="btn" id="adm-btn" style="width:100%;justify-content:flex-start;padding:11px">Admin</button>' : ''}
          <button class="btn" id="out-btn" style="width:100%;justify-content:flex-start;padding:11px;color:#ff4d6d;border-color:rgba(255,77,109,.35)">Logout</button>
          <button class="btn" id="cls-m" style="width:100%;padding:10px;margin-top:4px">Close</button>
        </div></div></div>`;
    }
    if (st.modal === 'profile') {
      return `<div class="modal-bg"><div class="modal"><h3 style="margin-top:0">Account Settings</h3>
        <div style="display:flex;flex-direction:column;gap:10px;margin-top:14px">
          <button class="btn" id="outall-btn" style="width:100%;padding:11px">Log out of all devices</button>
          <button class="btn" id="del-btn" style="width:100%;padding:11px;color:#ff4d6d;border-color:rgba(255,77,109,.35)">Delete account</button>
          <button class="btn" id="cls-m" style="width:100%;padding:10px">Close</button>
        </div></div></div>`;
    }
    if (st.modal === 'bot_info') {
      return `<div class="modal-bg"><div class="modal">
        <div style="display:flex;align-items:center;gap:14px">
          <img src="${LOGO}" alt="Force Racing Bot" style="width:62px;height:62px;border-radius:50%;object-fit:cover;border:2px solid var(--fr)">
          <div>
            <h3 style="margin:0;display:flex;align-items:center;gap:6px">Force Racing Bot <span style="font-size:.72rem;padding:2px 7px;border-radius:99px;background:rgba(0,240,255,.15);color:var(--ac)">BOT</span></h3>
            <div style="font-size:.82rem;color:var(--mu);margin-top:2px">@ForceRacing_bot · KITS Warangal</div>
          </div>
        </div>
        <div class="bot-sec">
          <div class="bot-sec-lbl">Bio</div>
          <div style="font-size:.88rem;line-height:1.5;color:var(--tx)">Official Force Racing Formula Student dispatch bot. Delivers live recruitment applications, sponsorships, and workshop inquiries, and verifies trackside QR passes.</div>
        </div>
        <div class="bot-sec">
          <div class="bot-sec-lbl">QR Code Scanner</div>
          <div style="font-size:.82rem;color:var(--mu);margin-bottom:10px">Scan a Force Racing Trackside Pass or any QR code with your camera.</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn pri" type="button" id="qr-start-btn" style="flex:1;justify-content:center">Scan QR Code</button>
            <label class="btn" style="flex:1;justify-content:center;cursor:pointer">Upload QR<input type="file" id="qr-file-in" accept="image/*" hidden></label>
          </div>
          <video id="qr-video" class="qr-video" playsinline autoplay muted></video>
          <div id="qr-status" style="font-size:.82rem;color:var(--mu);margin-top:8px"></div>
          <div id="qr-result" style="margin-top:8px"></div>
        </div>
        <button class="btn" id="cls-m" style="width:100%;padding:10px;margin-top:14px">Close</button>
      </div></div>`;
    }
    if (st.modal === 'admin') {
      return `<div class="modal-bg"><div class="modal"><h3>Admin Panel</h3>
        <form id="bc-f" style="margin-bottom:14px">
          <div class="field"><input name="text" placeholder="Broadcast announcement..." required></div>
          <button class="btn pri" type="submit">Broadcast to All</button>
        </form>
        <div>${(st.adminUsers || []).map(u => `<div style="padding:6px 0;border-bottom:1px solid var(--bd);font-size:.85rem">@${esc(u.username)} · ${esc(u.role)} · ${esc(u.email || 'guest')}</div>`).join('')}</div>
        <button class="btn" id="cls-m" style="margin-top:12px">Close</button></div></div>`;
    }
    return '';
  }

  let qrStream = null, qrRaf = 0;
  function stopQrScanner() {
    if (qrRaf) { cancelAnimationFrame(qrRaf); qrRaf = 0; }
    if (qrStream) { qrStream.getTracks().forEach(t => t.stop()); qrStream = null; }
  }
  function showQrResult(val) {
    const resEl = document.getElementById('qr-result');
    if (!resEl || !val) return;
    const isUrl = /^https?:\/\//i.test(val);
    const isPass = /^FR[A-Z0-9-]+$/i.test(val.trim());
    const openHref = isUrl ? val : isPass ? `/verify.html?pass=${encodeURIComponent(val.trim())}` : '';
    resEl.innerHTML = `<div style="padding:10px;border-radius:8px;background:var(--bg);border:1px solid var(--ac);font-size:.84rem;word-break:break-all"><strong>Scanned:</strong> ${esc(val)}${openHref ? `<div style="margin-top:8px"><a class="btn pri" href="${esc(openHref)}" target="_blank" rel="noopener" style="display:inline-flex;padding:6px 12px;font-size:.8rem">Open Link / Verify &rarr;</a></div>` : ''}</div>`;
  }

  function bindModal() {
    const cls = document.getElementById('cls-m');
    if (cls) cls.onclick = () => { stopQrScanner(); st.modal = null; render(); };
    const qrBtn = document.getElementById('qr-start-btn');
    if (qrBtn) qrBtn.onclick = async () => {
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
    const nb = document.getElementById('notif-btn');
    if (nb) nb.onclick = async () => {
      if ('Notification' in window) await Notification.requestPermission();
      await ensurePushSubscribed();
      alert('Notifications: ' + (Notification?.permission || 'unsupported'));
    };
    const tb = document.getElementById('theme-btn');
    if (tb) tb.onclick = () => {
      wpIdx = (wpIdx + 1) % WALLPAPERS.length;
      applyWp();
      localStorage.setItem('fr_bot_wp', String(wpIdx));
      render();
    };
    const pb = document.getElementById('prof-btn');
    if (pb) pb.onclick = () => { st.modal = 'profile'; render(); };
    const ab = document.getElementById('adm-btn');
    if (ab) ab.onclick = async () => {
      st.adminUsers = (await api('/api/bot/admin/users')).users;
      st.modal = 'admin'; render();
    };
    const ob = document.getElementById('out-btn');
    if (ob) ob.onclick = () => {
      st.access = ''; st.refresh = ''; st.user = null; st.modal = null;
      localStorage.removeItem('fr_bot_access'); localStorage.removeItem('fr_bot_refresh'); render();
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
    const oa = document.getElementById('outall-btn');
    if (oa) oa.onclick = async () => {
      await api('/api/bot/auth/logout-all', { method: 'POST', body: '{}' });
      st.access = ''; st.refresh = ''; st.user = null; st.modal = null;
      localStorage.removeItem('fr_bot_access'); localStorage.removeItem('fr_bot_refresh'); render();
    };
    const db = document.getElementById('del-btn');
    if (db) db.onclick = async () => {
      if (!confirm('Delete your account permanently?')) return;
      await api('/api/bot/auth/account', { method: 'DELETE' });
      st.access = ''; st.refresh = ''; st.user = null; st.modal = null;
      localStorage.removeItem('fr_bot_access'); localStorage.removeItem('fr_bot_refresh'); render();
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
