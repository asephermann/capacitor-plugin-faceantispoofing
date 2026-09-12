package io.github.asephermann.plugins.faceantispoofing;

import android.content.res.AssetFileDescriptor;
import android.content.res.AssetManager;
import android.graphics.Bitmap;
import android.graphics.Matrix;
import android.graphics.Rect;
import io.github.asephermann.plugins.faceantispoofing.mtcnn.Box;
import java.io.FileInputStream;
import java.io.IOException;
import java.nio.MappedByteBuffer;
import java.nio.channels.FileChannel;

public class MyUtil {

    public static MappedByteBuffer loadModelFile(AssetManager assetManager, String modelPath) throws IOException {
        try (
            AssetFileDescriptor fileDescriptor = assetManager.openFd(modelPath);
            FileInputStream inputStream = new FileInputStream(fileDescriptor.getFileDescriptor())
        ) {
            FileChannel fileChannel = inputStream.getChannel();
            long startOffset = fileDescriptor.getStartOffset();
            long declaredLength = fileDescriptor.getDeclaredLength();
            return fileChannel.map(FileChannel.MapMode.READ_ONLY, startOffset, declaredLength);
        }
    }

    /**
     * MTCNN preprocessing: (p - 127.5) / 128 per channel.
     * The anti-spoofing model uses a different scale — see
     * {@link FaceAntiSpoofing#normalizeTo01(Bitmap)}.
     */
    public static float[][][] normalizeImage(Bitmap bitmap) {
        int h = bitmap.getHeight();
        int w = bitmap.getWidth();
        float[][][] floatValues = new float[h][w][3];

        final float imageMean = 127.5f;
        final float imageStd = 128f;

        int[] pixels = new int[h * w];
        bitmap.getPixels(pixels, 0, w, 0, 0, w, h);
        for (int i = 0; i < h; i++) {
            for (int j = 0; j < w; j++) {
                final int val = pixels[i * w + j];
                floatValues[i][j] = new float[] {
                    (((val >> 16) & 0xFF) - imageMean) / imageStd,
                    (((val >> 8) & 0xFF) - imageMean) / imageStd,
                    ((val & 0xFF) - imageMean) / imageStd
                };
            }
        }
        return floatValues;
    }

    public static Bitmap bitmapResize(Bitmap bitmap, float scale) {
        int width = bitmap.getWidth();
        int height = bitmap.getHeight();
        Matrix matrix = new Matrix();
        matrix.postScale(scale, scale);
        return Bitmap.createBitmap(bitmap, 0, 0, width, height, matrix, true);
    }

    public static float[][][] transposeImage(float[][][] in) {
        int h = in.length;
        int w = in[0].length;
        int channel = in[0][0].length;
        float[][][] out = new float[w][h][channel];
        for (int i = 0; i < h; i++) {
            for (int j = 0; j < w; j++) {
                out[j][i] = in[i][j];
            }
        }
        return out;
    }

    public static float[][][][] transposeBatch(float[][][][] in) {
        int batch = in.length;
        int h = in[0].length;
        int w = in[0][0].length;
        int channel = in[0][0][0].length;
        float[][][][] out = new float[batch][w][h][channel];
        for (int i = 0; i < batch; i++) {
            for (int j = 0; j < h; j++) {
                for (int k = 0; k < w; k++) {
                    out[i][k][j] = in[i][j][k];
                }
            }
        }
        return out;
    }

    public static float[][][] cropAndResize(Bitmap bitmap, Box box, int size) {
        Rect rect = box.transform2Rect();
        if (!isCroppable(bitmap, rect)) {
            return null;
        }
        Matrix matrix = new Matrix();
        matrix.postScale((1.0f * size) / box.width(), (1.0f * size) / box.height());
        Bitmap cropped = Bitmap.createBitmap(bitmap, rect.left, rect.top, box.width(), box.height(), matrix, true);
        try {
            return normalizeImage(cropped);
        } finally {
            if (cropped != bitmap && !cropped.isRecycled()) {
                cropped.recycle();
            }
        }
    }

    /**
     * Bounding box regression can push a box past the right or bottom edge, and
     * limitSquare only clamps the far corner. Without this check
     * Bitmap.createBitmap throws IllegalArgumentException for faces at the
     * frame edge.
     */
    public static boolean isCroppable(Bitmap bitmap, Rect rect) {
        return isCroppable(bitmap.getWidth(), bitmap.getHeight(), rect.left, rect.top, rect.width(), rect.height());
    }

    /** Pure arithmetic form, so the bounds rule can be unit tested on the JVM. */
    public static boolean isCroppable(int imageWidth, int imageHeight, int left, int top, int width, int height) {
        return left >= 0 && top >= 0 && width > 0 && height > 0 && left + width <= imageWidth && top + height <= imageHeight;
    }

    public static Bitmap crop(Bitmap bitmap, Rect rect) {
        return Bitmap.createBitmap(bitmap, rect.left, rect.top, rect.width(), rect.height());
    }

    public static int[][] convertGreyImg(Bitmap bitmap) {
        int w = bitmap.getWidth();
        int h = bitmap.getHeight();

        int[] pixels = new int[h * w];
        bitmap.getPixels(pixels, 0, w, 0, 0, w, h);

        int[][] result = new int[h][w];
        int alpha = 0xFF << 24;
        for (int i = 0; i < h; i++) {
            for (int j = 0; j < w; j++) {
                int val = pixels[w * i + j];

                int red = (val >> 16) & 0xFF;
                int green = (val >> 8) & 0xFF;
                int blue = val & 0xFF;

                int grey = (int) (red * 0.3f + green * 0.59f + blue * 0.11f);
                result[i][j] = alpha | (grey << 16) | (grey << 8) | grey;
            }
        }
        return result;
    }
}
