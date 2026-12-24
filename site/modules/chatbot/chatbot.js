(function() {
  'use strict';

  if (window.__frChatbotLoaded) return;
  window.__frChatbotLoaded = true;

  const CSS_HREF = '/modules/chatbot/chatbot.css';
  const STORAGE_KEY = 'fr_chat_history';

  if (!document.querySelector(`link[href^="${CSS_HREF}"]`)) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = CSS_HREF;
    document.head.appendChild(link);
  }

  const I18N = {
    en: {
      title: 'Force Racing Assistant',
      welcome: 'Welcome to Force Racing. How may I help you today?',
      placeholder: 'Ask about Force Racing...',
      send: 'Send',
      sending: 'Sending...',
      connect: 'Connect with the team',
      faqLabel: 'Quick questions',
      handoffTitle: 'Connect with the Team',
      leadTitle: 'Request a Sponsorship Proposal',
      teamMgrLabel: 'Team Manager',
      namePh: 'Your full name *',
      orgPh: 'Company / Organisation *',
      msgPh: 'How can our team help you? *',
      emailPh: 'Email address *',
      phonePh: 'Phone / WhatsApp *',
      sendBtn: 'Send to Team',
      cancelBtn: 'Cancel',
      faqs: [
        'How can I sponsor Force Racing?',
        'What does each sponsorship tier include?',
        'How do I join the team?',
        'Who is the team manager?',
        'Where is the workshop?',
        'Which competitions do you take part in?'
      ]
    }
  };

  const lang = 'en';

  let history = [];
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || '[]');
    if (Array.isArray(saved)) history = saved.slice(-10);
  } catch {}

  function saveHistory() {
    try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(history.slice(-10))); } catch {}
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatBotHtml(text) {
    let safe = escapeHtml(text);
    safe = safe.replace(/\b(team\.force\.racing\.kitsw@gmail\.com)\b/g, '<a href="mailto:$1">$1</a>');
    safe = safe.replace(/(\+91\s?80083\s?91525)/g, '<a href="tel:+918008391525">$1</a>');
    safe = safe.replace(/(^|\s)(\/(?:support|recruitment|cars|team|contact|alumni|trail|privacy))\b/g, '$1<a href="$2">$2</a>');
    return safe.replace(/\n/g, '<br>');
  }

  // Build DOM
  const launcher = document.createElement('button');
  launcher.className = 'fr-chat-launcher';
  launcher.type = 'button';
  launcher.setAttribute('aria-label', 'Open Force Racing Assistant');
  launcher.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';

  const panel = document.createElement('section');
  panel.className = 'fr-chat-panel';
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Force Racing Assistant');
  panel.innerHTML = `
    <header class="fr-chat-header">
      <div class="fr-chat-title-wrap">
        <span class="fr-chat-dot" aria-hidden="true"></span>
        <h3 class="fr-chat-title">Force Racing Assistant</h3>
      </div>
      <div class="fr-chat-actions">
        <button type="button" class="fr-chat-connect-btn" id="fr-chat-connect"></button>
        <button type="button" class="fr-chat-close" id="fr-chat-close" aria-label="Close chat">&times;</button>
      </div>
    </header>
    <div class="fr-chat-faq">
      <button type="button" class="fr-chat-faq-toggle" id="fr-faq-toggle" aria-expanded="false">
        <span id="fr-faq-label"></span>
        <span aria-hidden="true">▾</span>
      </button>
      <div class="fr-chat-faq-list" id="fr-faq-list" hidden></div>
    </div>
    <div class="fr-chat-messages" id="fr-chat-messages" aria-live="polite"></div>
    <form class="fr-chat-input-row" id="fr-chat-form">
      <input type="text" id="fr-chat-input" maxlength="500" autocomplete="off" />
      <button type="submit" class="fr-chat-send" id="fr-chat-send"></button>
    </form>
  `;

  document.body.appendChild(launcher);
  document.body.appendChild(panel);

  const titleEl = panel.querySelector('.fr-chat-title');
  const msgList = panel.querySelector('#fr-chat-messages');
  const faqList = panel.querySelector('#fr-faq-list');
  const faqToggle = panel.querySelector('#fr-faq-toggle');
  const faqLabel = panel.querySelector('#fr-faq-label');
  const connectBtn = panel.querySelector('#fr-chat-connect');
  const closeBtn = panel.querySelector('#fr-chat-close');
  const form = panel.querySelector('#fr-chat-form');
  const input = panel.querySelector('#fr-chat-input');
  const sendBtn = panel.querySelector('#fr-chat-send');

  let busy = false;

  function closeFaq() {
    faqList.hidden = true;
    faqToggle.setAttribute('aria-expanded', 'false');
  }

  function renderChrome() {
    const t = I18N[lang];
    if (titleEl) titleEl.textContent = t.title;
    input.placeholder = t.placeholder;
    sendBtn.textContent = t.send;
    connectBtn.textContent = t.connect;
    faqLabel.textContent = t.faqLabel;
    faqList.innerHTML = '';
    t.faqs.forEach(q => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'fr-chat-faq-chip';
      btn.textContent = q;
      btn.addEventListener('click', () => {
        closeFaq();
        sendMessage(q);
      });
      faqList.appendChild(btn);
    });
  }

  function appendMessage(role, content, stream = false) {
    const div = document.createElement('div');
    div.className = `fr-chat-msg ${role === 'user' ? 'is-user' : 'is-bot'}`;
    msgList.appendChild(div);

    if (role === 'user') {
      div.textContent = content;
      msgList.scrollTop = msgList.scrollHeight;
      return Promise.resolve();
    }

    if (!stream) {
      div.innerHTML = formatBotHtml(content);
      msgList.scrollTop = msgList.scrollHeight;
      return Promise.resolve();
    }

    return new Promise(resolve => {
      const words = content.split(/(\s+)/);
      let idx = 0;
      let built = '';
      const timer = setInterval(() => {
        built += words[idx++] || '';
        div.innerHTML = formatBotHtml(built);
        msgList.scrollTop = msgList.scrollHeight;
        if (idx >= words.length) {
          clearInterval(timer);
          resolve();
        }
      }, 22);
    });
  }

  function appendQuickReplies() {
    // Quick questions stay collapsed until the user opens the Quick questions menu.
  }

  function showLeadCard(mode) {
    const existing = msgList.querySelector('.fr-chat-card');
    if (existing) existing.remove();

    const t = I18N[lang];
    const card = document.createElement('form');
    card.className = 'fr-chat-card';
    const isHandoff = mode === 'handoff';
    card.innerHTML = `
      <h4>${isHandoff ? t.handoffTitle : t.leadTitle}</h4>
      <p>${t.teamMgrLabel}: <strong>Md. Sohail</strong> · <a href="tel:+918008391525">+91 80083 91525</a><br>Email: <a href="mailto:team.force.racing.kitsw@gmail.com" style="overflow-wrap:anywhere;word-break:break-word;">team.force.racing.kitsw@gmail.com</a></p>
      <input name="name" type="text" placeholder="${t.namePh}" maxlength="100" required />
      <input name="organization" type="text" placeholder="${t.orgPh}" maxlength="160" required />
      ${isHandoff ? `<textarea name="message" rows="2" placeholder="${t.msgPh}" maxlength="2000" required></textarea>` : `<input name="email" type="email" placeholder="${t.emailPh}" maxlength="200" required /><input name="phone" type="tel" placeholder="${t.phonePh}" maxlength="30" required />`}
      <div class="fr-chat-card-actions">
        <button type="submit">${t.sendBtn}</button>
        <button type="button" class="fr-card-cancel">${t.cancelBtn}</button>
      </div>
    `;

    card.querySelector('.fr-card-cancel').addEventListener('click', () => card.remove());
    card.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(card);
      const submitBtn = card.querySelector('button[type="submit"]');
      submitBtn.disabled = true;
      submitBtn.textContent = t.sending;
      try {
        const res = await fetch('/api/chat/lead', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            source: mode,
            name: fd.get('name'),
            organization: fd.get('organization'),
            email: fd.get('email') || '',
            phone: fd.get('phone') || '',
            message: fd.get('message') || ''
          })
        });
        const data = await res.json();
        card.remove();
        if (!res.ok) throw new Error(data.error || 'Could not send.');
        const confirmText = data.message || 'Thank you. Your message has been sent to team.force.racing.kitsw@gmail.com.';
        history.push({ role: 'assistant', content: confirmText });
        saveHistory();
        await appendMessage('assistant', confirmText, true);
      } catch (err) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Send to Team';
        appendMessage('assistant', err.message || 'Unable to send right now. Please email team.force.racing.kitsw@gmail.com.');
      }
    });

    msgList.appendChild(card);
    msgList.scrollTop = msgList.scrollHeight;
  }

  function renderHistory() {
    msgList.innerHTML = '';
    if (!history.length) {
      appendMessage('assistant', I18N[lang].welcome, false);
      appendQuickReplies();
      return;
    }
    history.forEach(m => appendMessage(m.role, m.content, false));
  }

  async function sendMessage(rawText) {
    const text = String(rawText || '').trim();
    if (!text || busy) return;
    if (text.length > 500) {
      appendMessage('assistant', 'Please keep your message under 500 characters.');
      return;
    }

    busy = true;
    sendBtn.disabled = true;
    input.value = '';
    closeFaq();

    history.push({ role: 'user', content: text });
    saveHistory();
    await appendMessage('user', text, false);

    const typing = document.createElement('div');
    typing.className = 'fr-chat-typing';
    typing.innerHTML = '<span></span><span></span><span></span>';
    msgList.appendChild(typing);
    msgList.scrollTop = msgList.scrollHeight;

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: history.slice(-10),
          lang,
          pageUrl: location.pathname
        })
      });
      const data = await res.json();
      typing.remove();
      if (!res.ok) throw new Error(data.error || 'Assistant unavailable.');

      const reply = data.reply;
      history.push({ role: 'assistant', content: reply });
      saveHistory();
      await appendMessage('assistant', reply, true);

      if (/\b(sponsor|sponsorship|tier|proposal|title|platinum|gold|silver|bronze)\b/i.test(text)) {
        showLeadCard('lead');
      }
    } catch (err) {
      typing.remove();
      appendMessage('assistant', err.message || 'I am unable to respond right now. Please contact Md. Sohail at +91 80083 91525 or team.force.racing.kitsw@gmail.com.');
    } finally {
      busy = false;
      sendBtn.disabled = false;
      input.focus();
    }
  }

  launcher.addEventListener('click', () => {
    panel.hidden = !panel.hidden;
    if (!panel.hidden) input.focus();
  });

  closeBtn.addEventListener('click', () => {
    panel.hidden = true;
  });

  connectBtn.addEventListener('click', () => {
    showLeadCard('handoff');
  });

  faqToggle.addEventListener('click', () => {
    const next = !faqList.hidden;
    faqList.hidden = next;
    faqToggle.setAttribute('aria-expanded', String(!next));
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    closeFaq();
    sendMessage(input.value);
  });

  renderChrome();
  renderHistory();
})();
