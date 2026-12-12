import type { TagSegment } from './reading.ts';

/** Parse a snapshot of the response, which may end halfway through a term. */
export function parseTerms(input: string): TagSegment[] {
  const result: TagSegment[] = [];
  const opening = /<term\s+note\s*=\s*(?:"([^"]*)(?:"\s*>|"?$)|'([^']*)(?:'\s*>|'?$))/g;
  const text = (value: string) => {
    if (value) result.push({ id: `seg-${result.length}`, type: 'text', text: value });
  };
  let cursor = 0;
  for (let match; (match = opening.exec(input));) {
    text(input.slice(cursor, match.index));
    const start = opening.lastIndex;
    const end = input.indexOf('</term>', start);
    result.push({
      id: `seg-${result.length}`,
      type: 'term',
      note: match[1] ?? match[2] ?? '',
      term: input.slice(start, end < 0 ? undefined : end),
      complete: end >= 0,
    });
    if (end < 0) return result;
    cursor = end + '</term>'.length;
    opening.lastIndex = cursor;
  }
  text(input.slice(cursor));
  return result;
}

export function answerText(segments: TagSegment[]): string {
  return segments.map((s) => (s.type === 'text' ? s.text : s.term)).join('');
}
