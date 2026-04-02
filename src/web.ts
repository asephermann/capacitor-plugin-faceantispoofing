import { WebPlugin } from '@capacitor/core';

import type { FaceAntiSpoofingPlugin } from './definitions';

export class FaceAntiSpoofingWeb extends WebPlugin implements FaceAntiSpoofingPlugin {
  async echo(options: { value: string }): Promise<{ value: string }> {
    console.log('ECHO', options);
    return options;
  }
}
