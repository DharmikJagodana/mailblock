/**
 * mailblocks email design format (schema version 1).
 *
 * A design is a tree: body > rows > columns > blocks. Every node has a stable
 * `id` and a `props` object with its content and style. Blocks may be bound to
 * item data (field and repeater blocks), and rows/blocks may carry a display
 * condition or a "repeat for each" source.
 *
 * The format is plain JSON so it can be stored in any database next to the template,
 * diffed for version history and rendered on the server at send time.
 */

export const SCHEMA_VERSION = 1 as const;
