/**
 * The editor without writing React: `mount(el, options)` puts it in an
 * element and returns its methods. React and ReactDOM come from the host's
 * own install here; the script-tag build (dist/browser) bundles them.
 */
import type { EmailEditorHandle } from "../types/editor";
import type { MountedEditor, MountOptions } from "../types/embed";
import { createElement, createRef } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { EmailEditor } from '../editor/EmailEditor';
import { MailblocksError } from '../api/functions';
import { ErrorText } from '../catalog';
import { ErrorCode } from '../types/enums';

export function mount(target: HTMLElement | string, options: MountOptions = {}): MountedEditor {
  const element = typeof target === 'string' ? document.querySelector<HTMLElement>(target) : target;
  if (!element) throw new MailblocksError(ErrorCode.NotFound, ErrorText.noMountTarget(String(target)));
  const root = createRoot(element);
  const ref = createRef<EmailEditorHandle>();
  let props: MountOptions = { ...options };
  // flushSync: the editor is on the page, and its methods ready, when mount() returns.
  const draw = () => flushSync(() => root.render(createElement(EmailEditor, { ...props, ref })));
  draw();

  let alive = true;
  const editor = (): EmailEditorHandle => {
    if (!alive || !ref.current) throw new MailblocksError(ErrorCode.InvalidInput, ErrorText.editorDestroyed());
    return ref.current;
  };
  const methods = Object.keys(ref.current ?? {}).filter((k) => typeof (ref.current as unknown as Record<string, unknown>)[k] === 'function');
  const handle = Object.fromEntries(
    methods.map((k) => [k, (...args: unknown[]) => (editor() as unknown as Record<string, (...a: unknown[]) => unknown>)[k](...args)])
  ) as unknown as MountedEditor;
  return Object.assign(handle, {
    element,
    update(next: Partial<MountOptions>) {
      editor();
      props = { ...props, ...next };
      draw();
    },
    destroy() {
      if (!alive) return;
      alive = false;
      root.unmount();
    },
  });
}

export type { MountedEditor, MountOptions } from "../types/embed";
