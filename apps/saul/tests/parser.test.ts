import { describe, it, expect } from 'vitest';
import { parseTerms } from '../shared/model/tag-stream-parser.ts';

describe('parseTerms', () => {
  it('retains text and partial terms across streaming snapshots', () => {
    const prefix = { type: 'text', text: 'Model uses ' };
    const note = '<term note="A neural network layer">';
    expect(parseTerms('Model uses <term note="A neural net')).toMatchObject([
      prefix,
      { type: 'term', note: 'A neural net', complete: false },
    ]);
    expect(parseTerms('Model uses ' + note + 'trans')).toMatchObject([
      prefix,
      { type: 'term', term: 'trans', complete: false },
    ]);
    expect(parseTerms('Model uses ' + note + 'transformer</term> architecture.')).toMatchObject([
      prefix,
      { type: 'term', term: 'transformer', note: 'A neural network layer', complete: true },
      { type: 'text', text: ' architecture.' },
    ]);
  });

  it('keeps literal tags and respects the note delimiter', () => {
    const segments = parseTerms(
      `Use <terminal> and <term note="Newton's x > y">A</term> or <term note='say "hi"'>B</term>.`,
    );
    expect(segments).toMatchObject([
      { text: 'Use <terminal> and ' },
      { type: 'term', complete: true, term: 'A', note: "Newton's x > y" },
      { text: ' or ' },
      { type: 'term', complete: true, term: 'B', note: 'say "hi"' },
      { text: '.' },
    ]);
  });
});
