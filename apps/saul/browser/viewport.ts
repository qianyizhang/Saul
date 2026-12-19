// Fixed overlays use the layout viewport, excluding document scrollbars.
export function viewportSize() {
  const root = document.compatMode === 'BackCompat' ? document.body : document.documentElement;
  return { width: root.clientWidth, height: root.clientHeight };
}

// The generated design spacing tokens are pixel lengths in every Saul surface.
export function overlaySpacing(element: HTMLElement) {
  const style = getComputedStyle(element);
  return {
    margin: Number.parseFloat(style.getPropertyValue('--design-space-md')),
    gap: Number.parseFloat(style.getPropertyValue('--design-space-sm')),
  };
}

export function fitOverlay(
  element: HTMLElement,
  point: { x: number; y: number },
  margin: number,
  bottom = margin,
) {
  const { width, height } = viewportSize();
  return {
    x: Math.max(margin, Math.min(point.x, width - element.offsetWidth - margin)),
    y: Math.max(margin, Math.min(point.y, height - element.offsetHeight - bottom)),
  };
}
