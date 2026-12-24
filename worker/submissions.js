import { HttpError, now, sha, hmac, equal, stmt, random, string, email, readBody, parseJSON, sameOrigin, rate, local, secretReady, background, json } from './core.js';
import { settings, readiness, campaignState } from './settings.js';
import { deliverDue } from './telegram.js';
import { dispatchToOwnBot } from './bot.js';
import { buildWhatsAppLeadLink } from './whatsapp.js';

function sanitizeSingleLine(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\r\n]+/g, ' ')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/<[^>]*>/g, '')
    .trim();
}

function sanitizeMultiLine(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/<[^>]*>/g, '')
    .trim();
}

export function validateSubmission(data) {
  if (!['contact', 'sponsor', 'donate', 'registration', 'recruitment'].includes(data.type)) throw new HttpError(400, 'Choose a valid submission type.');
  if (data.consent !== true) throw new HttpError(400, 'Consent is required to send this form.');
  if (data.website !== '' && data.website !== undefined) throw new HttpError(400, 'The form could not be accepted.');
  const name = sanitizeSingleLine(string(data.name, 'Name', 100, true));
  if (!name) throw new HttpError(400, 'Name is missing or too long.');
  const address = sanitizeSingleLine(email(data.email));
  const phone = sanitizeSingleLine(string(data.phone, 'Phone', 40, ['registration', 'recruitment'].includes(data.type)));
  if (phone && (!/^[+\d() .-]+$/.test(phone) || phone.replace(/\D/g, '').length < 7 || phone.replace(/\D/g, '').length > 18)) throw new HttpError(400, 'Enter a valid phone number.');
  const orgRequired = ['registration', 'recruitment'].includes(data.type);
  const organization = sanitizeSingleLine(string(data.organization, 'Organisation / college', 160, orgRequired));
  if (orgRequired && !organization) throw new HttpError(400, 'Organisation / college is missing or too long.');
  const tier = sanitizeSingleLine(string(data.tier, 'Tier / Subsystem', 100, false));
  const year = sanitizeSingleLine(string(data.year, 'Year', 32, false));
  const msgRequired = data.type !== 'registration';
  const message = sanitizeMultiLine(string(data.message, 'Message', 4000, msgRequired));
  if (msgRequired && !message) throw new HttpError(400, 'Message is missing or too long.');
  const idempotencyKey = string(data.idempotencyKey, 'Request key', 128, true);
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(idempotencyKey)) throw new HttpError(400, 'Use a valid request key.');
  const turnstileToken = string(data.turnstileToken, 'Security check', 2048);
  const out = { type: data.type, name, email: address, phone, organization, tier, year, message, consent: true, idempotencyKey, turnstileToken };
  if (typeof data.screenshotBase64 === 'string' && data.screenshotBase64) {
    if (!/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(data.screenshotBase64)) {
      throw new HttpError(400, 'Upload a valid PNG, JPG or WebP image.');
    }
    out.screenshotBase64 = data.screenshotBase64;
  }
  return out;
}

async function turnstile(env, request, token) {
  if (local(env, request)) return;
  if (!env.TURNSTILE_SECRET_KEY || !env.TURNSTILE_SITE_KEY) return;
  if (!token) throw new HttpError(400, 'Complete the security check.');
  let response, result;
  try {
    const fetcher = env.__fetch || fetch;
    response = await fetcher('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', body: new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: token, remoteip: request.headers.get('CF-Connecting-IP') || '' }),
      signal: AbortSignal.timeout(10000)
    });
    result = await response.json();
  } catch { throw new HttpError(503, 'The security check is temporarily unavailable. Please retry.'); }
  if (!response.ok || !result.success || result.hostname !== new URL(request.url).hostname) throw new HttpError(400, 'The security check expired or failed. Please try it again.');
}

export async function existing(env, source, key, payloadHash) {
  const row = await stmt(env, 'SELECT id,reference,payload_hash FROM submissions WHERE source=? AND idempotency_key=?', source, key).first();
  if (row && row.payload_hash !== payloadHash) throw new HttpError(409, 'This request key was already used with different details.');
  return row;
}

