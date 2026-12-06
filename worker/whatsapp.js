/**
 * Shared WhatsApp Community & 1-tap applicant welcome link helpers.
 */
export const WHATSAPP_COMMUNITY_URL = 'https://chat.whatsapp.com/LMIlZGkAP4D9Oz36WfA4bn';

export function isRecruitmentSubmission(submission) {
  if (!submission) return false;
  if (submission.type === 'recruitment') return true;
  const ref = String(submission.reference || '');
  return /^FR-[A-Z0-9]+-[A-Z0-9]+-[A-Z0-9]+-[A-Z0-9]+$/.test(ref) || ref.startsWith('FR26-REC-');
}

export function extractTierFromAnswers(answersJson) {
  if (!answersJson) return '';
  try {
    const parsed = typeof answersJson === 'string' ? JSON.parse(answersJson) : answersJson;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? String(parsed.tier || '') : '';
  } catch {
    return '';
  }
}

export function buildWhatsAppLeadLink(record) {
  const digits = String(record?.phone || '').replace(/\D/g, '');
  if (!digits) return '';
  const num = digits.length === 10 ? `91${digits}` : digits;
  const tier = record.tier || extractTierFromAnswers(record.answers_json) || 'General';
  const text =
    `Hi ${record.name || ''},\n\n` +
    `Welcome to *Force Racing (KITS Warangal)*!\n` +
    `Your application has been received.\n\n` +
    `• *Official Team ID:* ${record.reference}\n` +
    `• *Subsystem:* ${tier}\n` +
    `• *Next Step:* Central Workshop Technical Interview\n\n` +
    `Join the *Force Racing Community* for live updates:\n${WHATSAPP_COMMUNITY_URL}`;
  return `https://wa.me/${num}?text=${encodeURIComponent(text)}`;
}
