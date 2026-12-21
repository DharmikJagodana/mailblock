/**
 * The script-tag build: everything a page without a bundler or React needs.
 * React and ReactDOM are bundled in; the renderer and mjml-browser load the
 * first time something renders (preview, checks, history, export).
 */
export { mount } from './index';
export { httpCatalog, cachedComponents, cachedThemes } from '../library';
export { renderEmailLazily as renderEmail } from '../render/lazy';
export { importJson, exportJson } from '../schema/json';
export type { MountedEditor, MountOptions } from "../types/embed";
