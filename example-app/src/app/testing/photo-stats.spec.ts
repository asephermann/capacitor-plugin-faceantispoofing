import { measurePixels } from './photo-stats';

function image(width: number, height: number, pixel: (x: number, y: number) => [number, number, number]): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = pixel(x, y);
      data.set([r, g, b, 255], (y * width + x) * 4);
    }
  }
  return data;
}

describe('measurePixels', () => {
  it('reports uniform grey as flat, mid brightness and neutral colour', () => {
    const stats = measurePixels(image(20, 40, () => [128, 128, 128]), 20, 40);
    expect(stats.faceBrightness).toBe(128);
    expect(stats.overallBrightness).toBe(128);
    expect(stats.contrast).toBe(0);
    expect(stats.darkRatio).toBe(0);
    expect(stats.warmth).toBe(0);
  });

  it('separates a dark face from a bright background (backlight)', () => {
    const w = 20;
    const h = 40;
    const stats = measurePixels(
      image(w, h, (x, y) => {
        const inFace = x >= w * 0.2 && x < w * 0.8 && y >= h * 0.25 && y < h * 0.75;
        return inFace ? [50, 50, 50] : [230, 230, 230];
      }),
      w,
      h,
    );
    expect(stats.faceBrightness).toBe(50);
    expect(stats.borderBrightness).toBe(230);
    expect(stats.contrast).toBeGreaterThan(50);
  });

  it('counts dark pixels and measures colour temperature', () => {
    const stats = measurePixels(image(10, 10, (x) => (x < 5 ? [10, 10, 10] : [90, 120, 200])), 10, 10);
    expect(stats.darkRatio).toBe(0.5);
    expect(stats.warmth).toBeLessThan(0);
  });
});
