import { BRAND } from '../brand';
import type { CaseBody, Detail, DetailKey, Segment, Seriousness } from './types';

/**
 * The handoff summary (design 1.3 A): plain text for the pharmacovigilance team.
 * Pure and fixed-template. No AI.
 *
 * Citations: every line that reports something ends with "[KEY, message N, date time]".
 * The title line and the "Prepared by" line are the only lines without one.
 * - N is the 1-based position of the segment when messages are ordered by time.
 * - The signature has no time zone, so every time is shown in UTC and says "UTC".
 * - A line with no single source segment (a missing detail, the rule, the narrative
 *   pointer) cites the segment it is "as of": the last message it looked in, else the latest one.
 */

const DATE_FORMAT = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

const TIME_FORMAT = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

/** Newer ICU versions put a narrow no-break space before am/pm; plain text wants a normal space. */
function plainSpaces(s: string): string {
  return s.replace(/[\u202f\u00a0]/g, ' ');
}

/** "Thu, Dec 3, 2026" in UTC. Falls back to the raw text for an unreadable date. */
export function formatDateUtc(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return plainSpaces(DATE_FORMAT.format(d));
}

/** "10:14 am UTC". Falls back to the raw text for an unreadable date. */
export function formatTimeUtc(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${plainSpaces(TIME_FORMAT.format(d)).toLowerCase()} UTC`;
}

/** "Thu, Dec 3, 2026 10:14 am UTC". */
export function formatDateTimeUtc(iso: string): string {
  return `${formatDateUtc(iso)} ${formatTimeUtc(iso)}`;
}

const SERIOUSNESS_LABEL: Record<Seriousness, string> = {
  death: 'Death',
  'life-threatening': 'Life-threatening',
  hospitalization: 'Hospital stay',
  disability: 'Lasting disability',
  'birth-defect': 'Birth defect',
  'important-medical-event': 'Other important medical event',
  infection: 'Infection',
  disfigurement: 'Significant disfigurement',
};

/** E2B(R3) label and plain name of each of the four details. */
const DETAIL_LABEL: Record<DetailKey, string> = {
  patient: 'Patient (D)',
  reporter: 'Reporter (C.2.r)',
  reaction: 'Reaction (E.i)',
  product: 'Product (G.k)',
};

export function handoffText(body: CaseBody, segments: Segment[], issueKey: string, rule: string): string {
  // Stable sort: equal timestamps keep their given order.
  const ordered = [...segments].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));

  const cite = (segmentId: string | null | undefined): string => {
    const index = segmentId == null ? -1 : ordered.findIndex((s) => s.id === segmentId);
    const segment = index >= 0 ? ordered[index] : ordered[ordered.length - 1];
    const n = index >= 0 ? index + 1 : ordered.length;
    if (!segment) return `[${issueKey}, no messages]`;
    return `[${issueKey}, message ${n}, ${formatDateTimeUtc(segment.createdAt)}]`;
  };

  const detailLine = (key: DetailKey): string => {
    const label = DETAIL_LABEL[key];
    const d: Detail = body.details[key];
    if (d.state === 'found') {
      if (d.source === 'requester') {
        const asker = ordered.find((s) => s.authorRole === 'customer');
        return `${label}: The customer who sent this request. ${cite(d.segmentId ?? asker?.id)}`;
      }
      return `${label}: "${d.quote ?? ''}" ${cite(d.segmentId)}`;
    }
    const lastSearched = d.searchedSegmentIds[d.searchedSegmentIds.length - 1];
    if (d.state === 'confirmed-missing') {
      const who = d.confirmedMissingBy ? ` by ${d.confirmedMissingBy}` : '';
      const when = d.confirmedMissingAt ? ` on ${formatDateTimeUtc(d.confirmedMissingAt)}` : '';
      return `${label}: Confirmed missing${who}${when}. The customer was asked and could not or would not say. ${cite(lastSearched)}`;
    }
    const count = d.searchedSegmentIds.length;
    const looked = count === 1 ? 'Looked in 1 message' : `Looked in ${count} messages`;
    return `${label}: Not found yet. ${looked} and did not find this. ${cite(lastSearched)}`;
  };

  const lines: string[] = [];

  // The one place the regulatory term appears (design 1.2).
  lines.push(`Handoff summary for ${issueKey}: possible side effect (adverse event)`);

  // C.1.4: the receipt date is day zero.
  if (body.dayZero) {
    const at = body.dayZero.at;
    lines.push(
      `Receipt date (C.1.4), day zero: ${formatDateUtc(at)} ${formatTimeUtc(at)} ${cite(body.dayZero.segmentId)}`,
    );
  } else {
    lines.push(`Receipt date (C.1.4), day zero: Not set yet. It starts when all four details are found. ${cite(null)}`);
  }

  lines.push(detailLine('patient'));
  lines.push(detailLine('reporter'));
  lines.push(detailLine('reaction'));
  // Other reactions the model quoted, without repeating the one already shown above.
  const shownQuote = body.details.reaction.quote;
  for (const r of body.reactions) {
    if (r.quote === shownQuote) continue;
    lines.push(`  Also: ${r.term}, "${r.quote}" ${cite(r.segmentId)}`);
  }
  lines.push(detailLine('product'));

  // Seriousness is always a person's decision.
  const ser = body.seriousness;
  const quoteFor = (c: Seriousness) => ser.suggested.find((s) => s.criterion === c);
  if (ser.decided === null) {
    lines.push(`Seriousness: Not decided yet. A person decides. ${cite(null)}`);
  } else {
    const by = ser.decidedBy ? ` by ${ser.decidedBy}` : '';
    const on = ser.decidedAt ? ` on ${formatDateTimeUtc(ser.decidedAt)}` : '';
    if (ser.decided === 'not-serious') {
      lines.push(`Seriousness: Not serious, decided${by}${on}. ${cite(null)}`);
    } else {
      const names = ser.decided.map((c) => SERIOUSNESS_LABEL[c]).join(', ');
      lines.push(`Seriousness: ${names}, decided${by}${on}. ${cite(null)}`);
      for (const c of ser.decided) {
        const hint = quoteFor(c);
        if (hint) lines.push(`  ${SERIOUSNESS_LABEL[c]}: "${hint.quote}" ${cite(hint.segmentId)}`);
      }
    }
  }

  if (body.reporterView) {
    lines.push(
      `Reporter's view (recorded, does not change the case): "${body.reporterView.quote}" ${cite(body.reporterView.segmentId)}`,
    );
  }

  lines.push(`Reporting rule: ${rule} ${cite(null)}`);

  if (body.followUps.length === 0) {
    lines.push(`Follow-ups: None logged. ${cite(null)}`);
  } else {
    for (const f of body.followUps) {
      const asked = f.askedFor.length > 0 ? f.askedFor.join(', ') : 'nothing listed';
      lines.push(`Follow-up: ${formatDateTimeUtc(f.at)} by ${f.byAccountId}, asked for ${asked}. ${cite(f.commentId)}`);
    }
  }

  if (body.confirmedBy) {
    const on = body.confirmedAt ? ` on ${formatDateTimeUtc(body.confirmedAt)}` : '';
    lines.push(`Confirmed by a person: ${body.confirmedBy}${on}. ${cite(null)}`);
  }

  lines.push(`Narrative (H.1): see quotes above. ${cite(null)}`);

  lines.push('');
  lines.push(`Prepared by ${BRAND.name} for review. Not a submission.`);

  return lines.join('\n');
}
