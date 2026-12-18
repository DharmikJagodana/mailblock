import type { BlockType } from "../types/enums";
import { BLOCK_NAMES } from '../text';
import { BlockGroup } from '../types/enums';

export const BLOCK_META: Record<BlockType, { label: string; icon: string; group: BlockGroup }> = {
  heading: { label: BLOCK_NAMES.heading, icon: 'H', group: BlockGroup.Content },
  text: { label: BLOCK_NAMES.text, icon: '¶', group: BlockGroup.Content },
  image: { label: BLOCK_NAMES.image, icon: '🖼', group: BlockGroup.Content },
  button: { label: BLOCK_NAMES.button, icon: '▭', group: BlockGroup.Content },
  divider: { label: BLOCK_NAMES.divider, icon: '―', group: BlockGroup.Content },
  spacer: { label: BLOCK_NAMES.spacer, icon: '↕', group: BlockGroup.Content },
  social: { label: BLOCK_NAMES.social, icon: '◎', group: BlockGroup.Content },
  menu: { label: BLOCK_NAMES.menu, icon: '☰', group: BlockGroup.Content },
  video: { label: BLOCK_NAMES.video, icon: '▶', group: BlockGroup.Content },
  table: { label: BLOCK_NAMES.table, icon: '▦', group: BlockGroup.Content },
  html: { label: BLOCK_NAMES.html, icon: '</>', group: BlockGroup.Content },
  field: { label: BLOCK_NAMES.field, icon: '{x}', group: BlockGroup.Data },
  repeater: { label: BLOCK_NAMES.repeater, icon: '⟳', group: BlockGroup.Data },
  timer: { label: BLOCK_NAMES.timer, icon: '⏱', group: BlockGroup.Content },
  custom: { label: BLOCK_NAMES.custom, icon: '✦', group: BlockGroup.Content },
};
