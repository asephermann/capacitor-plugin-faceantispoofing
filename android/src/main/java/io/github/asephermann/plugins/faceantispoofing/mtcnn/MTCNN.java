package io.github.asephermann.plugins.faceantispoofing.mtcnn;

import android.content.res.AssetManager;
import android.graphics.Bitmap;
import android.graphics.Point;
import android.util.Log;
import io.github.asephermann.plugins.faceantispoofing.MyUtil;
import java.io.IOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Vector;
import org.tensorflow.lite.Interpreter;

public class MTCNN {

    private static final String TAG = "FaceAntiSpoofing";

    private final float factor = 0.709f;
    private final float pNetThreshold = 0.6f;
    private final float rNetThreshold = 0.7f;
    private final float oNetThreshold = 0.7f;

    private static final String MODEL_FILE_PNET = "pnet.tflite";
    private static final String MODEL_FILE_RNET = "rnet.tflite";
    private static final String MODEL_FILE_ONET = "onet.tflite";

    private final Interpreter pInterpreter;
    private final Interpreter rInterpreter;
    private final Interpreter oInterpreter;

    private final int pProbIndex;
    private final int pBoxIndex;
    private final int rProbIndex;
    private final int rBoxIndex;
    private final int oProbIndex;
    private final int oBoxIndex;
    private final int oLandmarkIndex;

    public MTCNN(AssetManager assetManager) throws IOException {
        Interpreter.Options options = new Interpreter.Options();
        options.setNumThreads(4);
        pInterpreter = new Interpreter(MyUtil.loadModelFile(assetManager, MODEL_FILE_PNET), options);
        rInterpreter = new Interpreter(MyUtil.loadModelFile(assetManager, MODEL_FILE_RNET), options);
        oInterpreter = new Interpreter(MyUtil.loadModelFile(assetManager, MODEL_FILE_ONET), options);

        pProbIndex = requireOutput(pInterpreter, MODEL_FILE_PNET, "pnet/prob1");
        pBoxIndex = requireOutput(pInterpreter, MODEL_FILE_PNET, "pnet/conv4-2/BiasAdd");
        rProbIndex = requireOutput(rInterpreter, MODEL_FILE_RNET, "rnet/prob1");
        rBoxIndex = requireOutput(rInterpreter, MODEL_FILE_RNET, "rnet/conv5-2/conv5-2");
        oProbIndex = requireOutput(oInterpreter, MODEL_FILE_ONET, "onet/prob1");
        oBoxIndex = requireOutput(oInterpreter, MODEL_FILE_ONET, "onet/conv6-2/conv6-2");
        oLandmarkIndex = requireOutput(oInterpreter, MODEL_FILE_ONET, "onet/conv6-3/conv6-3");
    }

    /**
     * getOutputIndex returns -1 for an unknown tensor name, and -1 used as a
     * map key fails far away from the cause. Swapping a model for one converted
     * by a different toolchain is exactly what trips this.
     */
    private static int requireOutput(Interpreter interpreter, String model, String name) {
        int index = interpreter.getOutputIndex(name);
        if (index < 0) {
            throw new IllegalStateException(
                "Output tensor '" + name + "' not found in " + model + ". The model file does not match this plugin version."
            );
        }
        return index;
    }

    public Vector<Box> detectFaces(Bitmap bitmap, int minFaceSize) {
        try {
            Vector<Box> boxes = pNet(bitmap, minFaceSize);
            if (boxes.isEmpty()) return boxes;
            square_limit(boxes, bitmap.getWidth(), bitmap.getHeight());

            boxes = rNet(bitmap, boxes);
            if (boxes.isEmpty()) return boxes;
            square_limit(boxes, bitmap.getWidth(), bitmap.getHeight());

            return oNet(bitmap, boxes);
        } catch (IllegalArgumentException | IllegalStateException e) {
            // Inference failure is reported as "no faces" to the caller. Log it
            // so the two cases can still be told apart in a bug report.
            Log.e(TAG, "Face detection failed", e);
            return new Vector<>();
        }
    }

    private void square_limit(Vector<Box> boxes, int w, int h) {
        for (int i = 0; i < boxes.size(); i++) {
            boxes.get(i).toSquareShape();
            boxes.get(i).limitSquare(w, h);
        }
    }

