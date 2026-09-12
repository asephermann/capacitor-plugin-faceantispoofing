package io.github.asephermann.plugins.faceantispoofing;

import android.content.res.AssetManager;
import android.graphics.Bitmap;
import android.util.Log;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;
import org.tensorflow.lite.Interpreter;

public class FaceAntiSpoofing {

    private static final String TAG = "FaceAntiSpoofing";
    private static final String MODEL_FILE = "FaceAntiSpoofing.tflite";

    private static final String OUTPUT_CLASS_PRED = "Identity";
    private static final String OUTPUT_LEAF_MASK = "Identity_1";

    public static final int INPUT_IMAGE_SIZE = 256;

    /** Scores below this are treated as a real face. Overridable per call. */
    public static final float THRESHOLD = 0.5f;

    /** Laplacian response above which a pixel counts as "sharp". */
    public static final int LAPLACE_THRESHOLD = 50;

    /**
     * Default minimum sharpness. Zero keeps the check disabled, which is the
     * historical behaviour — laplacian() can never return less than zero.
     * Callers opt in by passing their own calibrated value.
     */
    public static final int LAPLACIAN_THRESHOLD = 0;

    private final Interpreter interpreter;
    private final int classPredIndex;
    private final int leafMaskIndex;

    public FaceAntiSpoofing(AssetManager assetManager) throws IOException {
        Interpreter.Options options = new Interpreter.Options();
        options.setNumThreads(4);
        interpreter = new Interpreter(MyUtil.loadModelFile(assetManager, MODEL_FILE), options);

        classPredIndex = requireOutput(OUTPUT_CLASS_PRED);
        leafMaskIndex = requireOutput(OUTPUT_LEAF_MASK);
    }

    /**
     * getOutputIndex returns -1 for an unknown name. Using that as a map key
     * fails deep inside TFLite with an opaque message, so fail loudly here
     * instead — this is what breaks when the .tflite file is swapped for one
     * converted by a different toolchain.
     */
    private int requireOutput(String name) {
        int index = interpreter.getOutputIndex(name);
        if (index < 0) {
            throw new IllegalStateException(
                "Output tensor '" + name + "' not found in " + MODEL_FILE + ". The model file does not match this plugin version."
            );
        }
        return index;
    }

    public float antiSpoofing(Bitmap bitmap) {
        Bitmap bitmapScale = Bitmap.createScaledBitmap(bitmap, INPUT_IMAGE_SIZE, INPUT_IMAGE_SIZE, true);
        try {
            float[][][][] input = new float[1][][][];
            input[0] = normalizeTo01(bitmapScale);

            float[][] clssPred = new float[1][8];
            float[][] leafNodeMask = new float[1][8];
            Map<Integer, Object> outputs = new HashMap<>();
            outputs.put(classPredIndex, clssPred);
            outputs.put(leafMaskIndex, leafNodeMask);
            interpreter.runForMultipleInputsOutputs(new Object[] { input }, outputs);

            if (BuildConfig.DEBUG) {
                Log.i(TAG, "clss_pred=" + java.util.Arrays.toString(clssPred[0]));
                Log.i(TAG, "leaf_node_mask=" + java.util.Arrays.toString(leafNodeMask[0]));
            }

            return leafScore(clssPred, leafNodeMask);
        } finally {
            if (bitmapScale != bitmap && !bitmapScale.isRecycled()) {
                bitmapScale.recycle();
            }
        }
    }

    private float leafScore(float[][] clssPred, float[][] leafNodeMask) {
        float score = 0;
        for (int i = 0; i < 8; i++) {
            score += Math.abs(clssPred[0][i]) * leafNodeMask[0][i];
        }
        return score;
    }

    /**
     * Scales pixels to 0..1. This is deliberately different from
     * {@link MyUtil#normalizeImage(Bitmap)}, which applies MTCNN's
     * (p - 127.5) / 128. The two models were trained with different
     * preprocessing; do not unify them.
     */
    public static float[][][] normalizeTo01(Bitmap bitmap) {
        int h = bitmap.getHeight();
        int w = bitmap.getWidth();
        float[][][] floatValues = new float[h][w][3];

        final float imageStd = 255f;
        int[] pixels = new int[h * w];
        bitmap.getPixels(pixels, 0, w, 0, 0, w, h);
        for (int i = 0; i < h; i++) {
            for (int j = 0; j < w; j++) {
                final int val = pixels[i * w + j];
                floatValues[i][j] = new float[] {
                    ((val >> 16) & 0xFF) / imageStd,
                    ((val >> 8) & 0xFF) / imageStd,
                    (val & 0xFF) / imageStd
                };
            }
        }
        return floatValues;
    }

    /**
     * Counts how many pixels respond strongly to a 3x3 Laplacian kernel.
     * Higher means sharper, so a value BELOW the caller's threshold means the
     * image is too blurry to classify.
     */
    public int laplacian(Bitmap bitmap) {
        Bitmap bitmapScale = Bitmap.createScaledBitmap(bitmap, INPUT_IMAGE_SIZE, INPUT_IMAGE_SIZE, true);
        try {
            int[][] laplace = { { 0, 1, 0 }, { 1, -4, 1 }, { 0, 1, 0 } };
            int size = laplace.length;
            int[][] img = MyUtil.convertGreyImg(bitmapScale);
            int height = img.length;
            int width = img[0].length;

            int score = 0;
            for (int x = 0; x < height - size + 1; x++) {
                for (int y = 0; y < width - size + 1; y++) {
                    int result = 0;
                    for (int i = 0; i < size; i++) {
                        for (int j = 0; j < size; j++) {
                            result += (img[x + i][y + j] & 0xFF) * laplace[i][j];
                        }
                    }
                    if (result > LAPLACE_THRESHOLD) {
                        score++;
                    }
                }
            }
            return score;
        } finally {
            if (bitmapScale != bitmap && !bitmapScale.isRecycled()) {
                bitmapScale.recycle();
            }
        }
    }
}
