/* Public forms: same-origin API with Google Apps Script fallback. No API secrets. */
(() => {
  const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbw-uu5e2HBB68YUcWNzLdClyPEOQQ2ZYLMFxwIrbLwI4KeR4344pSaccMLlqdQIBx_l/exec';
  const forms = [...document.querySelectorAll('[data-form]')];
  const states = new Map(forms.map(form => [form, { enabled: true, busy: false, key: null, token: '', widget: null }]));
  const statusTimers = new WeakMap();

  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  const status = (form, message, state = '', focus = false, autoHideMs = 0) => {
    const el = form.querySelector('.form-status');
    if (!el) return;
    const prevTimer = statusTimers.get(form);
    if (prevTimer) {
      clearTimeout(prevTimer);
      statusTimers.delete(form);
    }
    el.hidden = !message;
    el.innerHTML = message;
    el.dataset.state = state;
    if (focus) el.focus();
    if (autoHideMs > 0) {
      statusTimers.set(form, setTimeout(() => {
        el.replaceChildren();
        el.hidden = true;
        delete el.dataset.state;
        statusTimers.delete(form);
      }, autoHideMs));
    }
  };

  const fields = form => ['name', 'email', 'phone', 'organization', 'year', 'message', 'tier', 'screenshot', 'consent'].map(name => form.elements.namedItem(name));

  function clearErrors(form) {
    fields(form).forEach(field => {
      if (!field) return;
      field.removeAttribute('aria-invalid');
      const hint = document.getElementById(`${field.id}-error`);
      if (hint) {
        hint.hidden = true;
        hint.textContent = '';
      }
    });
    const summary = form.querySelector('.error-summary');
    if (summary) {
      summary.hidden = true;
      summary.replaceChildren();
    }
  }

  function validate(form) {
    clearErrors(form);
    const errors = [];
    const type = form.dataset.form;
    const check = (name, message, invalid) => {
      if (!invalid) return;
      const field = form.elements.namedItem(name);
      if (!field) return;
      field.setAttribute('aria-invalid', 'true');
      const hint = document.getElementById(`${field.id}-error`);
      if (hint) {
        hint.textContent = message;
        hint.hidden = false;
      }
      errors.push({ field, message });
    };
    const value = name => {
      const el = form.elements.namedItem(name);
      return el ? el.value.trim() : '';
    };

    const validPhone = (str) => {
      if (!str || !/^\+?[\d\s().-]+$/.test(str)) return false;
      const digits = str.replace(/\D/g, '');
      return digits.length === 10 || (digits.startsWith('91') && digits.length === 12) || (digits.startsWith('0') && digits.length === 11);
    };

    if (type === 'registration') {
      check('name', 'Enter your full name.', !value('name'));
      check('organization', 'Enter your college, institution or roll number.', !value('organization'));
      check('email', 'Enter a valid email address.', !value('email') || (form.elements.email && form.elements.email.validity.typeMismatch) || value('email').length > 200);
      check('phone', 'Enter your 10-digit mobile number.', !validPhone(value('phone')));
      const fileInput = form.querySelector('input[type=file]');
      check('screenshot', 'Please upload your UPI payment screenshot to register.', !fileInput || !fileInput.files || fileInput.files.length === 0);
      check('consent', 'Please agree to the event registration terms.', form.elements.consent && !form.elements.consent.checked);
    } else if (type === 'recruitment') {
      check('name', 'Enter your full name.', !value('name'));
      check('organization', 'Enter your Roll No and Branch.', !value('organization'));
      if (form.elements.namedItem('year')) check('year', 'Select your current year.', !value('year'));
      check('email', 'Enter a valid email address.', !value('email') || (form.elements.email && form.elements.email.validity.typeMismatch) || value('email').length > 200);
      check('phone', 'Enter your 10-digit mobile number.', !validPhone(value('phone')));
      check('tier', 'Please select your preferred division.', !value('tier'));
      check('message', 'Please describe your skills, tools, or past projects.', !value('message'));
      check('consent', 'Please agree to the candidate evaluation terms.', form.elements.consent && !form.elements.consent.checked);
    } else if (type === 'sponsor') {
      check('name', 'Enter your full name.', !value('name'));
      check('organization', 'Enter your company or organization.', !value('organization'));
      check('email', 'Enter a valid email address.', !value('email') || (form.elements.email && form.elements.email.validity.typeMismatch) || value('email').length > 200);
      check('phone', 'Enter your 10-digit mobile number.', !validPhone(value('phone')));
      check('message', 'Please describe your partnership scope and objectives.', !value('message'));
      check('consent', 'Please agree to the partnership correspondence terms.', form.elements.consent && !form.elements.consent.checked);
    } else {
      check('name', 'Enter your full name.', !value('name'));
      check('email', 'Enter a valid email address.', !value('email') || (form.elements.email && form.elements.email.validity.typeMismatch) || value('email').length > 200);
      check('phone', 'Enter your 10-digit mobile number.', !validPhone(value('phone')));
      check('message', 'Enter a message for the team.', !value('message'));
      check('consent', 'Please agree to the privacy notice to send this request.', form.elements.consent && !form.elements.consent.checked);
    }

    if (!errors.length) return true;
    const summary = form.querySelector('.error-summary');
    if (summary) {
      summary.hidden = true;
      summary.style.display = 'none';
      summary.replaceChildren();
    }
    if (errors[0] && errors[0].field) {
      errors[0].field.focus();
      try { errors[0].field.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch(e) {}
    }
    return false;
  }

  // Pre-enable submit buttons
  forms.forEach(form => {
    const btn = form.querySelector('button[type=submit]');
    if (btn) {
      btn.disabled = false;
      btn.setAttribute('aria-disabled', 'false');
    }
  });

  for (const form of forms) {
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const state = states.get(form);
      if (state.busy) return;
      if (!validate(form)) return;

      if (!state.key) state.key = crypto.randomUUID();
      const payload = Object.fromEntries(
        ['name', 'email', 'phone', 'organization', 'year', 'message', 'website', 'tier']
          .filter(name => form.elements.namedItem(name))
          .map(name => [name, form.elements.namedItem(name).value.trim()])
      );
      if (payload.email) payload.email = payload.email.toLowerCase();
      payload.sendEmail = true;
      Object.assign(payload, { type: form.dataset.form, consent: form.elements.consent ? form.elements.consent.checked : true, idempotencyKey: state.key });
      if (state.token) payload.turnstileToken = state.token;

      // Handle optional screenshot file
      const fileInput = form.querySelector('input[type=file]');
      if (fileInput && fileInput.files && fileInput.files[0]) {
        try {
          const file = fileInput.files[0];
          payload.screenshotBase64 = await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.readAsDataURL(file);
          });
        } catch (e) {}
      }

      state.busy = true;
      const button = form.querySelector('button[type=submit]');
      const originalLabel = button.innerHTML;
      button.disabled = true; button.setAttribute('aria-busy', 'true'); button.textContent = 'Transmitting…';
      form.setAttribute('aria-busy', 'true');
      status(form, 'Transmitting to race control…');

      let successData = null;
      let apiError = '';

      // Try worker API first
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 12000);
        const response = await fetch('/api/submissions', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload), signal: controller.signal, credentials: 'same-origin'
        });
        clearTimeout(timer);
        const data = await response.json().catch(() => null);
        if (response.ok && data && data.ok) {
          successData = data;
        } else if (data && data.ok === false && typeof data.error === 'string' && data.error.trim()) {
          apiError = data.error.trim();
        }
      } catch (err) {}

      // Fallback directly to Google Apps Script only if worker endpoint was unavailable or local preview
      if ((!successData || !successData.ok) && !apiError) {
        try {
          const scriptRes = await fetch(APPS_SCRIPT_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify(payload)
          });
          const resJson = await scriptRes.json();
          if (resJson.status === 'success') {
            successData = { ok: true, reference: resJson.passId || resJson.reference, message: resJson.message, verifyUrl: resJson.verifyUrl, qrUrl: resJson.qrUrl, emailResult: resJson.emailResult };
          } else if (resJson && typeof resJson.error === 'string' && resJson.error.trim()) {
            apiError = resJson.error.trim();
          }
        } catch (errFallback) {}
      }

      state.busy = false; button.disabled = false; button.removeAttribute('aria-busy'); button.innerHTML = originalLabel;
      form.removeAttribute('aria-busy');

      if (successData && (successData.ok || successData.reference)) {
        const ref = successData.reference || successData.passId || 'CONFIRMED';
        const safeRef = escapeHtml(ref);
        const safeEmail = escapeHtml(payload.email);
        const safeMessage = typeof successData.message === 'string' && successData.message.trim() ? escapeHtml(successData.message.trim()) : '';
        form.reset(); clearErrors(form); state.key = null;
        if (form.dataset.form === 'registration') {
          const verifyLink = `verify.html?pass=${encodeURIComponent(ref)}`;
          const emailDispatched = successData && successData.emailResult && successData.emailResult.sent;
          const emailMsg = emailDispatched
            ? `A confirmation email with your scannable QR Pass has been dispatched to <strong>${safeEmail}</strong>.`
            : `A confirmation email has been queued for <strong>${safeEmail}</strong>. Your trackside credential is ready below.`;
          status(form, `<strong>🏁 ON-SPOT REGISTRATION CONFIRMED!</strong><br>Your Official Pilot Pass: <span style="font-family:monospace;font-size:1.3rem;color:#00f0ff;font-weight:900;">${safeRef}</span><br>${emailMsg}<div style="margin-top:12px;"><a class="btn" href="${verifyLink}" style="display:inline-block;background:#00f0ff;color:#000;font-weight:800;padding:10px 18px;border-radius:4px;text-decoration:none;">Open Pass Checker &amp; Trackside Pass &rarr;</a></div>`, 'success', true);
        } else if (form.dataset.form === 'recruitment') {
          status(
            form,
            `<strong>Transmission sent.</strong><br>Reference ID: <strong style="font-family:monospace;font-size:1.05em;letter-spacing:0.06em;">${safeRef}</strong><br><span style="opacity:0.8;font-size:0.9em;">Save this ID for your interview and future correspondence.</span>`,
            'success',
            true
          );
        } else {
          const summaryMsg = safeMessage || (form.dataset.form === 'sponsor' || form.dataset.form === 'donate'
            ? 'Transmission sent. Thank you for sponsoring Force Racing.'
            : 'Transmission sent. Thank you for contacting Force Racing.');
          status(
            form,
            `<strong>${summaryMsg}</strong><br>Reference ID: <strong style="font-family:monospace;font-size:1.05em;letter-spacing:0.06em;">${safeRef}</strong>`,
            'success',
            true
          );
        }
      } else if (apiError) {
        status(form, escapeHtml(apiError), 'error', true);
      } else {
        status(form, 'Submission failed. Please check your network connection or contact team organizers directly at <a href="mailto:team.force.racing.kitsw@gmail.com">team.force.racing.kitsw@gmail.com</a>.', 'error', true);
      }
    });
  }

  window.selectSponsorshipTier = function(tier) {
    const formSection = document.getElementById('sponsor');
    if (formSection) {
      formSection.style.display = '';
      formSection.hidden = false;
      const select = document.getElementById('sponsor-tier');
      if (select) select.value = tier;
      const slug = tier.toLowerCase().includes('title') ? 'title' :
                   tier.toLowerCase().includes('platinum') ? 'platinum' :
                   tier.toLowerCase().includes('gold') ? 'gold' :
                   tier.toLowerCase().includes('silver') ? 'silver' :
                   tier.toLowerCase().includes('bronze') ? 'bronze' : 'custom';
      formSection.dataset.tierTheme = slug;
      const heading = formSection.querySelector('.form-heading h2');
      const eyebrow = formSection.querySelector('.form-heading .eyebrow');
      if (heading && eyebrow) {
        if (slug === 'title') {
          eyebrow.textContent = '👑 VIP Executive Partnership // > ₹2 Lakh';
          heading.innerHTML = 'PARTNER WITH<br><span style="color:#ff1801;text-shadow:0 0 20px rgba(255,24,1,0.6)">TITLE VIP.</span>';
        } else if (slug === 'platinum') {
          eyebrow.textContent = '💎 Premier Platinum Partner // Up to ₹2 Lakh';
          heading.innerHTML = 'PARTNER WITH<br><span style="color:#7dd3fc;text-shadow:0 0 20px rgba(125,211,252,0.5)">PLATINUM TIER.</span>';
        } else if (slug === 'gold') {
          eyebrow.textContent = '🏆 Championship Gold Partner // Up to ₹1.25 Lakh';
          heading.innerHTML = 'PARTNER WITH<br><span style="color:#ffd700;text-shadow:0 0 20px rgba(255,215,0,0.5)">GOLD TIER.</span>';
        } else if (slug === 'silver') {
          eyebrow.textContent = '⚡ Championship Silver Partner // Up to ₹75K';
          heading.innerHTML = 'PARTNER WITH<br><span style="color:#e0e0e0;text-shadow:0 0 20px rgba(220,220,220,0.5)">SILVER TIER.</span>';
        } else if (slug === 'bronze') {
          eyebrow.textContent = '🛡️ Grassroots Patron Partner // Up to ₹35K';
          heading.innerHTML = 'PARTNER WITH<br><span style="color:#cd7f32;text-shadow:0 0 20px rgba(205,127,50,0.5)">BRONZE TIER.</span>';
        } else if (tier.toLowerCase().includes('technical') || tier.toLowerCase().includes('in-kind')) {
          eyebrow.textContent = '⚙️ Technical Collaboration // In-Kind Engineering';
          heading.innerHTML = 'ENGINEER WITH<br><span style="color:#00f0ff;text-shadow:0 0 20px rgba(0,240,255,0.5)">FORCE RACING.</span>';
        } else {
          eyebrow.textContent = 'Partnership Proposal';
          heading.innerHTML = 'PARTNER<br>WITH FORCE.';
        }
      }
      formSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  function getSubsystemSlug(val) {
    const v = String(val || '').toLowerCase();
    if (v.includes('powertrain') || v.includes('drivetrain') || v.includes('engine')) return 'powertrain';
    if (v.includes('suspension')) return 'suspension';
    if (v.includes('chassis')) return 'chassis';
    if (v.includes('steering')) return 'steering';
    if (v.includes('brake')) return 'brakes';
    if (v.includes('electronics') || v.includes('telemetry') || v.includes('daq')) return 'electronics';
    if (v.includes('aero')) return 'aero';
    if (v.includes('pr') || v.includes('media')) return 'pr';
    if (v.includes('recruitment')) return 'recruitment';
    if (v.includes('finance')) return 'finance';
    return '';
  }

  window.selectRecruitmentSubsystem = function(division) {
    const formSection = document.getElementById('recruitment-form');
    if (!formSection) return;
    formSection.style.display = '';
    formSection.hidden = false;
    const select = document.getElementById('recruitment-subsystem');
    if (select && division) {
      const match = [...select.options].find(opt =>
        opt.value === division || getSubsystemSlug(opt.value) === getSubsystemSlug(division)
      );
      if (match) select.value = match.value;
    }
    delete formSection.dataset.subsystemTheme;
    formSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // The proposal form stays closed until the visitor actively selects a tier.
  // (Previously a stale #sponsor hash re-opened it on every reload.)

  function applyCampaign(campaign) {
    if (!campaign || typeof campaign !== 'object') return;
    window.ForceCampaign?.update(campaign);
  }

  async function configure() {
    if (location.protocol === 'file:') return;
    try {
      const response = await fetch('/api/public/config', { headers: { Accept: 'application/json' }, credentials: 'same-origin' });
      if (!response.ok) return;
      const config = await response.json();
      applyCampaign(config.campaign);
    } catch {}
  }

  configure();
})();