    private Vector<Box> pNet(Bitmap bitmap, int minSize) {
        int whMin = Math.min(bitmap.getWidth(), bitmap.getHeight());
        float currentFaceSize = minSize;
        Vector<Box> totalBoxes = new Vector<>();

        while (currentFaceSize <= whMin) {
            float scale = 12.0f / currentFaceSize;

            Bitmap bm = MyUtil.bitmapResize(bitmap, scale);
            try {
                int w = bm.getWidth();
                int h = bm.getHeight();

                int outW = (int) (Math.ceil(w * 0.5 - 5) + 0.5);
                int outH = (int) (Math.ceil(h * 0.5 - 5) + 0.5);
                if (outW <= 0 || outH <= 0) {
                    currentFaceSize /= factor;
                    continue;
                }

                float[][][][] prob1 = new float[1][outW][outH][2];
                float[][][][] conv4_2_BiasAdd = new float[1][outW][outH][4];
                pNetForward(bm, prob1, conv4_2_BiasAdd);
                prob1 = MyUtil.transposeBatch(prob1);
                conv4_2_BiasAdd = MyUtil.transposeBatch(conv4_2_BiasAdd);

                Vector<Box> curBoxes = new Vector<>();
                generateBoxes(prob1, conv4_2_BiasAdd, scale, curBoxes);

                nms(curBoxes, 0.5f, "Union");

                for (int i = 0; i < curBoxes.size(); i++) {
                    if (!curBoxes.get(i).deleted) {
                        totalBoxes.addElement(curBoxes.get(i));
                    }
                }
            } finally {
                if (bm != bitmap && !bm.isRecycled()) {
                    bm.recycle();
                }
            }

            currentFaceSize /= factor;
        }

        nms(totalBoxes, 0.7f, "Union");
        boundingBoxRegression(totalBoxes);

        return updateBoxes(totalBoxes);
    }

    private void pNetForward(Bitmap bitmap, float[][][][] prob1, float[][][][] conv4_2_BiasAdd) {
        float[][][] img = MyUtil.normalizeImage(bitmap);
        float[][][][] pNetIn = new float[1][][][];
        pNetIn[0] = img;
        pNetIn = MyUtil.transposeBatch(pNetIn);

        Map<Integer, Object> outputs = new HashMap<>();
        outputs.put(pProbIndex, prob1);
        outputs.put(pBoxIndex, conv4_2_BiasAdd);

        pInterpreter.runForMultipleInputsOutputs(new Object[] { pNetIn }, outputs);
    }

