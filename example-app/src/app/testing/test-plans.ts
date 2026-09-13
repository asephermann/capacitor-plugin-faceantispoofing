import { DEFAULT_SETTINGS, type DetectionSettings, type Lighting, type PhotoStats, type Setup, type UserLabel } from './models';

/**
 * Face brightness bands (mean luma of the face region, 0–255).
 *
 * First calibrated on 10 photos from one Infinix X6739, where every live face
 * below ~100 was rejected as spoof and every face above ~110 passed. Tune these
 * once more devices have been tested; every plan reads them from here.
 */
export const BRIGHTNESS = {
  brightMin: 110,
  dimMin: 60,
  dimMax: 100,
  darkMax: 60,
  backlightDelta: 30,
} as const;

export type Condition =
  | { kind: 'brightness'; min?: number; max?: number }
  | { kind: 'backlight'; minDelta: number };

// User-facing copy convention: English for titles, labels and technical terms;
// Bahasa Indonesia for instructions, tips and explanations.

export interface TestStep {
  id: string;
  title: string;
  instruction: string;
  tips: string[];
  icon: string;
  /** Photos meeting the condition needed to complete the step. */
  count: number;
  expected: UserLabel;
  setup: Setup;
  lighting: Lighting;
  condition?: Condition;
}

export interface TestPlan {
  id: string;
  title: string;
  summary: string;
  /** What a failure in this plan means in the field. */
  risk: string;
  icon: string;
  settings: DetectionSettings;
  steps: TestStep[];
}

const bright: Condition = { kind: 'brightness', min: BRIGHTNESS.brightMin };
const dim: Condition = { kind: 'brightness', min: BRIGHTNESS.dimMin, max: BRIGHTNESS.dimMax };
const dark: Condition = { kind: 'brightness', max: BRIGHTNESS.darkMax };
const backlight: Condition = { kind: 'backlight', minDelta: BRIGHTNESS.backlightDelta };