function parseRecruitmentDetails(record) {
  const org = sanitizeSingleLine(record.organization || '');
  const parts = org.split(/\s*[·|,/\-]+\s*/).map(p => p.trim()).filter(Boolean);
  let rollNo = '';
  let branch = '';
  let year = sanitizeSingleLine(record.year || '');
  for (const p of parts) {
    if (!rollNo && /^[A-Z]?\d{2}[A-Z]{2,4}\d{2,4}$/i.test(p)) { rollNo = p.toUpperCase(); continue; }
    if (!year && /\b(1st|2nd|3rd|4th|y[1-4]|first|second|third|fourth)\b/i.test(p)) { year = p; continue; }
    if (!branch) branch = p;
  }
  if (!rollNo && parts.length) rollNo = parts[0];

  const branchSrc = (branch || rollNo || org).toUpperCase();
  const branchCode =
    branchSrc.includes('MECH') || /\bME\b|\d{2}ME\d/i.test(branchSrc) ? 'ME' :
    branchSrc.includes('CSE') || branchSrc.includes('COMP') ? 'CSE' :
    branchSrc.includes('ECE') || branchSrc.includes('ELECTRON') ? 'ECE' :
    branchSrc.includes('EEE') || branchSrc.includes('ELECTR') ? 'EEE' :
    branchSrc.includes('CIVIL') || /\bCE\b|\d{2}CE\d/i.test(branchSrc) ? 'CE' :
    branchSrc.includes('IT') || branchSrc.includes('INFO') ? 'IT' :
    branchSrc.includes('AI') || branchSrc.includes('DATA') ? 'AI' : 'GEN';

  const yearSrc = (year || org).toLowerCase();
  const yearCode =
    /1st|first|y1|\b1\b/.test(yearSrc) ? 'Y1' :
    /2nd|second|y2|\b2\b/.test(yearSrc) ? 'Y2' :
    /3rd|third|y3|\b3\b/.test(yearSrc) ? 'Y3' :
    /4th|fourth|y4|\b4\b/.test(yearSrc) ? 'Y4' : 'Y0';

  const role = sanitizeSingleLine(record.tier || '');
  const roleLow = role.toLowerCase();
  const deptCode =
    roleLow.includes('aero') ? 'AERO' :
    roleLow.includes('power') || roleLow.includes('engine') || roleLow.includes('drive') ? 'PWR' :
    roleLow.includes('chassis') ? 'CHAS' :
    roleLow.includes('susp') || roleLow.includes('dyn') || roleLow.includes('brake') ? 'DYN' :
    roleLow.includes('elec') || roleLow.includes('telem') || roleLow.includes('daq') ? 'ELEC' :
    roleLow.includes('media') || roleLow.includes('pr') || roleLow.includes('corp') || roleLow.includes('fin') ? 'PR' : 'TEAM';

  return { rollNo: rollNo || org || 'N/A', branch: branch || branchCode, year: year || yearCode, branchYear: `${branchCode}${yearCode}`, deptCode, role: role || 'General' };
}

function buildForceRacingId(record, reference) {
  const info = parseRecruitmentDetails(record);
  let digits = String(record?.phone || '').replace(/\D/g, '');
  if (digits.length < 4) {
    for (const ch of String(reference || '')) {
      if (ch >= '0' && ch <= '9') digits += ch;
    }
  }
  while (digits.length < 4) digits += String(Math.floor(1000 + Math.random() * 9000));
  const num = digits.slice(-4);
  return { ...info, forceRacingId: `FR-${info.branchYear}-${info.deptCode}-${num}` };
}

