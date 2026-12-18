/** Sentences for the changes between two versions of a design (see diffDesigns). */
export const ChangeText = {
  bodyChanged: (what: string) => `Email settings changed: ${what}`,
  themeChanged: () => 'Theme changed',
  rowAdded: (row: number, blocks: number) => `Row ${row} added${blocks ? ` (${blocks} block${blocks > 1 ? 's' : ''})` : ''}`,
  rowMoved: (from: number, to: number) => `Row moved from position ${from} to ${to}`,
  rowChanged: (row: number, what: string) => `Row ${row} settings changed: ${what}`,
  rowRemoved: (row: number) => `Row ${row} removed`,
  blockAdded: (block: string, row: number) => `${block} added in row ${row}`,
  blockMoved: (block: string, row: number) => `${block} moved to row ${row}`,
  blockChanged: (what: string, row: number) => `${what} changed in row ${row}`,
  blockRemoved: (block: string, row: number) => `${block} removed from row ${row}`,
  groupsChanged: (count: number) => (count === 1 ? 'A repeating group changed' : `${count} repeating groups changed`),
} as const;
