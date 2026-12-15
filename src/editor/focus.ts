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
    el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  } else if (tries > 0) setTimeout(() => focusBlock(root, id, tries - 1), 30);
}
