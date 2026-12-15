import { BLOCK_NAMES } from '../text';
import type { BlockType } from '../schema/types';

export const BLOCK_META: Record<BlockType, { label: string; icon: string; group: 'content' | 'data' }> = {
  heading: { label: BLOCK_NAMES.heading, icon: 'H', group: 'content' },
  text: { label: BLOCK_NAMES.text, icon: '¶', group: 'content' },
  image: { label: BLOCK_NAMES.image, icon: '🖼', group: 'content' },
  button: { label: BLOCK_NAMES.button, icon: '▭', group: 'content' },
  divider: { label: BLOCK_NAMES.divider, icon: '―', group: 'content' },
  spacer: { label: BLOCK_NAMES.spacer, icon: '↕', group: 'content' },
  social: { label: BLOCK_NAMES.social, icon: '◎', group: 'content' },
  menu: { label: BLOCK_NAMES.menu, icon: '☰', group: 'content' },
  video: { label: BLOCK_NAMES.video, icon: '▶', group: 'content' },
  table: { label: BLOCK_NAMES.table, icon: '▦', group: 'content' },
  html: { label: BLOCK_NAMES.html, icon: '</>', group: 'content' },
  field: { label: BLOCK_NAMES.field, icon: '{x}', group: 'data' },
  repeater: { label: BLOCK_NAMES.repeater, icon: '⟳', group: 'data' },
  timer: { label: BLOCK_NAMES.timer, icon: '⏱', group: 'content' },
  custom: { label: BLOCK_NAMES.custom, icon: '✦', group: 'content' },
};