function escHtml(v) {
  return String(v || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function buildRecruitmentEmailHtml(record, recInfo) {
  const row = (label, val, extraStyle = '') =>
    `<tr><td style="padding:12px 16px 12px 0;border-bottom:1px solid #e6e9ef;width:40%;font:600 14px/1.45 Arial,sans-serif;color:#566074;vertical-align:top;">${escHtml(label)}</td><td style="padding:12px 0;border-bottom:1px solid #e6e9ef;font:15px/1.5 Arial,sans-serif;color:#1b2230;vertical-align:top;${extraStyle}">${escHtml(val)}</td></tr>`;
  return `<!DOCTYPE html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"></head>
<body style="margin:0;padding:0;background:#f2f4f8;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">Application received. Your permanent Force Racing ID is ${escHtml(recInfo.forceRacingId)}.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f4f8;padding:24px 12px;">
<tr><td align="center">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;">
    <tr><td style="background:#090b10;padding:22px 28px;border-bottom:4px solid #d6001c;">
      <table role="presentation" cellpadding="0" cellspacing="0"><tr>
        <td style="padding-right:14px;"><img src="https://force-racing.force-racing.workers.dev/assets/original/favicon.png" width="52" height="52" alt="Force Racing logo" style="display:block;border:0;border-radius:8px;background:#fff;"></td>
        <td>
          <div style="font:700 22px Arial,sans-serif;letter-spacing:1px;color:#ffffff;">FORCE RACING</div>
          <div style="font:13px Arial,sans-serif;letter-spacing:3px;color:#c2c9d6;">KITS WARANGAL</div>
        </td>
      </tr></table>
    </td></tr>
    <tr><td style="padding:32px 28px 8px;">
      <h1 style="margin:0 0 12px;font:700 26px/1.25 Arial,sans-serif;color:#090b10;">Application received</h1>
      <div style="font:16px/1.6 Arial,sans-serif;color:#2b3240;">Dear ${escHtml(record.name)},<br><br>Thank you for applying to join Force Racing. Our recruitment panel has received your application and assigned your permanent Force Racing ID below.</div>
    </td></tr>
    <tr><td style="padding:20px 28px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fff3f4;border:2px solid #d6001c;border-radius:10px;">
        <tr><td align="center" style="padding:18px 12px;">
          <div style="font:700 12px Arial,sans-serif;letter-spacing:2px;color:#d6001c;text-transform:uppercase;">Your Permanent Force Racing ID</div>
          <div style="margin-top:6px;font:700 24px 'Courier New',monospace;letter-spacing:1.5px;color:#090b10;">${escHtml(recInfo.forceRacingId)}</div>
          <div style="margin-top:8px;font:12px Arial,sans-serif;color:#566074;">Submission Reference: ${escHtml(record.reference)}</div>
        </td></tr>
      </table>
    </td></tr>
    <tr><td style="padding:0 28px 28px;">
      <h2 style="margin:8px 0 10px;font:700 18px Arial,sans-serif;color:#090b10;">Application summary</h2>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        ${row('Name', record.name)}
        ${row('Email', record.email)}
        ${row('Phone', record.phone)}
        ${row('Roll number', recInfo.rollNo)}
        ${row('Branch', recInfo.branch)}
        ${row('Year', recInfo.year)}
        ${row('Role / Department', recInfo.role)}
        ${row('Statement / Why join', record.message, 'white-space:pre-wrap;')}
      </table>
      <p style="margin:20px 0 0;font:15px/1.6 Arial,sans-serif;color:#2b3240;">Please keep your permanent Force Racing ID for interviews, workshop access, and all future correspondence.</p>
    </td></tr>
    <tr><td style="background:#f7f8fb;padding:22px 28px;border-top:1px solid #e6e9ef;">
      <div style="font:14px/1.6 Arial,sans-serif;color:#566074;">Central Workshop, Kakatiya Institute of Technology &amp; Science, Warangal – 506015, Telangana, India</div>
      <div style="margin-top:8px;font:12px Arial,sans-serif;color:#8b94a5;">© 2026 Force Racing India.</div>
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;
}

export function buildShortlistedEmailHtml(record, recInfo = {}, statusLabel = 'Shortlisted') {
  const isSelected = String(statusLabel).toLowerCase() === 'selected';
  const badgeText = isSelected ? 'OFFICIAL TEAM SELECTION' : 'RECRUITMENT SHORTLIST';
  const heading = isSelected ? 'Welcome to the Force Racing Family!' : 'Congratulations — You Are Shortlisted!';
  const frId = recInfo?.forceRacingId || record?.reference || 'N/A';
  const role = recInfo?.role || record?.tier || 'Engineering Team';
  const rollNo = recInfo?.rollNo || record?.organization || 'N/A';
  const branch = recInfo?.branch || 'N/A';
  const year = recInfo?.year || 'N/A';
  const intro = isSelected
    ? `Congratulations and <strong>welcome to the Force Racing family!</strong> Following your evaluation, you have been <strong>officially selected</strong> to join <strong>Force Racing</strong>, the Formula Student team of KITS Warangal, in the <strong>${escHtml(role)}</strong> division.`
    : `We are pleased to inform you that your application has been <strong>shortlisted</strong> by the Force Racing recruitment panel for the next stage of selection in the <strong>${escHtml(role)}</strong> division.`;
  const nextStep = isSelected
    ? 'Starting tomorrow, you are warmly invited to attend the Central Workshop and begin working directly with your division. Please join our official Force Racing WhatsApp Community below for daily schedules, coordination, and team updates. We look forward to building and racing together!'
    : 'Our panel will conduct the Central Workshop Technical Interview & Orientation shortly. Please keep your Force Racing ID ready and join the official Force Racing WhatsApp Community below for your interview slot and live updates.';
  const row = (label, val, extraStyle = '') =>
    `<tr><td style="padding:12px 16px 12px 0;border-bottom:1px solid #e6e9ef;width:40%;font:600 14px/1.45 Arial,sans-serif;color:#566074;vertical-align:top;">${escHtml(label)}</td><td style="padding:12px 0;border-bottom:1px solid #e6e9ef;font:15px/1.5 Arial,sans-serif;color:#1b2230;vertical-align:top;${extraStyle}">${escHtml(val)}</td></tr>`;

  return `<!DOCTYPE html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"></head>
<body style="margin:0;padding:0;background:#f2f4f8;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escHtml(heading)} Force Racing ID: ${escHtml(frId)}.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f4f8;padding:24px 12px;">
<tr><td align="center">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;">
    <tr><td style="background:#090b10;padding:22px 28px;border-bottom:4px solid #d6001c;">
      <table role="presentation" cellpadding="0" cellspacing="0"><tr>
        <td style="padding-right:14px;"><img src="https://force-racing.force-racing.workers.dev/assets/original/favicon.png" width="52" height="52" alt="Force Racing logo" style="display:block;border:0;border-radius:8px;background:#fff;"></td>
        <td>
          <div style="font:700 22px Arial,sans-serif;letter-spacing:1px;color:#ffffff;">FORCE RACING</div>
          <div style="font:13px Arial,sans-serif;letter-spacing:3px;color:#c2c9d6;">KITS WARANGAL</div>
        </td>
      </tr></table>
    </td></tr>
    <tr><td style="padding:32px 28px 8px;">
      <div style="display:inline-block;padding:4px 10px;border-radius:99px;background:#fff3f4;border:1px solid #d6001c;font:700 11px Arial,sans-serif;letter-spacing:1.4px;color:#d6001c;margin-bottom:12px;">${badgeText}</div>
      <h1 style="margin:0 0 12px;font:700 25px/1.25 Arial,sans-serif;color:#090b10;">${escHtml(heading)}</h1>
      <div style="font:16px/1.6 Arial,sans-serif;color:#2b3240;">Dear ${escHtml(record?.name || 'Applicant')},<br><br>${intro}</div>
    </td></tr>
    <tr><td style="padding:20px 28px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fff3f4;border:2px solid #d6001c;border-radius:10px;">
        <tr><td align="center" style="padding:18px 12px;">
          <div style="font:700 12px Arial,sans-serif;letter-spacing:2px;color:#d6001c;text-transform:uppercase;">Force Racing ID · ${escHtml(statusLabel)}</div>
          <div style="margin-top:6px;font:700 24px 'Courier New',monospace;letter-spacing:1.5px;color:#090b10;">${escHtml(frId)}</div>
          <div style="margin-top:8px;font:12px Arial,sans-serif;color:#566074;">Submission Reference: ${escHtml(record?.reference || 'N/A')}</div>
        </td></tr>
      </table>
    </td></tr>
    <tr><td style="padding:0 28px 24px;">
      <h2 style="margin:8px 0 10px;font:700 18px Arial,sans-serif;color:#090b10;">Candidate Summary</h2>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        ${row('Name', record?.name || 'N/A')}
        ${row('Role / Division', role)}
        ${row('Roll number', rollNo)}
        ${row('Branch / Year', `${branch}${year && year !== 'N/A' ? ` (${year})` : ''}`)}
        ${record?.message ? row('Submitted Experience / Statement', record.message, 'white-space:pre-wrap;') : ''}
        ${row('Status', statusLabel, 'font-weight:700;color:#d6001c;')}
      </table>
      ${!isSelected ? `
      <div style="margin:20px 0 0;padding:16px 18px;background:#f8fafc;border:1px solid #cbd5e1;border-left:4px solid #090b10;border-radius:8px;">
        <div style="font:700 13px Arial,sans-serif;letter-spacing:1px;color:#090b10;text-transform:uppercase;margin-bottom:8px;">Required Things to Bring for the Interview</div>
        <ul style="margin:0;padding-left:18px;font:14.5px/1.65 Arial,sans-serif;color:#2b3240;">
          <li><strong>Updated Resume / CV:</strong> Bring a printed copy highlighting your academic and technical background.</li>
          <li><strong>Previous Work &amp; Technical Portfolio:</strong> Carry documentation, photos, CAD models, or prototypes of any prior mechanical fabrication, automotive/SAE builds, electronics, or engineering projects you have worked on.</li>
          <li><strong>Identification:</strong> Keep your permanent Force Racing ID (<strong>${escHtml(frId)}</strong>) and College ID card ready for Central Workshop verification.</li>
          <li><strong>Notebook &amp; Pen:</strong> For technical sketches and discussion during the interview.</li>
        </ul>
      </div>` : ''}
      <p style="margin:20px 0 16px;font:15px/1.6 Arial,sans-serif;color:#2b3240;">${nextStep}</p>
      <div style="text-align:center;margin:20px 0 6px;">
        <a href="https://chat.whatsapp.com/LMIlZGkAP4D9Oz36WfA4bn" style="display:inline-block;padding:12px 24px;background:#25d366;color:#050609;text-decoration:none;border-radius:8px;font:700 14px Arial,sans-serif;">Join Force Racing WhatsApp Community</a>
      </div>
      <p style="margin:20px 0 0;font:15px/1.6 Arial,sans-serif;color:#2b3240;">Warm regards,<br><strong>Recruitment &amp; Team Management</strong><br>Force Racing, KITS Warangal</p>
    </td></tr>
    <tr><td style="background:#f7f8fb;padding:22px 28px;border-top:1px solid #e6e9ef;">
      <div style="font:14px/1.6 Arial,sans-serif;color:#566074;">Central Workshop, Kakatiya Institute of Technology &amp; Science, Warangal – 506015, Telangana, India</div>
      <div style="margin-top:8px;font:12px Arial,sans-serif;color:#8b94a5;">© 2026 Force Racing India.</div>
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;
}

function buildSponsorEmailHtml(record) {
  const row = (label, val, extraStyle = '') =>
    `<tr><td style="padding:11px 16px 11px 0;border-bottom:1px solid #e6e9ef;width:40%;font:600 14px/1.45 Arial,sans-serif;color:#566074;vertical-align:top;">${escHtml(label)}</td><td style="padding:11px 0;border-bottom:1px solid #e6e9ef;font:15px/1.5 Arial,sans-serif;color:#1b2230;vertical-align:top;${extraStyle}">${escHtml(val)}</td></tr>`;
  const orgRaw = sanitizeSingleLine(record.organization || '');
  const parts = orgRaw.split(/\s*[·|,/\-]+\s*/).map(p => p.trim()).filter(Boolean);
  const company = parts[0] || orgRaw || 'N/A';
  const designation = parts[1] || '';
  return `<!DOCTYPE html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"></head>
<body style="margin:0;padding:0;background:#f2f4f8;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">Partnership enquiry acknowledged. Reference ID: ${escHtml(record.reference)}.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f4f8;padding:24px 12px;">
<tr><td align="center">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;">
    <tr><td style="background:#090b10;padding:22px 28px;border-bottom:4px solid #d6001c;">
      <table role="presentation" cellpadding="0" cellspacing="0"><tr>
        <td style="padding-right:14px;"><img src="https://force-racing.force-racing.workers.dev/assets/original/favicon.png" width="52" height="52" alt="Force Racing logo" style="display:block;border:0;border-radius:8px;background:#fff;"></td>
        <td>
          <div style="font:700 22px Arial,sans-serif;letter-spacing:1px;color:#ffffff;">FORCE RACING</div>
          <div style="font:13px Arial,sans-serif;letter-spacing:3px;color:#c2c9d6;">KITS WARANGAL</div>
        </td>
      </tr></table>
    </td></tr>
    <tr><td style="padding:32px 28px 8px;">
      <h1 style="margin:0 0 12px;font:700 24px/1.25 Arial,sans-serif;color:#090b10;">Partnership Enquiry Acknowledgement</h1>
      <div style="font:16px/1.65 Arial,sans-serif;color:#2b3240;">Dear ${escHtml(record.name)},<br><br>Thank you for expressing interest in partnering with <strong>Force Racing</strong>, the official Formula Student team of Kakatiya Institute of Technology &amp; Science, Warangal.<br><br>Our Sponsorship &amp; Corporate Relations leadership has logged your enquiry and will follow up shortly with our official partnership dossier and proposed next steps.</div>
    </td></tr>
    <tr><td style="padding:20px 28px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border:1px solid #cbd5e1;border-left:4px solid #d6001c;border-radius:8px;">
        <tr><td style="padding:16px 18px;">
          <div style="font:700 11px Arial,sans-serif;letter-spacing:1.8px;color:#d6001c;text-transform:uppercase;">Enquiry Reference ID</div>
          <div style="margin-top:4px;font:700 22px 'Courier New',monospace;letter-spacing:1.5px;color:#090b10;">${escHtml(record.reference)}</div>
        </td></tr>
      </table>
    </td></tr>
    <tr><td style="padding:0 28px 28px;">
      <h2 style="margin:8px 0 10px;font:700 17px Arial,sans-serif;color:#090b10;">Enquiry Summary</h2>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        ${row('Contact person', record.name)}
        ${row('Company / Organisation', company)}
        ${designation ? row('Designation', designation) : ''}
        ${row('Email', record.email)}
        ${row('Phone', record.phone)}
        ${row('Partnership tier', record.tier || 'General')}
        ${row('Partnership details', record.message, 'white-space:pre-wrap;')}
      </table>
      <p style="margin:20px 0 0;font:15px/1.6 Arial,sans-serif;color:#2b3240;">Please quote your reference ID in any correspondence with our team.<br><br>Warm regards,<br><strong>Sponsorship &amp; Corporate Relations</strong><br>Force Racing, KITS Warangal</p>
    </td></tr>
    <tr><td style="background:#f7f8fb;padding:20px 28px;border-top:1px solid #e6e9ef;">
      <div style="font:13.5px/1.6 Arial,sans-serif;color:#566074;">Central Workshop, Kakatiya Institute of Technology &amp; Science, Warangal – 506015, Telangana, India</div>
      <div style="margin-top:8px;font:12px Arial,sans-serif;color:#8b94a5;">© 2026 Force Racing India.</div>
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;
}

function buildContactEmailHtml(record) {
  const row = (label, val, extraStyle = '') =>
    `<tr><td style="padding:12px 16px 12px 0;border-bottom:1px solid #e6e9ef;width:40%;font:600 14px/1.45 Arial,sans-serif;color:#566074;vertical-align:top;">${escHtml(label)}</td><td style="padding:12px 0;border-bottom:1px solid #e6e9ef;font:15px/1.5 Arial,sans-serif;color:#1b2230;vertical-align:top;${extraStyle}">${escHtml(val)}</td></tr>`;
  return `<!DOCTYPE html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"></head>
<body style="margin:0;padding:0;background:#f2f4f8;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">Message received. Your reference ID is ${escHtml(record.reference)}.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f4f8;padding:24px 12px;">
<tr><td align="center">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;">
    <tr><td style="background:#090b10;padding:22px 28px;border-bottom:4px solid #d6001c;">
      <table role="presentation" cellpadding="0" cellspacing="0"><tr>
        <td style="padding-right:14px;"><img src="https://force-racing.force-racing.workers.dev/assets/original/favicon.png" width="52" height="52" alt="Force Racing logo" style="display:block;border:0;border-radius:8px;background:#fff;"></td>
        <td>
          <div style="font:700 22px Arial,sans-serif;letter-spacing:1px;color:#ffffff;">FORCE RACING</div>
          <div style="font:13px Arial,sans-serif;letter-spacing:3px;color:#c2c9d6;">KITS WARANGAL</div>
        </td>
      </tr></table>
    </td></tr>
    <tr><td style="padding:32px 28px 8px;">
      <h1 style="margin:0 0 12px;font:700 26px/1.25 Arial,sans-serif;color:#090b10;">Message received</h1>
      <div style="font:16px/1.6 Arial,sans-serif;color:#2b3240;">Dear ${escHtml(record.name)},<br><br>Thank you for reaching out to Force Racing. We have received your message and will respond as soon as possible, typically within 2 to 3 working days.</div>
    </td></tr>
    <tr><td style="padding:20px 28px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fff3f4;border:2px solid #d6001c;border-radius:10px;">
        <tr><td align="center" style="padding:18px 12px;">
          <div style="font:700 12px Arial,sans-serif;letter-spacing:2px;color:#d6001c;text-transform:uppercase;">Your reference ID</div>
          <div style="margin-top:6px;font:700 26px 'Courier New',monospace;letter-spacing:2px;color:#090b10;">${escHtml(record.reference)}</div>
        </td></tr>
      </table>
    </td></tr>
    <tr><td style="padding:0 28px 28px;">
      <h2 style="margin:8px 0 10px;font:700 18px Arial,sans-serif;color:#090b10;">Submission summary</h2>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        ${row('Name', record.name)}
        ${row('Email', record.email)}
        ${record.phone ? row('Phone', record.phone) : ''}
        ${(record.organization || record.tier) ? row('Subject', record.organization || record.tier) : ''}
        ${row('Message', record.message, 'white-space:pre-wrap;')}
      </table>
      <p style="margin:20px 0 0;font:15px/1.6 Arial,sans-serif;color:#2b3240;">Please quote your reference ID in any correspondence with us.</p>
    </td></tr>
    <tr><td style="background:#f7f8fb;padding:22px 28px;border-top:1px solid #e6e9ef;">
      <div style="font:14px/1.6 Arial,sans-serif;color:#566074;">Central Workshop, Kakatiya Institute of Technology &amp; Science, Warangal – 506015, Telangana, India</div>
      <div style="margin-top:8px;font:12px Arial,sans-serif;color:#8b94a5;">© 2026 Force Racing India.</div>
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;
}

function sponsorTierCode(tier) {
  const t = String(tier || '').toLowerCase();
  if (t.includes('title')) return 'TITLE';
  if (t.includes('platinum')) return 'PLAT';
  if (t.includes('gold')) return 'GOLD';
  if (t.includes('silver')) return 'SILV';
  if (t.includes('bronze')) return 'BRNZ';
  if (t.includes('tech') || t.includes('in-kind') || t.includes('inkind')) return 'TECH';
  const cleaned = String(tier || '').toUpperCase().replace(/[^A-Z0-9]+/g, '').slice(0, 6);
  return cleaned || 'GEN';
}

function phoneLast3(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length >= 3) return digits.slice(-3);
  return String(Math.floor(100 + Math.random() * 900));
}

export async function store(env, record, payloadHash) {
  const id = crypto.randomUUID(), time = now();
  const tail = random().slice(0, 3).toUpperCase();
  const p3 = phoneLast3(record.phone);
  let reference;
  if (record.type === 'registration') {
    reference = 'FR26-SIM-' + random().slice(0, 8).toUpperCase();
  } else if (record.type === 'recruitment') {
    reference = 'FR-REC-2026-' + random().slice(0, 6).toUpperCase();
  } else if (record.type === 'sponsor' || record.type === 'donate') {
    reference = `FR-SPN-2026-${sponsorTierCode(record.tier)}-${p3}-${tail}`;
  } else if (record.type === 'contact') {
    reference = `FR-CNT-2026-${p3}-${tail}`;
  } else {
    reference = 'FR-' + random().slice(0, 8).toUpperCase();
  }
  const dbType = record.type === 'recruitment' ? 'contact' : record.type;

  const recInfo = record.type === 'recruitment' ? buildForceRacingId(record, reference) : null;
  let answersJson = null;
  if (record.screenshotBase64 || record.tier || recInfo) {
    const existingAnswers = (typeof record.answers === 'object' && record.answers !== null) ? record.answers : {};
    answersJson = JSON.stringify({
      ...existingAnswers,
      screenshotBase64: record.screenshotBase64 || '',
      tier: record.tier || '',
      ...(recInfo ? {
        forceRacingId: recInfo.forceRacingId,
        rollNo: recInfo.rollNo,
        branch: recInfo.branch,
        year: recInfo.year,
        role: recInfo.role
      } : {})
    });
  } else if (record.answers) {
    answersJson = JSON.stringify(record.answers);
  }

  // D1 batch is transactional: either the submission and its outbox both persist, or neither does.
  await env.DB.batch([
    stmt(env, `INSERT INTO submissions(id,reference,source,type,name,email,phone,organization,message,answers_json,consent,external_id,idempotency_key,payload_hash,submitted_at,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING`,
    id, reference, record.source, dbType, record.name || '', record.email || '', record.phone || '', record.organization || '', record.message || '', answersJson,
    record.consent ? 1 : 0, record.externalId || null, record.key, payloadHash, record.submittedAt || new Date().toISOString(), time, time),
    stmt(env, `INSERT INTO notification_jobs(id,submission_id,recipient_id,next_attempt_at,created_at)
      SELECT lower(hex(randomblob(16))),s.id,r.chat_id,?,? FROM submissions s CROSS JOIN recipients r
      WHERE s.id=? AND r.status='approved' ON CONFLICT(submission_id,recipient_id) DO NOTHING`, time, time, id)
  ]);
  const saved = await existing(env, record.source, record.key, payloadHash);
  if (!saved) throw new HttpError(503, 'The submission could not be saved. Please retry with the same request key.');
  return { ...record, ...saved, type: record.type, ...(recInfo ? { recInfo } : {}) };
}

export async function sendViaResend(env, to, subject, html, text) {
  if (!env.RESEND_API_KEY || !to) return false;
  try {
    const fetcher = env.__fetch || fetch;
    const res = await fetcher('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM || 'Force Racing <onboarding@resend.dev>',
        to: [to],
        subject,
        html,
        text
      }),
      signal: AbortSignal.timeout(10000)
    });
    return Boolean(res && res.ok);
  } catch {
    return false;
  }
}

