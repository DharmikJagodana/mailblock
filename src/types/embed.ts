import type { EmailEditorHandle, EmailEditorProps } from './editor';

/** What `mount()` takes: the editor's props, as a plain object. */
export type MountOptions = EmailEditorProps;

/**
 * The editor `mount()` put on the page. It has every method of the React
 * ref (`getDesign`, `save`, `exportHtml`…), plus `update` and `destroy`.
 */
export interface MountedEditor extends EmailEditorHandle {
  /** Change some options. The others keep their values. A new `defaultValue` is ignored unless `designKey` changes too. */
  update(options: Partial<MountOptions>): void;
  /** Remove the editor from the page. Calling a method afterwards throws. */
  destroy(): void;
  /** The element the editor was mounted in. */
  readonly element: HTMLElement;
}
