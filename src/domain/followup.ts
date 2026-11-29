import { DETAIL_KEYS } from './types';
import type { CaseBody, DetailKey } from './types';

/**
 * The follow-up draft (design 1.3 A): a fixed, friendly template, not written by AI.
 * It asks only for details that are still "not found yet". It never asks for consent
 * (no rule requires it), never gives medical advice, and always shows the emergency line.
 */

export const EMERGENCY_LINE = 'If this is an emergency, call your local emergency number.';

/** What to ask for each detail, in plain words the customer can answer in one reply. */
const QUESTION: Record<DetailKey, string> = {
  patient: 'Who had the problem: their age, and whether they are male or female.',
  reporter: 'Who is writing to us: your name, and how you know the person (for example, you are the patient, a family member, or their doctor).',
  reaction: 'What happened: the symptoms or problems, and when they started.',
  product: 'Which product it was: the full name, and the lot number on the package if you can find it.',
};

export function draftFollowUp(
  body: CaseBody,
  productWords: string | null,
): { text: string; askedFor: DetailKey[] } {
  const askedFor = DETAIL_KEYS.filter((k) => body.details[k].state === 'not-found-yet');
  const words = productWords?.trim() ? productWords.trim() : null;

  if (askedFor.length === 0) {
    const about = words ? ` about ${words}` : '';
    const text = [
      'Hello,',
      '',
      `Thank you for the details you sent${about}. We have what we need for now.`,
      'If anything else comes to mind, just reply to this message.',
      '',
      EMERGENCY_LINE,
      '',
      'Thank you,',
      'Customer Care',
    ].join('\n');
    return { text, askedFor: [] };
  }

  const about = words ? ` about ${words}` : '';
  const text = [
    'Hello,',
    '',
    `Thank you for telling us${about}. We are sorry you had a problem, and we want to understand what happened.`,
    '',
    'To complete our records, could you tell us:',
    ...askedFor.map((k) => `- ${QUESTION[k]}`),
    '',
    'Please reply with whatever you know. If you do not know something, just tell us.',
    '',
    EMERGENCY_LINE,
    '',
    'Thank you,',
    'Customer Care',
  ].join('\n');

  return { text, askedFor };
}
