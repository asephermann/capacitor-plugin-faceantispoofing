package io.github.asephermann.plugins.faceantispoofing.mtcnn;

import android.graphics.Bitmap;

public class Utils {
    public static float[][][] cropAndResize(Bitmap bitmap, Box box, int size) {
        return io.github.asephermann.plugins.faceantispoofing.MyUtil.cropAndResize(bitmap, box, size);
    }

    public static float[][][] transposeImage(float[][][] in) {
        return io.github.asephermann.plugins.faceantispoofing.MyUtil.transposeImage(in);
    }

    public static float[][][][] transposeBatch(float[][][][] in) {
        return io.github.asephermann.plugins.faceantispoofing.MyUtil.transposeBatch(in);
    }

    public static float[][][] normalizeImage(Bitmap bitmap) {
        return io.github.asephermann.plugins.faceantispoofing.MyUtil.normalizeImage(bitmap);
    }

    public static Bitmap bitmapResize(Bitmap bitmap, float scale) {
        return io.github.asephermann.plugins.faceantispoofing.MyUtil.bitmapResize(bitmap, scale);
    }
}
