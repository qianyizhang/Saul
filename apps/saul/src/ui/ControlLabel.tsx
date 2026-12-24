import { controlSymbols, type ControlSymbol } from '../../browser/control-symbols';
import { ControlIcon } from './ControlIcon';

/** Keep the caption in the accessible name when Min Mode shows only the symbol. */
export function ControlLabel({
  symbol,
  label = controlSymbols[symbol].label,
  short,
  labeled = false,
}: {
  symbol: ControlSymbol;
  label?: string;
  short?: string;
  labeled?: boolean;
}) {
  return (
    <span
      className={labeled ? 'control-label labeled' : 'control-label'}
      data-control-name={labeled ? undefined : label}
    >
      <span className="minimum-only">
        <ControlIcon symbol={symbol} />
      </span>
      {labeled && short ? (
        <>
          <span className="minimum-only" aria-hidden="true">
            {short}
          </span>
          <span className="control-caption standard-only">{label}</span>
        </>
      ) : (
        <span className="control-caption">{label}</span>
      )}
    </span>
  );
}