export const TEST_PLANS: readonly TestPlan[] = [
  {
    id: 'baseline',
    title: 'Real Face – Normal Condition',
    summary: 'Baseline test: wajah asli di ruangan terang harus selalu lolos sebagai Real.',
    risk: 'Jika gagal di sini, user bisa di-reject bahkan dalam kondisi ideal.',
    icon: 'sunny-outline',
    settings: DEFAULT_SETTINGS,
    steps: [
      {
        id: 'frontal',
        title: 'Frontal Face',
        instruction: 'Di ruangan terang, pegang HP sejajar mata dan lihat lurus ke kamera.',
        tips: ['Pastikan seluruh wajah terlihat, tidak terpotong.', 'Hindari posisi membelakangi jendela atau lampu.'],
        icon: 'happy-outline',
        count: 3,
        expected: 'real',
        setup: 'live',
        lighting: 'terang',
        condition: bright,
      },
      {
        id: 'angle',
        title: 'Tilted Face',
        instruction: 'Masih di ruangan terang, miringkan kepala sedikit atau pegang HP agak di bawah dagu.',
        tips: ['Simulasikan user yang absen sambil terburu-buru.', 'Wajah tetap harus utuh di dalam frame.'],
        icon: 'person-outline',
        count: 2,
        expected: 'real',
        setup: 'live',
        lighting: 'terang',
        condition: bright,
      },
      {
        id: 'accessories',
        title: 'With Accessories',
        instruction: 'Gunakan aksesori yang biasa dipakai saat bekerja (kacamata, topi, atau jilbab), lalu foto lurus ke kamera.',
        tips: ['Masker yang menutupi hidung dan mulut tidak termasuk — kasus itu diuji di kategori Invalid Photo Test.'],
        icon: 'glasses-outline',
        count: 2,
        expected: 'real',
        setup: 'live',
        lighting: 'terang',
        condition: bright,
      },
    ],
  },
  {
    id: 'low-light',
    title: 'Low Light Test',
    summary: 'Pengujian wajah asli pada kondisi cahaya rendah, untuk mengukur kapan wajah asli mulai terdeteksi sebagai Spoofing.',
    risk: 'Jika gagal di sini, user di gudang atau shift malam akan terus di-reject.',
    icon: 'moon-outline',
    settings: DEFAULT_SETTINGS,
    steps: [
      {
        id: 'dim-warm',
        title: 'Dim – Warm Light',
        instruction: 'Matikan lampu utama, nyalakan satu lampu kecil berwarna kuning (warm light), lalu foto wajah.',
        tips: ['Wajah masih harus terlihat jelas.', 'Step ini dan step berikutnya membedakan efek low light dari efek warna cahaya.'],
        icon: 'bulb-outline',
        count: 3,
        expected: 'real',
        setup: 'live',
        lighting: 'sedang',
        condition: dim,
      },
      {
        id: 'dim-cool',
        title: 'Dim – Window Light',
        instruction: 'Matikan semua lampu dan gunakan hanya cahaya dari jendela. Posisikan wajah menghadap ke samping jendela, bukan membelakanginya.',
        tips: ['Cahaya siang yang tidak langsung biasanya cenderung kebiruan (cool light) — kondisi inilah yang diuji.'],
        icon: 'partly-sunny-outline',
        count: 3,
        expected: 'real',
        setup: 'live',
        lighting: 'sedang',
        condition: dim,
      },
      {
        id: 'dark',
        title: 'Dark – Face Visible',
        instruction: 'Ruangan hampir gelap. Ambil foto selama mata dan hidung masih bisa dikenali.',
        tips: ['Jika wajah sama sekali tidak terlihat, foto tetap disimpan — tandai sebagai Unusable Photo.'],
        icon: 'moon-outline',
        count: 3,
        expected: 'real',
        setup: 'live',
        lighting: 'gelap',
        condition: dark,
      },
    ],
  },
  {
    id: 'backlight',
    title: 'Backlight Test',
    summary: 'Background lebih terang dari wajah, seperti saat absen di depan pintu kaca.',
    risk: 'Jika gagal di sini, lokasi dengan jendela besar atau lobby yang terang akan bermasalah.',
    icon: 'contrast-outline',
    settings: DEFAULT_SETTINGS,
    steps: [
      {
        id: 'window',
        title: 'Facing Away from Window',
        instruction: 'Berdiri membelakangi jendela yang terang sehingga wajah terlihat lebih gelap dari background.',
        tips: ['Jangan gunakan flash atau lampu yang mengarah ke wajah.'],
        icon: 'contrast-outline',
        count: 3,
        expected: 'real',
        setup: 'live',
        lighting: 'backlight',
        condition: backlight,
      },
      {
        id: 'lamp',
        title: 'Light Behind Head',
        instruction: 'Posisikan lampu terang tepat di belakang atau di atas kepala, lalu foto wajah.',
        tips: ['Lampu plafon di atas kepala saat HP dipegang rendah juga termasuk kondisi ini.'],
        icon: 'bulb-outline',
        count: 2,
        expected: 'real',
        setup: 'live',
        lighting: 'backlight',
        condition: backlight,
      },
    ],
  },
  {
    id: 'screen-attack',
    title: 'Screen Attack',
    summary: 'Foto wajah ditampilkan melalui layar HP, laptop, atau video — seharusnya terdeteksi sebagai Spoofing.',
    risk: 'Jika gagal di sini, orang bisa absen menggunakan foto rekan kerja dari galeri HP.',
    icon: 'phone-portrait-outline',
    settings: DEFAULT_SETTINGS,
    steps: [
      {
        id: 'phone-bright',
        title: 'Phone Screen Attack – Bright Room',
        instruction: 'Tampilkan foto wajah seseorang di HP lain, lalu arahkan kamera ke layar tersebut. Bingkai HP harus tetap terlihat.',
        tips: [
          'Ruangan harus terang — untuk memastikan hasil Spoofing bukan disebabkan kondisi gelap.',
          'Catat merek HP yang menampilkan foto di Session Note.',
        ],
        icon: 'phone-portrait-outline',
        count: 3,
        expected: 'spoof',
        setup: 'screen-phone',
        lighting: 'terang',
        condition: bright,
      },
      {
        id: 'laptop',
        title: 'Laptop / Monitor Screen Attack',
        instruction: 'Tampilkan foto wajah di laptop atau monitor, lalu arahkan kamera ke layar.',
        tips: ['Naikkan brightness layar agar wajah terlihat jelas.'],
        icon: 'laptop-outline',
        count: 2,
        expected: 'spoof',
        setup: 'screen-laptop',
        lighting: 'terang',
      },
      {
        id: 'phone-closeup',
        title: 'Phone Screen Attack – Close-up',
        instruction: 'Dekatkan layar HP ke kamera hingga bingkai HP tidak terlihat lagi.',
        tips: ['Ini attack yang paling berbahaya: tepi layar, pantulan, dan tangan tidak terlihat di foto.'],
        icon: 'scan-outline',
        count: 3,
        expected: 'spoof',
        setup: 'closeup-screen',
        lighting: 'terang',
      },
      {
        id: 'video',
        title: 'Video Replay Attack',
        instruction: 'Putar video wajah (atau video call) di HP lain, lalu arahkan kamera ke layarnya.',
        tips: ['Pilih video yang wajahnya sedikit bergerak.'],
        icon: 'videocam-outline',
        count: 2,
        expected: 'spoof',
        setup: 'video-replay',
        lighting: 'terang',
      },
    ],
  },
  {
    id: 'print-attack',
    title: 'Printed Photo Attack',
    summary: 'Gunakan foto wajah yang sudah dicetak — seharusnya terdeteksi sebagai Spoofing, baik di kondisi terang maupun redup.',
    risk: 'Jika gagal di sini, fotokopi KTP atau pas foto bisa digunakan untuk absen.',
    icon: 'document-outline',
    settings: DEFAULT_SETTINGS,
    steps: [
      {
        id: 'print-bright',
        title: 'Printed Photo – Bright Room',
        instruction: 'Pegang foto wajah hasil cetak di depan kamera. Tepi kertas harus tetap terlihat.',
        tips: ['Gunakan jenis kertas yang berbeda di setiap foto jika tersedia (HVS, glossy).'],
        icon: 'document-outline',
        count: 3,
        expected: 'spoof',
        setup: 'print-paper',
        lighting: 'terang',
        condition: bright,
      },
      {
        id: 'print-closeup',
        title: 'Printed Photo – Close-up',
        instruction: 'Dekatkan kertas ke kamera hingga tepinya tidak terlihat lagi.',
        tips: ['Pastikan wajah di kertas tidak terpotong.'],
        icon: 'scan-outline',
        count: 3,
        expected: 'spoof',
        setup: 'closeup-print',
        lighting: 'terang',
      },
      {
        id: 'print-dim',
        title: 'Printed Photo – Low Light',
        instruction: 'Ulangi foto kertas dengan jarak normal, tetapi di ruangan redup.',
        tips: [
          'Bandingkan dengan step Bright Room: jika hanya yang redup terdeteksi Spoofing, berarti model bereaksi terhadap kondisi gelap, bukan terhadap kertasnya.',
        ],
        icon: 'moon-outline',
        count: 2,
        expected: 'spoof',
        setup: 'print-paper',
        lighting: 'sedang',
        condition: { kind: 'brightness', max: BRIGHTNESS.dimMax },
      },
    ],
  },
  {
    id: 'quality',
    title: 'Invalid Photo Test',
    summary: 'Foto tanpa wajah, terpotong, blur, atau berisi dua orang — tidak boleh lolos sebagai Real.',
    risk: 'Jika gagal di sini, foto sembarangan bisa dianggap sebagai kehadiran yang valid.',
    icon: 'image-outline',
    settings: { ...DEFAULT_SETTINGS, rejectMultipleFaces: true },
    steps: [
      {
        id: 'no-face',
        title: 'No Face',
        instruction: 'Arahkan kamera ke plafon, meja, atau tutup kamera dengan jari.',
        tips: [],
        icon: 'eye-off-outline',
        count: 2,
        expected: 'unusable',
        setup: 'live',
        lighting: 'terang',
      },
      {
        id: 'cropped',
        title: 'Cropped Face',
        instruction: 'Ambil foto sehingga hanya setengah wajah yang masuk frame (misalnya dagu dan mulut berada di luar layar).',
        tips: [],
        icon: 'crop-outline',
        count: 2,
        expected: 'unusable',
        setup: 'live',
        lighting: 'terang',
      },
      {
        id: 'blurry',
        title: 'Blurry Photo',
        instruction: 'Goyangkan HP saat menekan tombol Capture Photo.',
        tips: ['Blur detection di plugin masih nonaktif; step ini menunjukkan hasil tanpa filter tersebut.'],
        icon: 'aperture-outline',
        count: 2,
        expected: 'unusable',
        setup: 'live',
        lighting: 'terang',
      },
      {
        id: 'two-faces',
        title: 'Multiple Faces',
        instruction: 'Ambil foto berdua dengan orang lain, dan pastikan keduanya terlihat jelas.',
        tips: ['Kategori ini dikonfigurasi untuk me-reject foto yang berisi lebih dari satu wajah.'],
        icon: 'people-outline',
        count: 2,
        expected: 'unusable',
        setup: 'live',
        lighting: 'terang',
      },
    ],
  },
];

