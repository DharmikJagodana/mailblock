import type { BlockType } from '../schema/types';

export const BLOCK_META: Record<BlockType, { label: string; icon: string; group: 'content' | 'data' }> = {
  heading: { label: 'Heading', icon: 'H', group: 'content' },
  text: { label: 'Text', icon: '¶', group: 'content' },
  image: { label: 'Image', icon: '🖼', group: 'content' },
  button: { label: 'Button', icon: '▭', group: 'content' },
  divider: { label: 'Divider', icon: '―', group: 'content' },
  spacer: { label: 'Spacer', icon: '↕', group: 'content' },
  social: { label: 'Social', icon: '◎', group: 'content' },
  menu: { label: 'Menu', icon: '☰', group: 'content' },
  video: { label: 'Video', icon: '▶', group: 'content' },
  table: { label: 'Table', icon: '▦', group: 'content' },
  html: { label: 'HTML', icon: '</>', group: 'content' },
  field: { label: 'Data field', icon: '{x}', group: 'data' },
  repeater: { label: 'Repeating table / list', icon: '⟳', group: 'data' },
  timer: { label: 'Countdown', icon: '⏱', group: 'content' },
  custom: { label: 'Custom', icon: '✦', group: 'content' },
};
