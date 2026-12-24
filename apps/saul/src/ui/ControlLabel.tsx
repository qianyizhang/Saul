import { controlSymbols, type ControlSymbol } from '../../browser/control-symbols';
import { ControlIcon } from './ControlIcon';

/** Keep the caption in the accessible name when Min Mode shows only the symbol. */
export function ControlLabel({
  symbol,
  label = controlSymbols[symbol].label,
}: {
  symbol: ControlSymbol;
  label?: string;
}) {
  return (
    <span className="control-label" data-control-name={label}>
      <span className="minimum-only">
        <ControlIcon symbol={symbol} />
      </span>
      <span className="control-caption">{label}</span>
    </span>
  );
}
