/**
 * Keyboard focus helpers for the canvas. A block that gets focus from the
 * keyboard is selected without entering text editing; Enter starts editing,
 * Escape leaves it, and arrow keys move between blocks.
 */
export const focusIntent = { keyboard: false };

/** Every focusable block on the canvas, in reading order. */
export function canvasBlocks(from: Element): HTMLElement[] {
  const root = from.closest('.mb-email');
  return root ? [...root.querySelectorAll<HTMLElement>('.mb-block[data-block-id]')].filter((el) => !el.closest('.mb-linked-body')) : [];
}

/** Focus the block with this id once it is on the canvas (after a render). */
export function focusBlock(root: ParentNode | null | undefined, id: string, tries = 5): void {
  const el = root?.querySelector<HTMLElement>(`.mb-block[data-block-id="${CSS.escape(id)}"]`);
  if (el) {
    focusIntent.keyboard = true;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'nearest', behavior: scrollBehavior() });
  } else if (tries > 0) setTimeout(() => focusBlock(root, id, tries - 1), 30);
}

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export const scrollBehavior = (): ScrollBehavior => (reducedMotion() ? 'auto' : 'smooth');

const EDITABLE = 'input:not([type=hidden]), textarea, select, [contenteditable=true], [role=combobox]';

/**
 * Focus a settings field by its label once the settings panel shows it
 * (after a selection change or after closing Check). Works for every kind of
 * field, merge-tag fields (contenteditable) included.
 */
export function focusInspectorField(label: string, tries = 20): void {
  const field = [...document.querySelectorAll<HTMLElement>(`.mb-inspector [data-mb-field="${CSS.escape(label)}"]`)].find((f) => !f.closest('.mb-quality'));
  const el = field?.querySelector<HTMLElement>(EDITABLE);
  if (el) {
    el.scrollIntoView({ block: 'center', behavior: scrollBehavior() });
    el.focus({ preventScroll: true });
  } else if (tries > 0) setTimeout(() => focusInspectorField(label, tries - 1), 50);
}

/** Scroll the canvas to a row, column, group or block, by its node id, once it is there. */
export function revealNode(from: Element | null | undefined, id: string, tries = 5): void {
  const root = from?.closest('.mb-editor') ?? document;
  const el = root.querySelector<HTMLElement>(`.mb-canvas [data-node-id="${CSS.escape(id)}"]`);
  if (el) el.scrollIntoView({ block: 'nearest', behavior: scrollBehavior() });
  else if (tries > 0) setTimeout(() => revealNode(from, id, tries - 1), 30);
}
