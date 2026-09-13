import { Injectable, inject } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

import { photoFilename, toCsv } from './export-csv';
import type { TestRecord } from './models';
import { TestStore, errorMessage } from './test-store';

const EXPORT_PREFIX = 'liveness-export-';

@Injectable({ providedIn: 'root' })
export class ResultExporter {
  private readonly store = inject(TestStore);

  /**
   * Bundles results.csv and the photos into the cache directory and opens the
   * share sheet. Files are copied to cache because Android only shares files
   * the app's FileProvider exposes, and the private data directory is not one.
   */
  async export(records: readonly TestRecord[]): Promise<'shared' | 'cancelled'> {
    if (records.length === 0) throw new Error('Tidak ada data untuk di-export.');
    const csv = String.fromCharCode(0xfeff) + toCsv(records);

    if (!Capacitor.isNativePlatform()) {
      downloadInBrowser(csv, `${EXPORT_PREFIX}${stamp(new Date())}.csv`);
      return 'shared';
    }

    await this.removeOldExports();
    const folder = `${EXPORT_PREFIX}${stamp(new Date())}`;
    await Filesystem.writeFile({
      path: `${folder}/results.csv`,
      data: csv,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
      recursive: true,
    });
    const files = [(await Filesystem.getUri({ path: `${folder}/results.csv`, directory: Directory.Cache })).uri];
    for (const record of records) {
      const to = `${folder}/${photoFilename(record)}`;
      await Filesystem.copy({ from: record.photoPath, directory: Directory.Data, to, toDirectory: Directory.Cache });
      files.push((await Filesystem.getUri({ path: to, directory: Directory.Cache })).uri);
    }

    try {
      await Share.share({
        title: 'Liveness Test Results',
        text: `${records.length} hasil liveness test`,
        files,
        dialogTitle: 'Export Test Results',
      });
      return 'shared';
    } catch (err) {
      if (/cancel/i.test(errorMessage(err))) return 'cancelled';
      throw err;
    }
  }

  private async removeOldExports(): Promise<void> {
    try {
      const { files } = await Filesystem.readdir({ path: '', directory: Directory.Cache });
      for (const entry of files) {
        if (entry.type === 'directory' && entry.name.startsWith(EXPORT_PREFIX)) {
          await Filesystem.rmdir({ path: entry.name, directory: Directory.Cache, recursive: true });
        }
      }
    } catch {
      // Stale exports only waste cache space; never block a new export on them.
    }
  }
}

function stamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\..*$/, '');
}

function downloadInBrowser(content: string, filename: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: filename });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
