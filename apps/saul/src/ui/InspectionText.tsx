import { CopyButton } from './CopyButton';
import { useMemo, useState } from 'react';

const inspectionPageSize = 6_000;
const searchLimit = 256;

// Keep only one bounded page of source text in the DOM, even for very large prompts.
export function textPages(text: string): string[] {
  const pages: string[] = [];
  let offset = 0;
  while (offset < text.length) {
    let end = Math.min(offset + inspectionPageSize, text.length);
    if (end < text.length) {
      const newline = text.lastIndexOf('\n', end - 1);
      if (newline > offset + inspectionPageSize / 2) end = newline + 1;
      else if (/^[\uDC00-\uDFFF]$/.test(text[end]!)) end--;
    }
    pages.push(text.slice(offset, end));
    offset = end;
  }
  return pages;
}
export function InspectionText({ label, text }: { label: string; text: string }) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const pages = useMemo(() => textPages(text), [text]);
  const search = useMemo(
    () => (query ? new RegExp(query.replace(/[.*+?^${()|[\]\\]/g, '\\$&'), 'iu') : null),
    [query],
  );
  const results = useMemo(
    () =>
      pages.flatMap((part, index) => {
        if (!search || search.test(part)) return [index];
        // Only matches beginning on this page belong here.
        const next = pages[index + 1];
        return next && search.test(part + next.slice(0, query.length - 1)) ? [index] : [];
      }),
    [pages, search, query],
  );
  const current = Math.min(page, Math.max(0, results.length - 1));
  const index = results[current];
  const section = index === undefined ? '' : pages[index]!;
  const part =
    index !== undefined && search && !search.test(section)
      ? section.slice(-searchLimit).replace(/^[\uDC00-\uDFFF]/, '') +
        (pages[index + 1] ?? '').slice(0, searchLimit).replace(/[\uD800-\uDBFF]$/, '')
      : section;
  const marked = useMemo(() => {
    if (!search) return part;
    const pieces: React.ReactNode[] = [];
    let offset = 0;
    // Match the original string. Lowercasing can change the length before a match.
    for (const match of part.matchAll(new RegExp(search.source, 'giu'))) {
      pieces.push(part.slice(offset, match.index), <mark key={match.index}>{match[0]}</mark>);
      offset = match.index + match[0].length;
    }
    pieces.push(part.slice(offset));
    return pieces;
  }, [part, search]);
  return (
    <section className="saul-inspection-block" aria-label={label}>
      <div className="saul-inspection-heading">
        <strong>{label}</strong>
        <CopyButton text={text} label={`Copy ${label}`} />
      </div>
      {pages.length > 1 && (
        <>
          <p className="saul-inspection-note">
            {text.length.toLocaleString()} characters · Copy includes all text
          </p>
          <label className="saul-inspection-search">
            Search {label}
            <input
              type="search"
              value={query}
              maxLength={searchLimit}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(0);
              }}
            />
          </label>
          <div className="saul-inspection-pages">
            <button type="button" disabled={!current} onClick={() => setPage(current - 1)}>
              Previous
            </button>
            <span aria-live="polite">
              {results.length
                ? `Section ${results[current]! + 1} of ${pages.length}${query ? ` · match ${current + 1} of ${results.length}` : ''}`
                : 'No matches'}
            </span>
            <button
              type="button"
              disabled={current + 1 >= results.length}
              onClick={() => setPage(current + 1)}
            >
              Next
            </button>
          </div>
        </>
      )}
      {text ? (
        <pre tabIndex={0} aria-label={`${label} text`}>
          {index === undefined ? 'No matching text.' : marked}
        </pre>
      ) : (
        <p className="saul-inspection-note">No text recorded.</p>
      )}
    </section>
  );
}