function formatTimestamp12h(val) {
  try {
    const d = val ? new Date(val) : new Date();
    if (Number.isNaN(d.getTime())) return String(val || '');
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    }).format(d).replace(/\b(am|pm)\b/i, m => m.toUpperCase());
  } catch {
    return String(val || new Date().toISOString());
  }
}

export async function forwardToGoogleSheets(env, record) {
  const url = env.GOOGLE_SHEETS_WEBHOOK_URL || 'https://script.google.com/macros/s/AKfycbw-uu5e2HBB68YUcWNzLdClyPEOQQ2ZYLMFxwIrbLwI4KeR4344pSaccMLlqdQIBx_l/exec';
  if (!url) return;
  try {
    const config = await settings(env);
    let eventSheet = 'General_Submissions';
    if (record.type === 'registration') eventSheet = 'F1_Simulator';
    else if (record.type === 'sponsor') eventSheet = 'Sponsorships';
    else if (record.type === 'recruitment') eventSheet = 'Recruitments';
    else if (record.type === 'donate') eventSheet = 'Contributions';
    else if (record.type === 'contact') eventSheet = 'Inquiries';

    const safeOrganization = sanitizeSingleLine(record.organization);
    const safeReference = sanitizeSingleLine(record.reference);
    const recInfo = record.type === 'recruitment' ? (record.recInfo || buildForceRacingId(record, safeReference)) : null;
    const payload = {
      action: 'submit',
      eventSheet,
      type: sanitizeSingleLine(record.type),
      reference: safeReference,
      id: safeReference,
      forceRacingId: recInfo ? recInfo.forceRacingId : '',
      name: sanitizeSingleLine(record.name),
      companyName: safeOrganization,
      rollNumber: recInfo ? recInfo.rollNo : safeOrganization,
      email: sanitizeSingleLine(record.email),
      phone: sanitizeSingleLine(record.phone),
      tier: sanitizeSingleLine(record.tier),
      message: sanitizeMultiLine(record.message),
      screenshotBase64: record.screenshotBase64 || '',
      timestamp: formatTimestamp12h(record.submitted_at),
      sendEmail: true,
      recipientEmail: (record.type === 'recruitment' || record.type === 'sponsor' || record.type === 'donate' || record.type === 'contact')
        ? sanitizeSingleLine(record.email)
        : (sanitizeSingleLine(config.contact?.email) || 'team.force.racing.kitsw@gmail.com'),
      ...(recInfo ? {
        subject: `Application received — ${recInfo.forceRacingId} | Force Racing`,
        htmlBody: buildRecruitmentEmailHtml(record, recInfo)
      } : (record.type === 'sponsor' || record.type === 'donate') ? {
        subject: `Partnership Enquiry Acknowledgement — ${safeReference} | Force Racing`,
        htmlBody: buildSponsorEmailHtml(record)
      } : record.type === 'contact' ? {
        subject: `Message received — ${safeReference} | Force Racing`,
        htmlBody: buildContactEmailHtml(record)
      } : {})
    };

    if (env.RESEND_API_KEY && payload.recipientEmail && payload.htmlBody) {
      const sent = await sendViaResend(
        env,
        payload.recipientEmail,
        payload.subject || 'Force Racing Notification',
        payload.htmlBody,
        payload.message || payload.subject || ''
      );
      if (sent) payload.sendEmail = false;
    }

    const fetcher = env.__fetch || fetch;
    await fetcher(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000)
    });
  } catch (err) {}
}