    private void generateBoxes(float[][][][] prob1, float[][][][] conv4_2_BiasAdd, float scale, Vector<Box> boxes) {
        int h = prob1[0].length;
        int w = prob1[0][0].length;

        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                float score = prob1[0][y][x][1];
                if (score > pNetThreshold) {
                    Box box = new Box();
                    box.score = score;
                    box.box[0] = Math.round((x * 2) / scale);
                    box.box[1] = Math.round((y * 2) / scale);
                    box.box[2] = Math.round((x * 2 + 11) / scale);
                    box.box[3] = Math.round((y * 2 + 11) / scale);
                    System.arraycopy(conv4_2_BiasAdd[0][y][x], 0, box.bbr, 0, 4);
                    boxes.addElement(box);
                }
            }
        }
    }

    private void nms(Vector<Box> boxes, float threshold, String method) {
        for (int i = 0; i < boxes.size(); i++) {
            Box box = boxes.get(i);
            if (!box.deleted) {
                for (int j = i + 1; j < boxes.size(); j++) {
                    Box box2 = boxes.get(j);
                    if (!box2.deleted) {
                        int x1 = Math.max(box.box[0], box2.box[0]);
                        int y1 = Math.max(box.box[1], box2.box[1]);
                        int x2 = Math.min(box.box[2], box2.box[2]);
                        int y2 = Math.min(box.box[3], box2.box[3]);
                        if (x2 < x1 || y2 < y1) continue;
                        int areaIoU = (x2 - x1 + 1) * (y2 - y1 + 1);
                        float iou = 0f;
                        if (method.equals("Union")) {
                            iou = (1.0f * areaIoU) / (box.area() + box2.area() - areaIoU);
                        } else if (method.equals("Min")) {
                            iou = (1.0f * areaIoU) / (Math.min(box.area(), box2.area()));
                        }
                        if (iou >= threshold) {
                            if (box.score > box2.score) {
                                box2.deleted = true;
                            } else {
                                box.deleted = true;
                            }
                        }
                    }
                }
            }
        }
    }

    private void boundingBoxRegression(Vector<Box> boxes) {
        for (int i = 0; i < boxes.size(); i++) {
            boxes.get(i).calibrate();
        }
    }

    /**
     * Crops every box to {@code size}, dropping any box whose rect falls
     * outside the bitmap. Returns the surviving box indices so that the caller
     * can map network outputs back to the right box.
     */
    private List<Integer> buildBatch(Bitmap bitmap, Vector<Box> boxes, int size, float[][][][] out) {
        List<Integer> kept = new ArrayList<>(boxes.size());
        for (int i = 0; i < boxes.size(); i++) {
            float[][][] crop = MyUtil.cropAndResize(bitmap, boxes.get(i), size);
            if (crop == null) {
                // Out of frame: cannot be evaluated, so it cannot be trusted.
                boxes.get(i).deleted = true;
                continue;
            }
            out[kept.size()] = MyUtil.transposeImage(crop);
            kept.add(i);
        }
        return kept;
    }

    private Vector<Box> rNet(Bitmap bitmap, Vector<Box> boxes) {
        float[][][][] staging = new float[boxes.size()][24][24][3];
        List<Integer> kept = buildBatch(bitmap, boxes, 24, staging);
        if (kept.isEmpty()) {
            return new Vector<>();
        }

        float[][][][] rNetIn = new float[kept.size()][][][];
        System.arraycopy(staging, 0, rNetIn, 0, kept.size());

        float[][] prob1 = new float[kept.size()][2];
        float[][] conv5_2 = new float[kept.size()][4];

        Map<Integer, Object> outputs = new HashMap<>();
        outputs.put(rProbIndex, prob1);
        outputs.put(rBoxIndex, conv5_2);
        rInterpreter.runForMultipleInputsOutputs(new Object[] { rNetIn }, outputs);

        for (int n = 0; n < kept.size(); n++) {
            Box box = boxes.get(kept.get(n));
            box.score = prob1[n][1];
            System.arraycopy(conv5_2[n], 0, box.bbr, 0, 4);
            if (box.score < rNetThreshold) {
                box.deleted = true;
            }
        }

        nms(boxes, 0.7f, "Union");
        boundingBoxRegression(boxes);
        return updateBoxes(boxes);
    }

    private Vector<Box> oNet(Bitmap bitmap, Vector<Box> boxes) {
        float[][][][] staging = new float[boxes.size()][48][48][3];
        List<Integer> kept = buildBatch(bitmap, boxes, 48, staging);
        if (kept.isEmpty()) {
            return new Vector<>();
        }

        float[][][][] oNetIn = new float[kept.size()][][][];
        System.arraycopy(staging, 0, oNetIn, 0, kept.size());

        float[][] prob1 = new float[kept.size()][2];
        float[][] conv6_2 = new float[kept.size()][4];
        float[][] conv6_3 = new float[kept.size()][10];

        Map<Integer, Object> outputs = new HashMap<>();
        outputs.put(oProbIndex, prob1);
        outputs.put(oBoxIndex, conv6_2);
        outputs.put(oLandmarkIndex, conv6_3);
        oInterpreter.runForMultipleInputsOutputs(new Object[] { oNetIn }, outputs);

        for (int n = 0; n < kept.size(); n++) {
            Box box = boxes.get(kept.get(n));
            box.score = prob1[n][1];
            System.arraycopy(conv6_2[n], 0, box.bbr, 0, 4);
            for (int j = 0; j < 5; j++) {
                int x = Math.round(box.left() + (conv6_3[n][j] * box.width()));
                int y = Math.round(box.top() + (conv6_3[n][j + 5] * box.height()));
                box.landmark[j] = new Point(x, y);
            }
            if (box.score < oNetThreshold) {
                box.deleted = true;
            }
        }

        boundingBoxRegression(boxes);
        nms(boxes, 0.7f, "Min");
        return updateBoxes(boxes);
    }

    public static Vector<Box> updateBoxes(Vector<Box> boxes) {
        Vector<Box> b = new Vector<>();
        for (int i = 0; i < boxes.size(); i++) {
            if (!boxes.get(i).deleted) {
                b.addElement(boxes.get(i));
            }
        }
        return b;
    }
}
