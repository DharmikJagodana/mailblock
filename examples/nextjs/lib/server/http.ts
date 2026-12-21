import 'server-only';
import { NextResponse } from 'next/server';
import { HttpError } from './store';

/** Wrap a route handler: JSON out, HttpError → its status, anything else → 500. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<unknown>) {
  return async (...args: A) => {
    try {
      const out = await fn(...args);
      return out instanceof Response ? out : NextResponse.json(out ?? null);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      const message = e instanceof Error ? e.message : String(e);
      if (status === 500) console.error(e);
      return NextResponse.json({ error: message }, { status });
    }
  };
}

export const notFound = (what: string) => new HttpError(404, `No ${what}.`);