async function forwardToN8n(env, record) {
  const url = String(env.N8N_WEBHOOK_URL || '').trim();
  if (!url) return;
  try {
    const digits = String(record.phone || '').replace(/\D/g, '');
    const whatsappPhone = digits.length === 10 ? `91${digits}` : digits;
    const headers = { 'Content-Type': 'application/json' };
    if (env.N8N_WEBHOOK_SECRET) headers['X-Force-Webhook-Secret'] = String(env.N8N_WEBHOOK_SECRET);
    const fetcher = env.__fetch || fetch;
    await fetcher(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        event: 'submission.created',
        id: record.id,
        reference: record.reference,
        type: record.type,
        source: record.source || 'website',
        name: record.name || '',
        email: record.email || '',
        phone: record.phone || '',
        whatsappPhone,
        whatsappUrl: buildWhatsAppLeadLink(record),
        organization: record.organization || '',
        tier: record.tier || '',
        year: record.year || '',
        message: record.message || '',
        recInfo: record.recInfo || null,
        createdAt: formatTimestamp12h(record.submitted_at)
      }),
      signal: AbortSignal.timeout(8000)
    });
  } catch {}
}

function receipt(record, ctx, env) {
  background(ctx, deliverDue(env, record.id));
  background(ctx, dispatchToOwnBot(env, record));
  background(ctx, forwardToGoogleSheets(env, record));
  background(ctx, forwardToN8n(env, record));
  const messages = {
    recruitment: 'Transmission sent. Your application has been received.',
    sponsor: 'Transmission sent. Thank you for sponsoring Force Racing.',
    donate: 'Transmission sent. Thank you for supporting Force Racing.',
    contact: 'Transmission sent. Thank you for contacting Force Racing.'
  };
  return json({
    ok: true,
    reference: record.reference,
    ...(record.recInfo?.forceRacingId ? { forceRacingId: record.recInfo.forceRacingId } : {}),
    message: messages[record.type] || 'Registration confirmed. Your official Paddock Pass and QR credential have been generated.'
  }, 201);
}

