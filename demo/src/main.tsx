import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../src/editor/styles.css';
import './styles.css';
import { openLocalDb, type LocalDb } from './db';
import { FEATURES } from './features';
import { seed } from './seed';
import { sqliteLibrary, type Library } from './store';
import { FeaturePage, TemplatePage } from './Studio';
import { TemplatesPage } from './Templates';
import { Logo, Toast } from './ui';

const DOCS = import.meta.env.VITE_DOCS_URL ?? '../';
const route = () => location.hash.replace(/^#/, '') || '/';

function useRoute() {
  const [path, setPath] = useState(route);
  useEffect(() => {
    const on = () => {
      setPath(route());
      scrollTo(0, 0);
    };
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return path;
}

function FeaturesPage() {
  return (
    <main className="d-page">
      <section className="d-intro">
        <div>
          <p className="d-eyebrow">Feature demos</p>
          <h1>See one feature at a time</h1>
          <p className="d-lead">Each demo opens the editor on an email built to show one thing, with notes on what to try. Like one? Save it to your templates and keep it.</p>
        </div>
      </section>
      <ul className="d-features">
        {FEATURES.map((f, i) => (
          <li key={f.slug}>
            <a href={`#/features/${f.slug}`} className="d-feature">
              <span className="d-feature-n" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
              <span className="d-tag">{f.tag}</span>
              <strong>{f.title}</strong>
              <span>{f.summary}</span>
              <span className="d-feature-go">Open demo →</span>
            </a>
          </li>
        ))}
      </ul>
    </main>
  );
}

function Nav({ path }: { path: string }) {
  const on = (p: string) => (p === '/' ? path === '/' : path.startsWith(p));
  return (
    <nav className="d-nav" aria-label="Demo">
      <a className="d-brand" href="#/">
        <Logo />
        <span>mailblocks</span>
        <em>demo</em>
      </a>
      <a href="#/" aria-current={on('/') ? 'page' : undefined}>Templates</a>
      <a href="#/features" aria-current={on('/features') ? 'page' : undefined}>Feature demos</a>
      <span className="d-grow" />
      <a href={DOCS} className="d-ext">Docs</a>
      <a href="https://github.com/DharmikJagodana/mailblock" className="d-ext" target="_blank" rel="noreferrer">GitHub</a>
    </nav>
  );
}

function App({ lib, db }: { lib: Library; db: LocalDb }) {
  const path = useRoute();
  const [toast, setToast] = useState<string | null>(null);
  const go = (p: string) => (location.hash = p);
  const tpl = /^\/templates\/(.+)$/.exec(path);
  const feat = /^\/features\/(.+)$/.exec(path);
  const full = !!(tpl || feat);
  return (
    <div className={`d-app${full ? ' is-full' : ''}`}>
      {!full && <Nav path={path} />}
      {tpl ? (
        <TemplatePage key={tpl[1]} lib={lib} id={decodeURIComponent(tpl[1])} go={go} notify={setToast} />
      ) : feat ? (
        <FeaturePage key={feat[1]} lib={lib} slug={feat[1]} go={go} notify={setToast} />
      ) : path.startsWith('/features') ? (
        <FeaturesPage />
      ) : (
        <TemplatesPage lib={lib} db={db} go={go} notify={setToast} />
      )}
      {toast && <Toast text={toast} onDone={() => setToast(null)} />}
    </div>
  );
}

function Failed({ error }: { error: unknown }) {
  return (
    <main className="d-page">
      <h1>The demo couldn’t start</h1>
      <p className="d-lead">It needs a browser that can store data (IndexedDB) and run WebAssembly. Private windows in some browsers turn storage off.</p>
      <pre className="d-error">{String(error)}</pre>
    </main>
  );
}

(async () => {
  const root = createRoot(document.getElementById('root')!);
  try {
    const db = await openLocalDb();
    const lib = sqliteLibrary(db);
    await seed(lib);
    (window as unknown as { demo: unknown }).demo = { db, lib };
    root.render(<App lib={lib} db={db} />);
  } catch (e) {
    console.error(e);
    root.render(<Failed error={e} />);
  }
})();
