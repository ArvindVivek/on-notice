import { describe, expect, it } from 'vitest';
import { adfToText, parseTranscript } from '../../src/jira/segments';
import { adf } from '../fakes';

const doc = (...content: unknown[]) => ({ type: 'doc', version: 1, content });
const p = (...content: unknown[]) => ({ type: 'paragraph', content });
const t = (text: string) => ({ type: 'text', text });

describe('adfToText', () => {
  it('writes one line per paragraph and normalizes whitespace', () => {
    expect(adfToText(adf('  first   line \n\n second\tline'))).toBe('first line\nsecond line');
  });

  it('writes mentions as @Name, with or without the @ in attrs.text', () => {
    expect(adfToText(doc(p(t('ask '), { type: 'mention', attrs: { id: 'a', text: '@Dana' } }, t(' and '), { type: 'mention', attrs: { id: 'b', text: 'Lee' } })))).toBe(
      'ask @Dana and @Lee',
    );
  });

  it('keeps hard breaks, headings, nested lists and code blocks', () => {
    const nested = {
      type: 'bulletList',
      content: [
        {
          type: 'listItem',
          content: [p(t('outer')), { type: 'orderedList', content: [{ type: 'listItem', content: [p(t('inner'))] }] }],
        },
      ],
    };
    expect(
      adfToText(
        doc(
          { type: 'heading', attrs: { level: 1 }, content: [t('Title')] },
          p(t('a'), { type: 'hardBreak' }, t('b')),
          nested,
          { type: 'codeBlock', content: [t('x = 1\ny = 2')] },
        ),
      ),
    ).toBe('Title\na\nb\n- outer\n1. inner\nx = 1\ny = 2');
  });

  it('reads emoji, links, status and blockquotes, and drops media', () => {
    expect(
      adfToText(
        doc(
          p({ type: 'emoji', attrs: { shortName: ':smile:' } }, t(' see '), { type: 'inlineCard', attrs: { url: 'https://x.test/a' } }),
          { type: 'blockquote', content: [p(t('quoted'))] },
          { type: 'mediaSingle', content: [{ type: 'media', attrs: { id: 'm' } }] },
          p({ type: 'status', attrs: { text: 'DONE' } }),
        ),
      ),
    ).toBe(':smile: see https://x.test/a\nquoted\nDONE');
  });

  it('is empty for a missing body', () => {
    expect(adfToText(null)).toBe('');
    expect(adfToText(undefined)).toBe('');
  });
});

describe('parseTranscript', () => {
  it('reads speaker, date and text, and joins continuation lines', () => {
    expect(parseTranscript('Customer, Dec 3: hives\nall over\nAgent, Sept. 14: noted')).toEqual([
      { role: 'customer', month: 12, day: 3, text: 'hives\nall over' },
      { role: 'agent', month: 9, day: 14, text: 'noted' },
    ]);
  });

  it('is null when the first line is not a dated transcript line', () => {
    expect(parseTranscript('Hello\nCustomer, Dec 3: hives')).toBeNull();
  });
});