export async function submit(request, env, ctx) {
  sameOrigin(request);
  await rate(env, request, 'submission', 5, 600);
  const data = validateSubmission(parseJSON(await readBody(request, 2000000)));
  const { turnstileToken, idempotencyKey, ...fields } = data;
  const hash = await sha(JSON.stringify(fields));
  const prior = await existing(env, 'website', idempotencyKey, hash);
  if (prior) return receipt(prior, ctx, env);
  const config = await settings(env), ready = await readiness(env, request);
  if (!config.formsEnabled || !ready.ready) throw new HttpError(503, 'On-site forms are not ready yet. Please use the published contact routes.');
  if (data.type === 'registration' && campaignState(config) !== 'active') throw new HttpError(400, 'Registration for this campaign is closed.');
  await turnstile(env, request, turnstileToken);
  const saved = await store(env, { ...fields, source: 'website', key: idempotencyKey }, hash);
  return receipt(saved, ctx, env);
}

export function validateGoogle(data) {
  const responseId = string(data.responseId, 'Response ID', 200, true);
  if (!/^[A-Za-z0-9_-]{1,200}$/.test(responseId)) throw new HttpError(400, 'Invalid response ID.');
  const submittedAt = string(data.submittedAt, 'Submission timestamp', 40, true);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(submittedAt) || !Number.isFinite(Date.parse(submittedAt)) || Date.parse(submittedAt) > Date.now() + 600000) throw new HttpError(400, 'Use a valid submission timestamp with timezone.');
  const respondentEmail = email(data.respondentEmail, false);
  if (!Array.isArray(data.answers) || data.answers.length < 1 || data.answers.length > 40) throw new HttpError(400, 'Provide 1–40 labelled answers.');
  const answers = data.answers.map(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new HttpError(400, 'Each answer needs a question and answer.');
    return { question: string(item.question, 'Question label', 200, true), answer: string(item.answer, 'Answer', 2000) };
  });
  return { responseId, submittedAt: new Date(submittedAt).toISOString(), respondentEmail, answers };
}

