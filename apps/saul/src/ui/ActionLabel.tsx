import { ControlLabel } from './ControlLabel';
import type { ControlSymbol } from '../../browser/control-symbols';

/** Short visible wording; the surrounding control retains its complete accessible name. */
export function ActionLabel({
  short,
  full,
  symbol,
  labeled = false,
}: {
  short: string;
  full: string;
  symbol?: ControlSymbol;
  labeled?: boolean;
}) {
  if (symbol)
    return (
      <ControlLabel
        symbol={symbol}
        label={full}
        short={labeled ? short : undefined}
        labeled={labeled}
      />
    );
  return (
    <>
      <span className="minimum-only" aria-hidden="true">
        {short}
      </span>
      <span className="standard-only" aria-hidden="true">
        {full}
      </span>
    </>
  );
}
