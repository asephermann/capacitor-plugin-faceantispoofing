import { registerPlugin } from '@capacitor/core';

import type { FaceAntiSpoofingPlugin } from './definitions';

const FaceAntiSpoofing = registerPlugin<FaceAntiSpoofingPlugin>('FaceAntiSpoofing', {
  web: () => import('./web').then((m) => new m.FaceAntiSpoofingWeb()),
});

export * from './definitions';
export { FaceAntiSpoofing };