export async function googleForm(request, env, ctx) {
  if (!secretReady(env.GOOGLE_FORMS_SECRET)) throw new HttpError(503, 'The Google Forms connector is not configured.');
  await rate(env, request, 'google-forms', 60, 60);
  const raw = await readBody(request, 24000);
  const timestamp = request.headers.get('X-Force-Timestamp') || '';
  const signature = request.headers.get('X-Force-Signature') || '';
  // Timestamp is Unix seconds; allow at most one minute of future clock skew.
  if (!/^\d{10}$/.test(timestamp) || now() - Number(timestamp) > 600 || Number(timestamp) - now() > 60 || !/^[a-f0-9]{64}$/i.test(signature) || !await equal(signature.toLowerCase(), await hmac(env.GOOGLE_FORMS_SECRET, `${timestamp}.${raw}`))) throw new HttpError(401, 'The connector signature is invalid or expired.');
  const data = validateGoogle(parseJSON(raw));
  const hash = await sha(JSON.stringify(data));
  const prior = await existing(env, 'google_form', data.responseId, hash);
  if (prior) return receipt(prior, ctx, env);
  const config = await settings(env);
  if (campaignState(config) !== 'active') throw new HttpError(400, 'Registration for this campaign is closed.');
  // Signed Google submissions bypass browser Turnstile, not the durable outbox.
  // They may be retained while Telegram is temporarily unconfigured; retry sends later.
  const saved = await store(env, { source: 'google_form', type: 'registration', key: data.responseId, externalId: data.responseId,
    email: data.respondentEmail, answers: data.answers, submittedAt: data.submittedAt }, hash);
  return receipt(saved, ctx, env);
}
