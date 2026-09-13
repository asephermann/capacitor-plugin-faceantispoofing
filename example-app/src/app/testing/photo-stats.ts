import type { PhotoStats } from './models';

/** Downscaled width used for measuring; plenty for brightness and keeps it fast on low-end phones. */
const MEASURE_WIDTH = 96;

/**
 * Brightness statistics from RGBA pixels. The face region is the central
 * 60% × 50% of the frame, where a selfie puts the face.
 */
export function measurePixels(data: ArrayLike<number>, width: number, height: number): PhotoStats {
  let sum = 0;
  let sumSq = 0;
  let dark = 0;
  let faceSum = 0;
  let faceR = 0;
  let faceB = 0;
  let faceCount = 0;
  let borderSum = 0;
  let borderCount = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      sum += luma;
      sumSq += luma * luma;
      if (luma < 40) dark++;

      const fx = x / width;
      const fy = y / height;
      if (fx >= 0.2 && fx < 0.8 && fy >= 0.25 && fy < 0.75) {
        faceSum += luma;
        faceR += r;
        faceB += b;
        faceCount++;
      } else if (fx < 0.15 || fx >= 0.85 || fy < 0.15) {
        // Sides and top only: the bottom edge is usually the subject's own clothes.
        borderSum += luma;
        borderCount++;
      }
    }
  }

  const n = width * height;
  const mean = n ? sum / n : 0;
  const round = (v: number, digits = 1) => Number(v.toFixed(digits));
  return {
    faceBrightness: round(faceCount ? faceSum / faceCount : 0),
    overallBrightness: round(mean),
    borderBrightness: round(borderCount ? borderSum / borderCount : 0),
    contrast: round(n ? Math.sqrt(Math.max(0, sumSq / n - mean * mean)) : 0),
    darkRatio: round(n ? dark / n : 0, 3),
    warmth: round(faceCount ? (faceR - faceB) / faceCount : 0),
  };
}

/** Measures a photo the WebView can load. Resolves null if it cannot be decoded. */
export async function measurePhoto(src: string): Promise<PhotoStats | null> {
  try {
    const image = new Image();
    image.src = src;
    await image.decode();
    const width = MEASURE_WIDTH;
    const height = Math.max(1, Math.round((image.naturalHeight * width) / image.naturalWidth));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(image, 0, 0, width, height);
    return measurePixels(context.getImageData(0, 0, width, height).data, width, height);
  } catch {
    return null;
  }
}
