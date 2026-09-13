import { Injectable, signal } from '@angular/core';

import { DEFAULT_SETTINGS, type DetectionSettings, type Scenario } from './models';

const SETTINGS_KEY = 'liveness-test:settings';
const SCENARIO_KEY = 'liveness-test:scenario';

/** Per-device preferences. Losing them is harmless, so localStorage is enough. */
@Injectable({ providedIn: 'root' })
export class SettingsStore {
  readonly settings = signal<DetectionSettings>({ ...DEFAULT_SETTINGS, ...read(SETTINGS_KEY) });
  readonly scenario = signal<Scenario>({ setup: 'live', lighting: 'terang', note: '', ...read(SCENARIO_KEY) });

  updateSettings(patch: Partial<DetectionSettings>): void {
    this.settings.update((s) => ({ ...s, ...patch }));
    write(SETTINGS_KEY, this.settings());
  }

  updateScenario(patch: Partial<Scenario>): void {
    this.scenario.update((s) => ({ ...s, ...patch }));
    write(SCENARIO_KEY, this.scenario());
  }
}

function read(key: string): object {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? '{}');
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage unavailable: preferences simply are not remembered.
  }
}
