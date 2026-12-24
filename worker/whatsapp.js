/**
 * Shared WhatsApp Community & 1-tap applicant welcome link helpers.
 */
export const WHATSAPP_COMMUNITY_URL = 'https://chat.whatsapp.com/LMIlZGkAP4D9Oz36WfA4bn';

export function isRecruitmentSubmission(submission) {
  if (!submission) return false;
  if (submission.type === 'recruitment') return true;
  if (submission.type === 'sponsor' || submission.type === 'donate') return false;
  const ref = String(submission.reference || '');
  if (/^FR-(SPN|CNT)-/i.test(ref) || ref.startsWith('FR26-SIM-')) return false;
  return /^FR-REC-2026-/.test(ref) || /^FR-[A-Z0-9]+-[A-Z0-9]+-[A-Z0-9]+/.test(ref) || ref.startsWith('FR26-REC-');
}

export function parseAnswersObj(answersJson) {
  if (!answersJson) return {};
  try {
    const parsed = typeof answersJson === 'string' ? JSON.parse(answersJson) : answersJson;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function extractTierFromAnswers(answersJson) {
  return String(parseAnswersObj(answersJson).tier || '');
}

export function formatWhatsAppPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.length === 10 ? `91${digits}` : digits;
}

export function buildWhatsAppStatusMessage(record, statusLabel = 'New') {
  const ans = parseAnswersObj(record?.answers_json);
  const name = String(record?.name || '').trim() || 'there';

  if (isRecruitmentSubmission(record)) {
    const role = record.tier || ans.role || ans.tier || 'Engineering Team';
    const frId = record.recInfo?.forceRacingId || ans.forceRacingId || record.reference || 'N/A';
    if (statusLabel === 'Shortlisted') {
      return (
        `Hello ${name},\n\n` +
        `Congratulations from *Force Racing (KITS Warangal)*!\n` +
        `You have been *SHORTLISTED* for the *${role}* division.\n\n` +
        `• *Force Racing ID:* ${frId}\n` +
        `• *Status:* Shortlisted\n` +
        `• *Next Step:* Central Workshop Technical Interview & Orientation\n\n` +
        `*What to Bring:*\n` +
        `1. Updated Resume / CV\n` +
        `2. Portfolio or proof of previous mechanical, fabrication, CAD, or engineering project work\n` +
        `3. Your College ID & Force Racing ID\n\n` +
        `Please check your email for full details and join our *Force Racing WhatsApp Community* for interview slots & live updates:\n${WHATSAPP_COMMUNITY_URL}`
      );
    }
    if (statusLabel === 'Selected') {
      return (
        `Hello ${name},\n\n` +
        `Welcome to *Force Racing (KITS Warangal)*!\n` +
        `We are pleased to inform you that you have been *SELECTED* to join our *${role}* division for the *SUPRA SAEINDIA 2027* campaign.\n\n` +
        `• *Force Racing ID:* ${frId}\n` +
        `• *Status:* Selected\n` +
        `• *Next Step:* Team Induction & Central Workshop Onboarding\n\n` +
        `Please check your email for onboarding instructions and join our *Force Racing WhatsApp Community*:\n${WHATSAPP_COMMUNITY_URL}`
      );
    }
    return (
      `Hello ${name},\n\n` +
      `Greetings from *Force Racing (KITS Warangal)*!\n` +
      `You are invited to the next stage of our *${role}* recruitment.\n\n` +
      `• *Force Racing ID:* ${frId}\n` +
      `• *Next Step:* Central Workshop Technical Interview & Orientation\n\n` +
      `Join our *Force Racing WhatsApp Community* directly for interview slots & live updates:\n${WHATSAPP_COMMUNITY_URL}`
    );
  }
  if (record?.type === 'sponsor' || record?.type === 'donate') {
    const tier = record.tier || ans.tier || 'Championship Partner';
    const org = String(record?.organization || '').trim();
    return (
      `Hello ${name},\n\n` +
      `Thank you${org ? ` and *${org}*` : ''} for sponsoring *Force Racing, KITS Warangal*!\n` +
      `We have received your *${tier}* partnership enquiry for our *SUPRA SAEINDIA 2027* campaign.\n\n` +
      `• *Reference ID:* ${record?.reference || 'N/A'}\n\n` +
      `Our Sponsorship & Corporate Relations lead will share our official partnership dossier and follow up with you shortly.\n\n` +
      `Warm regards,\n*Force Racing, KITS Warangal*`
    );
  }
  return (
    `Hello ${name},\n\n` +
    `Thank you for contacting *Force Racing, KITS Warangal*!\n` +
    `We have received your message and our team will follow up with you shortly.\n\n` +
    `• *Reference ID:* ${record?.reference || 'N/A'}\n\n` +
    `Warm regards,\n*Force Racing, KITS Warangal*`
  );
}

export function buildWhatsAppLeadLink(record, statusLabel = 'New') {
  const num = formatWhatsAppPhone(record?.phone);
  if (!num) return '';
  const text = buildWhatsAppStatusMessage(record, statusLabel);
  return `https://wa.me/${num}?text=${encodeURIComponent(text)}`;
}
