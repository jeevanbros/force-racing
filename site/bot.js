(function () {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/bot-sw.js').catch(() => {});
  const app = document.getElementById('app');
  const CMDS = ['/start', '/status', '/settings', '/submissions', '/email', '/help', '/clear'];
  let st = {
    access: localStorage.getItem('fr_bot_access') || '',
    refresh: localStorage.getItem('fr_bot_refresh') || '',
    user: null, threads: [], thread: null, messages: [],
    mode: 'login', err: '', modal: null, sideMobile: false, lastMsgId: ''
  };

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
  function notifyNew(msgs) {
    if (!msgs.length) return;
    const last = msgs[msgs.length - 1];
    if (st.lastMsgId && last.id !== st.lastMsgId && last.sender === 'bot' && Notification.permission === 'granted') {
      new Notification('Force Racing Bot', { body: last.text.replace(/[*`]/g, '').slice(0, 120), icon: '/assets/original/favicon.png' });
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
      const me = await api('/api/bot/auth/me');
      st.user = me.user;
      await loadChat();
    } catch {
      st.access = ''; st.refresh = '';
      localStorage.removeItem('fr_bot_access'); localStorage.removeItem('fr_bot_refresh');
      render();
    }
  }

  setInterval(() => { if (st.user) loadChat(true).catch(() => {}); }, 5000);

  function render() {
    if (!st.user) {
      app.innerHTML = `<div class="auth-wrap"><div class="auth-card">
        <div class="auth-head"><img src="/force-racing-logo-white-1x1.png" alt="FR"><div><strong>Force Racing Bot</strong><div style="font-size:.8rem;color:var(--mu)">Confidential Team Dispatch</div></div></div>
        <div style="display:flex;gap:8px;margin-bottom:14px">
          <button class="btn" id="m-login" style="flex:1">Login</button>
          <button class="btn" id="m-signup" style="flex:1">Sign Up</button>
        </div>
        <form id="auth-f">
          ${st.mode === 'signup' ? '<div class="field"><input name="display_name" placeholder="Display Name" required></div><div class="field"><input name="username" placeholder="Username (e.g. jeevan)" required></div>' : ''}
          <div class="field"><input name="email" type="email" placeholder="Email" required></div>
          <div class="field"><input name="password" type="password" placeholder="Password" required></div>
          ${st.err ? `<div class="err">${esc(st.err)}</div>` : ''}
          <button class="btn pri" type="submit">${st.mode === 'login' ? 'Sign In' : 'Create Account'}</button>
        </form>
        <button class="btn" id="guest-btn" style="width:100%;margin-top:10px">Continue as Guest</button>
      </div></div>`;
      document.getElementById('m-login').onclick = () => { st.mode = 'login'; st.err = ''; render(); };
      document.getElementById('m-signup').onclick = () => { st.mode = 'signup'; st.err = ''; render(); };
      document.getElementById('guest-btn').onclick = async () => {
        try {
          const d = await api('/api/bot/auth/guest', { method: 'POST', body: '{}' });
          st.access = d.access_token; st.refresh = d.refresh_token; st.user = d.user;
          localStorage.setItem('fr_bot_access', st.access); localStorage.setItem('fr_bot_refresh', st.refresh);
          await loadChat();
        } catch (e) { st.err = e.message; render(); }
      };
      document.getElementById('auth-f').onsubmit = async (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.target));
        try {
          const d = await api('/api/bot/auth/' + st.mode, { method: 'POST', body: JSON.stringify(fd) });
          st.access = d.access_token; st.refresh = d.refresh_token; st.user = d.user; st.err = '';
          localStorage.setItem('fr_bot_access', st.access); localStorage.setItem('fr_bot_refresh', st.refresh);
          await loadChat();
        } catch (err) { st.err = err.message; render(); }
      };
      return;
    }

    const rkb = st.messages.slice().reverse().find(m => m.reply_keyboard)?.reply_keyboard || [];
    app.innerHTML = `<div class="shell">
      <aside class="side ${st.sideMobile ? '' : 'hide-m'}">
        <div class="side-top">
          <strong>@${esc(st.user.username)} (${esc(st.user.role)})</strong>
          <button class="btn" id="new-th" title="New Topic">+</button>
        </div>
        <div class="threads">${st.threads.map(t => `<button class="th ${t.id === st.thread?.id ? 'act' : ''}" data-tid="${t.id}"><strong>${esc(t.title)}</strong></button>`).join('')}</div>
        <div style="padding:12px;border-top:1px solid var(--bd);display:flex;flex-wrap:wrap;gap:6px">
          <button class="btn" id="notif-btn">Alerts</button>
          <button class="btn" id="theme-btn">Theme</button>
          <button class="btn" id="prof-btn">Account</button>
          ${st.user.role === 'admin' ? '<button class="btn" id="adm-btn">Admin</button>' : ''}
          <button class="btn" id="out-btn">Logout</button>
        </div>
      </aside>
      <section class="main ${st.sideMobile ? 'hide-m' : ''}">
        <div class="topbar">
          <div style="display:flex;align-items:center;gap:10px">
            <button class="btn" id="back-m">Menu</button>
            <strong>${esc(st.thread?.title || 'Force Racing Bot')}</strong>
          </div>
          <span style="font-size:.8rem;color:var(--mu)">Force Racing Native Bot</span>
        </div>
        <div class="msgs" id="msgs">${st.messages.map(m => `
          <div class="msg ${m.sender}">${md(m.text)}
            ${m.inline_keyboard ? `<div class="ikb">${m.inline_keyboard.flat().map(b => b.url
              ? `<a href="${esc(b.url)}" target="_blank" rel="noopener" class="${b.url.includes('wa.me') || b.url.includes('whatsapp.com') ? 'wa' : ''}">${esc(b.text)}</a>`
              : `<button type="button" data-cb="${esc(b.callback_data)}" data-mid="${m.id}">${esc(b.text)}</button>`
            ).join('')}</div>` : ''}
            <div class="msg-meta">${new Date(m.created_at * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} ${m.sender === 'user' ? '✓✓' : ''}</div>
          </div>`).join('')}
        </div>
        ${rkb.length ? `<div class="rkb">${rkb.flat().map(c => `<button type="button" data-cmd="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
        <form class="comp" id="comp-f">
          <div class="slash" id="slash" hidden></div>
          <input id="msg-in" placeholder="Message or /command..." autocomplete="off">
          <button class="btn" type="submit">Send</button>
        </form>
      </section>
    </div>${renderModal()}`;

    const box = document.getElementById('msgs');
    if (box) box.scrollTop = box.scrollHeight;

    document.getElementById('back-m').onclick = () => { st.sideMobile = !st.sideMobile; render(); };
    document.getElementById('theme-btn').onclick = () => {
      const root = document.documentElement;
      root.setAttribute('data-theme', root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
    };
    document.getElementById('notif-btn').onclick = async () => {
      if ('Notification' in window) await Notification.requestPermission();
      alert('Notification permission: ' + (Notification?.permission || 'unsupported'));
    };
    document.getElementById('out-btn').onclick = () => {
      st.access = ''; st.refresh = ''; st.user = null;
      localStorage.removeItem('fr_bot_access'); localStorage.removeItem('fr_bot_refresh'); render();
    };
    document.getElementById('new-th').onclick = async () => {
      const title = prompt('Topic title:'); if (!title) return;
      const d = await api('/api/bot/threads', { method: 'POST', body: JSON.stringify({ title }) });
      st.thread = d.thread; st.sideMobile = false; await loadChat();
    };
    document.querySelectorAll('[data-tid]').forEach(b => b.onclick = async () => {
      st.thread = st.threads.find(t => t.id === b.dataset.tid); st.sideMobile = false; await loadChat();
    });
    document.querySelectorAll('[data-cmd]').forEach(b => b.onclick = () => sendMsg(b.dataset.cmd));
    document.querySelectorAll('[data-cb]').forEach(b => b.onclick = async () => {
      await api('/api/bot/callback', { method: 'POST', body: JSON.stringify({ callback_data: b.dataset.cb, message_id: b.dataset.mid }) });
      await loadChat();
    });

    const inp = document.getElementById('msg-in'), slash = document.getElementById('slash');
    inp.oninput = () => {
      const v = inp.value.trim();
      const hits = v.startsWith('/') ? CMDS.filter(c => c.startsWith(v)) : [];
      slash.hidden = !hits.length;
      slash.innerHTML = hits.map(c => `<button type="button" data-pick="${c}">${c}</button>`).join('');
      slash.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { inp.value = b.dataset.pick + ' '; slash.hidden = true; inp.focus(); });
    };
    document.getElementById('comp-f').onsubmit = (e) => { e.preventDefault(); const v = inp.value.trim(); if (v) { inp.value = ''; sendMsg(v); } };
    document.getElementById('prof-btn').onclick = () => { st.modal = 'profile'; render(); };
    const adm = document.getElementById('adm-btn');
    if (adm) adm.onclick = async () => {
      st.adminUsers = (await api('/api/bot/admin/users')).users;
      st.modal = 'admin'; render();
    };
    bindModal();
  }

  async function sendMsg(text) {
    await api('/api/bot/messages', { method: 'POST', body: JSON.stringify({ thread_id: st.thread?.id, text }) });
    await loadChat();
  }

  function renderModal() {
    if (!st.modal) return '';
    if (st.modal === 'profile') {
      return `<div class="modal-bg"><div class="modal"><h3>Account Settings</h3>
        <form id="prof-f">
          <div class="field"><input name="display_name" value="${esc(st.user.display_name)}" required></div>
          <div class="field"><input name="avatar_color" type="color" value="${esc(st.user.avatar_color)}"></div>
          <button class="btn pri" type="submit">Save Profile</button>
        </form>
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:14px">
          <button class="btn" id="exp-btn">Export JSON</button>
          <button class="btn" id="outall-btn">Logout All Devices</button>
          <button class="btn" id="del-btn" style="color:#ff4d6d">Delete Account</button>
          <button class="btn" id="cls-m">Close</button>
        </div></div></div>`;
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

  function bindModal() {
    const cls = document.getElementById('cls-m');
    if (cls) cls.onclick = () => { st.modal = null; render(); };
    const pf = document.getElementById('prof-f');
    if (pf) pf.onsubmit = async (e) => {
      e.preventDefault();
      const d = await api('/api/bot/auth/profile', { method: 'PATCH', body: JSON.stringify(Object.fromEntries(new FormData(e.target))) });
      st.user = d.user; st.modal = null; render();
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
