/**
 * The editor's built-in icon set: small inline SVGs drawn on a 24px grid with a
 * 1.75px stroke in currentColor, so they take the colour and size of the text
 * around them (1em, set by --mb-icon-size where needed). Replace any of them with
 * <EmailEditor config={{ icons: { undo: <MyIcon /> } }}>.
 */
import React from 'react';

function svg(name: string, body: React.ReactNode, filled = false): React.ReactElement {
  return (
    <svg
      className={`mb-icon mb-icon-${name}`}
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill={filled ? 'currentColor' : 'none'}
      stroke={filled ? 'none' : 'currentColor'}
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {body}
    </svg>
  );
}

export const SVG_ICONS = {
  heading: svg('heading', <><path d="M6 4v16" /><path d="M18 4v16" /><path d="M6 12h12" /></>),
  text: svg('text', <><path d="M4 6h16" /><path d="M4 10h16" /><path d="M4 14h16" /><path d="M4 18h10" /></>),
  image: svg('image', <><rect x="3" y="4" width="18" height="16" rx="2.5" /><circle cx="9" cy="9.5" r="1.75" /><path d="m21 16-5-5-9 9" /></>),
  button: svg('button', <><rect x="3" y="7" width="18" height="10" rx="3" /><path d="M8 12h8" /></>),
  divider: svg('divider', <><path d="M3 12h18" /><path d="M8 6h8" opacity=".45" /><path d="M8 18h8" opacity=".45" /></>),
  spacer: svg('spacer', <><path d="M12 4v16" /><path d="m8.5 7.5 3.5-3.5 3.5 3.5" /><path d="m8.5 16.5 3.5 3.5 3.5-3.5" /></>),
  social: svg('social', <><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="6" r="2.5" /><circle cx="18" cy="18" r="2.5" /><path d="m8.2 10.8 7.6-3.6" /><path d="m8.2 13.2 7.6 3.6" /></>),
  menu: svg('menu', <><path d="M4 7h16" /><path d="M4 12h16" /><path d="M4 17h16" /></>),
  video: svg('video', <><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="m10 9 5 3-5 3z" /></>),
  table: svg('table', <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 10h18" /><path d="M3 15h18" /><path d="M9 4v16" /></>),
  html: svg('html', <><path d="m8 8-4 4 4 4" /><path d="m16 8 4 4-4 4" /><path d="m13.5 5-3 14" /></>),
  field: svg('field', <><path d="M8 4H7a2 2 0 0 0-2 2v4l-2 2 2 2v4a2 2 0 0 0 2 2h1" /><path d="M16 4h1a2 2 0 0 1 2 2v4l2 2-2 2v4a2 2 0 0 1-2 2h-1" /><path d="m10 10 4 4" /><path d="m14 10-4 4" /></>),
  repeater: svg('repeater', <><path d="M4 9a8 8 0 0 1 14-3l2 2" /><path d="M20 4v4h-4" /><path d="M20 15a8 8 0 0 1-14 3l-2-2" /><path d="M4 20v-4h4" /></>),
  timer: svg('timer', <><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2.5" /><path d="M10 2h4" /></>),
  custom: svg('custom', <><path d="m12 3 2.3 5.7L20 11l-5.7 2.3L12 19l-2.3-5.7L4 11l5.7-2.3z" /></>),
  undo: svg('undo', <><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></>),
  redo: svg('redo', <><path d="m15 14 5-5-5-5" /><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" /></>),
  desktop: svg('desktop', <><rect x="2.5" y="4" width="19" height="12.5" rx="2" /><path d="M8 20.5h8" /><path d="M12 16.5v4" /></>),
  mobile: svg('mobile', <><rect x="6.5" y="2.5" width="11" height="19" rx="2.5" /><path d="M11 18.5h2" /></>),
  customWidth: svg('custom-width', <><path d="M3 12h18" /><path d="m7 8-4 4 4 4" /><path d="m17 8 4 4-4 4" /></>),
  check: svg('check', <><path d="M12 3 4.5 6v5.5c0 4.5 3.2 8.3 7.5 9.5 4.3-1.2 7.5-5 7.5-9.5V6z" /><path d="m9 12 2 2 4-4" /></>),
  preview: svg('preview', <><path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7z" /><circle cx="12" cy="12" r="3" /></>),
  drag: svg('drag', <><circle cx="9" cy="6" r="1.4" /><circle cx="15" cy="6" r="1.4" /><circle cx="9" cy="12" r="1.4" /><circle cx="15" cy="12" r="1.4" /><circle cx="9" cy="18" r="1.4" /><circle cx="15" cy="18" r="1.4" /></>, true),
  move: svg('move', <><path d="M12 3v18" /><path d="M3 12h18" /><path d="m9.5 5.5 2.5-2.5 2.5 2.5" /><path d="m9.5 18.5 2.5 2.5 2.5-2.5" /><path d="m5.5 9.5-2.5 2.5 2.5 2.5" /><path d="m18.5 9.5 2.5 2.5-2.5 2.5" /></>),
  moveUp: svg('move-up', <><path d="M12 19V5" /><path d="m6 11 6-6 6 6" /></>),
  moveDown: svg('move-down', <><path d="M12 5v14" /><path d="m18 13-6 6-6-6" /></>),
  duplicate: svg('duplicate', <><rect x="8" y="8" width="12" height="12" rx="2.5" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>),
  delete: svg('delete', <><path d="M4 7h16" /><path d="M10 11v6" /><path d="M14 11v6" /><path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12" /><path d="M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7" /></>),
  saveRow: svg('save-row', <><path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" /></>),
  lock: svg('lock', <><rect x="4.5" y="10.5" width="15" height="10" rx="2.5" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></>),
  linked: svg('linked', <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>),
  group: svg('group', <><rect x="3" y="3" width="18" height="7" rx="2" /><rect x="3" y="14" width="18" height="7" rx="2" /></>),
  expand: svg('expand', <path d="m9 6 6 6-6 6" />),
  collapse: svg('collapse', <path d="m6 9 6 6 6-6" />),
  data: svg('data', <><ellipse cx="12" cy="6" rx="7.5" ry="3" /><path d="M4.5 6v6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V6" /><path d="M4.5 12v6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-6" /></>),
  blocks: svg('blocks', <><rect x="3.5" y="3.5" width="7" height="7" rx="1.75" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.75" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.75" /><path d="M17 14v6" /><path d="M14 17h6" /></>),
  settings: svg('settings', <><path d="M4 6h9" /><path d="M17 6h3" /><circle cx="15" cy="6" r="2" /><path d="M4 12h3" /><path d="M11 12h9" /><circle cx="9" cy="12" r="2" /><path d="M4 18h11" /><path d="M19 18h1" /><circle cx="17" cy="18" r="2" /></>),
  error: svg('error', <><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5" /><path d="M12 16.5h.01" /></>),
  warning: svg('warning', <><path d="M10.3 4.2 2.6 18a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z" /><path d="M12 9.5v4" /><path d="M12 17h.01" /></>),
  info: svg('info', <><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5" /><path d="M12 7.5h.01" /></>),
  keyboard: svg('keyboard', <><rect x="3" y="6" width="18" height="12" rx="2" /><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10" /></>),
  history: svg('history', <><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 4v4h4" /><path d="M12 8v4l3 2" /></>),
  search: svg('search', <><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>),
  globe: svg('globe', <><circle cx="12" cy="12" r="9" /><path d="M3 12h18" /><path d="M12 3a14 14 0 0 1 0 18" /><path d="M12 3a14 14 0 0 0 0 18" /></>),
  dataContract: svg('dataContract', <><ellipse cx="12" cy="6" rx="7" ry="3" /><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6" /><path d="M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6" /></>),
  more: svg('more', <><circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" /><circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none" /></>),
  chevronDown: svg('chevronDown', <path d="m7 10 5 5 5-5" />),
  sampleData: svg('sampleData', <><path d="M8 4H7a2 2 0 0 0-2 2v3.5L3.5 12 5 14.5V18a2 2 0 0 0 2 2h1" /><path d="M16 4h1a2 2 0 0 1 2 2v3.5l1.5 2.5-1.5 2.5V18a2 2 0 0 1-2 2h-1" /><circle cx="12" cy="12" r="1.6" /></>),
  close: svg('close', <><path d="M6 6l12 12" /><path d="M18 6 6 18" /></>),
  fullscreen: svg('fullscreen', <><path d="M15 3h6v6" /><path d="M9 21H3v-6" /><path d="m21 3-7 7" /><path d="m3 21 7-7" /></>),
  plus: svg('plus', <><path d="M12 5v14" /><path d="M5 12h14" /></>),
  minus: svg('minus', <path d="M5 12h14" />),
  link: svg('link', <><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" /><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" /></>),
  clearFormat: svg('clearFormat', <><path d="M4 7V5h16v2" /><path d="M10 5 7 19" /><path d="M14 5l-1.2 5.5" /><path d="m15 15 6 6" /><path d="m21 15-6 6" /></>),
  repeat: svg('repeat', <><path d="m17 2 4 4-4 4" /><path d="M3 11v-1a4 4 0 0 1 4-4h14" /><path d="m7 22-4-4 4-4" /><path d="M21 13v1a4 4 0 0 1-4 4H3" /></>),
  row: svg('row', <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M12 5v14" /></>),
  alignLeft: svg('alignLeft', <><path d="M4 6h16" /><path d="M4 12h10" /><path d="M4 18h13" /></>),
  alignCenter: svg('alignCenter', <><path d="M4 6h16" /><path d="M7 12h10" /><path d="M5.5 18h13" /></>),
  alignRight: svg('alignRight', <><path d="M4 6h16" /><path d="M10 12h10" /><path d="M7 18h13" /></>),
  alignJustify: svg('alignJustify', <><path d="M4 6h16" /><path d="M4 12h16" /><path d="M4 18h16" /></>),
} as const;
