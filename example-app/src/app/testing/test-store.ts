import { Injectable, computed, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';

import type { TestRecord, UserValidation } from './models';
import { compare } from './verdict';

const ROOT = 'liveness-tests';
const INDEX_PATH = `${ROOT}/index.json`;
export const PHOTO_DIR = `${ROOT}/photos`;

interface IndexFile {
  version: 1;
  records: TestRecord[];
}

export interface PhotoSource {
  uri?: string;
  webPath?: string;
  thumbnail?: string;
}

/**
 * Test history kept in the app's private data directory: one JSON index plus
 * one JPEG per test. Nothing leaves the device unless the user exports it.
 */
@Injectable({ providedIn: 'root' })
export class TestStore {
  private readonly _records = signal<TestRecord[]>([]);
  private readonly _ready = signal(false);
  private readonly _loadError = signal<string | null>(null);

  /** Newest first. */
  readonly records = this._records.asReadonly();
  readonly ready = this._ready.asReadonly();
  readonly loadError = this._loadError.asReadonly();

  readonly summary = computed(() => {
    const s = { total: 0, unreviewed: 0, match: 0, mismatch: 0, real: 0, spoof: 0, undetermined: 0 };
    for (const r of this._records()) {
      s.total++;
      s[compare(r)]++;
      s[r.prediction.verdict]++;
    }
    return s;
  });

  private loading?: Promise<void>;
  private writes: Promise<unknown> = Promise.resolve();
  private readonly srcCache = new Map<string, string>();

  load(): Promise<void> {
    return (this.loading ??= this.readIndex());
  }

  get(id: string): TestRecord | undefined {
    return this._records().find((r) => r.id === id);
  }

  private async readIndex(): Promise<void> {
    try {
      const exists = await Filesystem.stat({ path: INDEX_PATH, directory: Directory.Data }).then(
        () => true,
        () => false,
      );
      if (!exists) return;
      const { data } = await Filesystem.readFile({ path: INDEX_PATH, directory: Directory.Data, encoding: Encoding.UTF8 });
      const parsed = JSON.parse(typeof data === 'string' ? data : await data.text()) as IndexFile;
      this._records.set(sortNewestFirst(parsed.records ?? []));
    } catch (err) {
      // Keep the broken file untouched: writing now would replace months of
      // test history with an empty list.
      this._loadError.set(`Riwayat tidak bisa dibaca: ${errorMessage(err)}`);
    } finally {
      this._ready.set(true);
    }
  }

  /** Copies the camera output into app storage and returns its Data-relative path. */
  async savePhoto(id: string, source: PhotoSource): Promise<string> {
    const path = `${PHOTO_DIR}/${id}.jpg`;
    await Filesystem.mkdir({ path: PHOTO_DIR, directory: Directory.Data, recursive: true }).catch(() => {
      /* already exists; a real failure surfaces on the write below */
    });

    if (Capacitor.isNativePlatform() && source.uri) {
      try {
        await Filesystem.copy({ from: source.uri, to: path, toDirectory: Directory.Data });
        return path;
      } catch {
        // content:// and other non-file URIs cannot be copied directly; read them instead.
      }
    }
    const data = source.thumbnail
      ? stripDataUrl(source.thumbnail)
      : await readAsBase64(source.uri ? Capacitor.convertFileSrc(source.uri) : source.webPath!);
    await Filesystem.writeFile({ path, data, directory: Directory.Data });
    return path;
  }

  async photoUri(record: Pick<TestRecord, 'photoPath'>): Promise<string> {
    return (await Filesystem.getUri({ path: record.photoPath, directory: Directory.Data })).uri;
  }

  /** A URL an <img> can render, on native and in the browser. */
  async photoSrc(record: Pick<TestRecord, 'id' | 'photoPath'>): Promise<string> {
    const cached = this.srcCache.get(record.id);
    if (cached) return cached;
    let src: string;
    if (Capacitor.isNativePlatform()) {
      src = Capacitor.convertFileSrc(await this.photoUri(record));
    } else {
      const { data } = await Filesystem.readFile({ path: record.photoPath, directory: Directory.Data });
      src = typeof data === 'string' ? `data:image/jpeg;base64,${data}` : URL.createObjectURL(data);
    }
    this.srcCache.set(record.id, src);
    return src;
  }

  add(record: TestRecord): Promise<void> {
    return this.mutate((list) => [record, ...list.filter((r) => r.id !== record.id)]);
  }

  /** Stores the human decision next to — never on top of — the AI prediction. */
  setValidation(id: string, validation: UserValidation | null): Promise<void> {
    return this.mutate((list) => list.map((r) => (r.id === id ? { ...r, validation } : r)));
  }

  async remove(id: string): Promise<void> {
    const record = this.get(id);
    await this.mutate((list) => list.filter((r) => r.id !== id));
    this.srcCache.delete(id);
    // Photo goes after the index: an orphan photo is harmless, a record
    // pointing at a missing photo is not.
    if (record) await Filesystem.deleteFile({ path: record.photoPath, directory: Directory.Data }).catch(() => {});
  }

  private mutate(change: (list: TestRecord[]) => TestRecord[]): Promise<void> {
    const run = this.writes.then(async () => {
      await this.load();
      const loadError = this._loadError();
      if (loadError) throw new Error(`${loadError}. Penyimpanan dihentikan supaya riwayat lama tidak tertimpa.`);
      const next = sortNewestFirst(change(this._records()));
      const file: IndexFile = { version: 1, records: next };
      await Filesystem.writeFile({
        path: INDEX_PATH,
        data: JSON.stringify(file),
        directory: Directory.Data,
        encoding: Encoding.UTF8,
        recursive: true,
      });
      this._records.set(next);
    });
    this.writes = run.catch(() => {});
    return run;
  }
}

function sortNewestFirst(records: TestRecord[]): TestRecord[] {
  return [...records].sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
}

function stripDataUrl(value: string): string {
  const comma = value.indexOf(',');
  return value.startsWith('data:') && comma >= 0 ? value.slice(comma + 1) : value;
}

async function readAsBase64(url: string): Promise<string> {
  const blob = await (await fetch(url)).blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(stripDataUrl(String(reader.result)));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
