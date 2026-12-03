import { installAnnotationCapture } from '../src/annotations/capture';
import { createRoot, type Root } from 'react-dom/client';
import { SaulRoot } from '../src/reading/ui/SaulRoot';
import '../assets/design-tokens.css';
import '../assets/primitives.css';
import '../src/reading/ui/reading-overlay.css';

export default defineContentScript({
  matches: ['<all_urls>'],
  cssInjectionMode: 'ui',
  async main(ctx) {
    const disposeAnnotations = installAnnotationCapture();
    ctx.onInvalidated(disposeAnnotations);
    const ui = await createShadowRootUi(ctx, {
      name: 'saul-root',
      position: 'inline',
      anchor: 'body',
      append: 'last',
      onMount: (container: HTMLElement) => {
        const root = createRoot(container);
        root.render(<SaulRoot isContextValid={() => ctx.isValid} />);
        return root;
      },
      onRemove: (root: Root | undefined) => {
        root?.unmount();
      },
    });

    ui.mount();
  },
});
