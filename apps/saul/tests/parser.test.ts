import { describe, it, expect } from 'vitest';
import { parseTerms } from '../shared/model/tag-stream-parser.ts';

describe('parseTerms', () => {
  it('handles mid-stream incomplete term tag without crashing', () => {
    let raw = 'Model uses ';
    let segments = parseTerms(raw);
    expect(segments).toMatchObject([{ type: 'text', text: 'Model uses ' }]);

    raw += '<term note="A neural net';
    segments = parseTerms(raw);
    expect(segments).toHaveLength(2);
    const seg1 = segments[1];
    if (seg1 && seg1.type === 'term') {
      expect(seg1.note).toBe('A neural net');
      expect(seg1.complete).toBe(false);
    } else {
      throw new Error('Expected term segment');
    }

    raw += 'work layer">trans';
    segments = parseTerms(raw);
    expect(segments).toHaveLength(2);
    const seg2 = segments[1];
    if (seg2 && seg2.type === 'term') {
      expect(seg2.term).toBe('trans');
      expect(seg2.complete).toBe(false);
    } else {
      throw new Error('Expected term segment');
    }

    raw += 'former</term> architecture.';
    segments = parseTerms(raw);
    expect(segments).toHaveLength(3);
    expect(segments[1]).toMatchObject({
      type: 'term',
      term: 'transformer',
      note: 'A neural network layer',
      complete: true,
    });
    expect(segments[2]).toMatchObject({
      type: 'text',
      text: ' architecture.',
    });
  });

  it('keeps literal tags and respects the note delimiter', () => {
    const segments = parseTerms(
      `Use <terminal> and <term note="Newton's x > y">A</term> or <term note='say "hi"'>B</term>.`,
    );
    expect(segments).toMatchObject([
      { text: 'Use <terminal> and ' },
      { term: 'A', note: "Newton's x > y" },
      { text: ' or ' },
      { term: 'B', note: 'say "hi"' },
      { text: '.' },
    ]);
  });

  it('handles multiple terms seamlessly', () => {
    const segments = parseTerms(
      'Use <term note="Key 1">A</term> and <term note="Key 2">B</term> together.',
    );
    expect(segments).toMatchObject([
      { type: 'text', text: 'Use ' },
      { type: 'term', term: 'A', note: 'Key 1', complete: true },
      { type: 'text', text: ' and ' },
      { type: 'term', term: 'B', note: 'Key 2', complete: true },
      { type: 'text', text: ' together.' },
    ]);
  });
});
