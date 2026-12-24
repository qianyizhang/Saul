import { controlSymbols, type ControlSymbol } from '../../browser/control-symbols';

/** Decorative glyph; its button owns the accessible name and tooltip. */
export function ControlIcon({ symbol }: { symbol: ControlSymbol }) {
  return (
    <span
      aria-hidden="true"
      data-control-icon={symbol}
      style={{ display: 'inline-flex', verticalAlign: 'middle' }}
      dangerouslySetInnerHTML={{ __html: controlSymbols[symbol].svg }}
    />
  );
}
