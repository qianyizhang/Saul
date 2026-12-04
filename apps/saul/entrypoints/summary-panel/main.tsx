import { ConfirmationProvider } from '../../src/ui/ConfirmationProvider';
import { createRoot } from 'react-dom/client';
import { SummaryPanel } from '../../src/app/SummaryPanel';
import '../../src/app/workspace.css';
createRoot(document.getElementById('root')!).render(
  <ConfirmationProvider>
    <SummaryPanel />
  </ConfirmationProvider>,
);
