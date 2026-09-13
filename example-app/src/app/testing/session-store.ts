import { Injectable, signal } from '@angular/core';

const KEY = 'liveness-test:sessions';

/** One run through a plan — typically one person on one phone. */
export interface TestSession {
  id: string;
  planId: string;
  startedAt: string;
  /** Free text such as subject code and phone model. */
  note: string;
}

/**
 * The active session per plan. Only the pointer lives here; the test records
 * themselves carry their session id, so losing this file loses nothing.
 */
@Injectable({ providedIn: 'root' })
export class SessionStore {
  private readonly _active = signal<Record<string, TestSession>>(read());
  readonly active = this._active.asReadonly();

  current(planId: string): TestSession | null {
    return this._active()[planId] ?? null;
  }

  start(planId: string, note = '', now = new Date()): TestSession {
    const session: TestSession = { id: newSessionId(now), planId, startedAt: now.toISOString(), note: note.trim() };
    this.save({ ...this._active(), [planId]: session });
    return session;
  }

  updateNote(planId: string, note: string): void {
    const session = this.current(planId);
    if (session) this.save({ ...this._active(), [planId]: { ...session, note: note.trim() } });
  }

  private save(value: Record<string, TestSession>): void {
    this._active.set(value);
    try {
      localStorage.setItem(KEY, JSON.stringify(value));
    } catch {
      // Storage unavailable: the session simply restarts next launch.
    }
  }
}

export function newSessionId(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `S${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
}

function read(): Record<string, TestSession> {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
}
