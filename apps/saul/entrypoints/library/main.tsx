import { installControlHints } from '../../browser/control-hints';
import { createRoot } from 'react-dom/client';
import { Workspace } from '../../src/app/Workspace';
import '../../src/app/workspace.css';
installControlHints(document);
createRoot(document.getElementById('root')!).render(<Workspace />);