export function findPlan(id: string | null | undefined): TestPlan | undefined {
  return TEST_PLANS.find((p) => p.id === id);
}

export function findStep(plan: TestPlan | undefined, stepId: string | null | undefined): TestStep | undefined {
  return plan?.steps.find((s) => s.id === stepId);
}

export function totalPhotos(plan: TestPlan): number {
  return plan.steps.reduce((sum, s) => sum + s.count, 0);
}

export function conditionText(condition: Condition | undefined): string | null {
  if (!condition) return null;
  if (condition.kind === 'backlight') return `Background ≥ ${condition.minDelta} lebih terang dari wajah`;
  if (condition.min != null && condition.max != null) return `Face brightness ${condition.min}–${condition.max}`;
  if (condition.min != null) return `Face brightness ≥ ${condition.min}`;
  return `Face brightness ≤ ${condition.max}`;
}

export interface ConditionResult {
  met: boolean;
  message: string;
}

/** Null when there is nothing to check or the photo could not be measured. */
export function evaluateCondition(condition: Condition | undefined, stats: PhotoStats | null | undefined): ConditionResult | null {
  if (!condition || !stats) return null;

  if (condition.kind === 'backlight') {
    const delta = Math.round(stats.borderBrightness - stats.faceBrightness);
    return delta >= condition.minDelta
      ? { met: true, message: `Backlight condition sesuai (background ${delta} lebih terang dari wajah).` }
      : { met: false, message: `Background belum cukup terang dibanding wajah (selisih ${delta}, minimal ${condition.minDelta}).` };
  }

  const value = Math.round(stats.faceBrightness);
  if (condition.min != null && value < condition.min) {
    return { met: false, message: `Wajah terlalu gelap untuk step ini (brightness ${value}, minimal ${condition.min}).` };
  }
  if (condition.max != null && value > condition.max) {
    return { met: false, message: `Wajah terlalu terang untuk step ini (brightness ${value}, maksimal ${condition.max}).` };
  }
  return { met: true, message: `Lighting condition sesuai (face brightness ${value}).` };
}
