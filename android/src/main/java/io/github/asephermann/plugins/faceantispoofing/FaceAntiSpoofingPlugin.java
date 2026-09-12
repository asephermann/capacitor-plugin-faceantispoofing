package io.github.asephermann.plugins.faceantispoofing;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Rect;
import android.net.Uri;
import android.util.Base64;
import android.util.Log;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import io.github.asephermann.plugins.faceantispoofing.mtcnn.Align;
import io.github.asephermann.plugins.faceantispoofing.mtcnn.Box;
import io.github.asephermann.plugins.faceantispoofing.mtcnn.MTCNN;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Vector;

@CapacitorPlugin(name = "FaceAntiSpoofing")
public class FaceAntiSpoofingPlugin extends Plugin {

    private static final String TAG = "FaceAntiSpoofing";

    private FaceAntiSpoofing faceAntiSpoofing;
    private MTCNN mtcnn;

    /** Why the last load attempt failed, surfaced to JS instead of only being logged. */
    private String loadError;

    @Override
    public void load() {
        super.load();
        loadModels();
    }

    /**
     * Loads both models, recording the failure reason instead of swallowing it.
     * Safe to call again: a failed load leaves the fields null so the next
     * detect() can retry.
     */
    private synchronized boolean loadModels() {
        if (faceAntiSpoofing != null && mtcnn != null) {
            return true;
        }
        try {
            faceAntiSpoofing = new FaceAntiSpoofing(getContext().getAssets());
            mtcnn = new MTCNN(getContext().getAssets());
            loadError = null;
            Log.d(TAG, "Models loaded successfully");
            return true;
        } catch (IOException | IllegalStateException | RuntimeException e) {
            faceAntiSpoofing = null;
            mtcnn = null;
            loadError = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
            Log.e(TAG, "Failed to load models", e);
            return false;
        }
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        boolean ok = loadModels();
        JSObject ret = new JSObject();
        ret.put("available", ok);
        ret.put("message", ok ? "" : "Failed to load models: " + loadError);
        call.resolve(ret);
    }

    @PluginMethod
    public void detect(PluginCall call) {
        String image = call.getString("image");

        if (image == null || image.isEmpty()) {
            call.reject("Image data is required");
            return;
        }

        // Retry the load here: a transient failure at plugin-load time used to
        // kill the plugin for the whole process lifetime.
        if (!loadModels()) {
            call.reject("Models not loaded: " + loadError);
            return;
        }

        float threshold = call.getFloat("threshold", FaceAntiSpoofing.THRESHOLD);
        int laplacianThreshold = call.getInt("laplacianThreshold", FaceAntiSpoofing.LAPLACIAN_THRESHOLD);
        boolean rejectMultipleFaces = Boolean.TRUE.equals(call.getBoolean("rejectMultipleFaces", false));

        Bitmap bitmap = null;
        try {
            bitmap = decodeImage(image);
            if (bitmap == null) {
                call.reject("Failed to decode image");
                return;
            }

            DetectionResult result = performAntiSpoofing(bitmap, threshold, laplacianThreshold, rejectMultipleFaces);
            call.resolve(result.toJSObject());
        } catch (Exception e) {
            Log.e(TAG, "Error during detection", e);
            call.reject("Error during detection: " + e.getMessage());
        } finally {
            if (bitmap != null && !bitmap.isRecycled()) {
                bitmap.recycle();
            }
        }
    }

    private Bitmap decodeImage(String imageData) throws IOException {
        if (imageData.startsWith("data:image/")) {
            int commaIndex = imageData.indexOf(',');
            if (commaIndex != -1) {
                imageData = imageData.substring(commaIndex + 1);
            }
            return decodeBase64(imageData);
        } else if (imageData.startsWith("content://")) {
            // Photo pickers and @capacitor/camera hand back content:// URIs,
            // which cannot be opened as plain files.
            Uri uri = Uri.parse(imageData);
            try (InputStream is = getContext().getContentResolver().openInputStream(uri)) {
                return is == null ? null : BitmapFactory.decodeStream(is);
            } catch (SecurityException e) {
                throw new IOException("No permission to read " + imageData, e);
            }
        } else if (imageData.startsWith("file://")) {
            String path = Uri.parse(imageData).getPath();
            return decodeFile(new File(path != null ? path : imageData.substring(7)));
        } else if (imageData.startsWith("/")) {
            return decodeFile(new File(imageData));
        } else {
            return decodeBase64(imageData);
        }
    }

    private Bitmap decodeFile(File file) throws IOException {
        if (!file.exists()) {
            return null;
        }
        try (FileInputStream fis = new FileInputStream(file)) {
            return BitmapFactory.decodeStream(fis);
        }
    }

    private Bitmap decodeBase64(String data) {
        try {
            byte[] decoded = Base64.decode(data, Base64.DEFAULT);
            return BitmapFactory.decodeByteArray(decoded, 0, decoded.length);
        } catch (IllegalArgumentException e) {
            // Not valid base64 — treated the same as an undecodable image.
            return null;
        }
    }

    private DetectionResult performAntiSpoofing(Bitmap bitmap, float threshold, int laplacianThreshold, boolean rejectMultipleFaces) {
        // First pass: locate a face so we know how to rotate the image upright.
        Vector<Box> boxes = mtcnn.detectFaces(bitmap, Math.max(1, bitmap.getWidth() / 8));
        if (boxes.isEmpty()) {
            return DetectionResult.noFace(0);
        }

        Bitmap aligned = Align.face_align(bitmap, bestBox(boxes).landmark);
        try {
            // Second pass: the rotation moved every landmark, so the box has to
            // be recomputed against the aligned image before cropping.
            boxes = mtcnn.detectFaces(aligned, Math.max(1, aligned.getWidth() / 8));
            if (boxes.isEmpty()) {
                return DetectionResult.noFace(0);
            }
            if (rejectMultipleFaces && boxes.size() > 1) {
                return DetectionResult.multipleFaces(boxes.size());
            }

            int faceCount = boxes.size();
            Box box = bestBox(boxes);
            box.toSquareShape();
            box.limitSquare(aligned.getWidth(), aligned.getHeight());

            Rect rect = box.transform2Rect();
            if (!MyUtil.isCroppable(aligned, rect)) {
                return DetectionResult.outOfFrame(faceCount);
            }

            Bitmap crop = MyUtil.crop(aligned, rect);
            try {
                int laplace = faceAntiSpoofing.laplacian(crop);
                if (laplace < laplacianThreshold) {
                    return DetectionResult.blurry(laplace, laplacianThreshold, faceCount);
                }

                float score = faceAntiSpoofing.antiSpoofing(crop);
                return DetectionResult.classified(score, threshold, faceCount);
            } finally {
                if (crop != aligned && !crop.isRecycled()) {
                    crop.recycle();
                }
            }
        } finally {
            if (aligned != bitmap && !aligned.isRecycled()) {
                aligned.recycle();
            }
        }
    }

    /**
     * Picks the most confident detection. The vector is ordered by the scale
     * pyramid, not by score, so get(0) used to be able to return a bystander's
     * face instead of the subject's.
     */
    private static Box bestBox(Vector<Box> boxes) {
        Box best = boxes.get(0);
        for (int i = 1; i < boxes.size(); i++) {
            if (boxes.get(i).score > best.score) {
                best = boxes.get(i);
            }
        }
        return best;
    }

    private static class DetectionResult {

        boolean error = false;
        boolean liveness = false;
        float score = 0;
        float threshold = 0;
        String message = "";
        String reason = "";
        int faceCount = 0;

        static DetectionResult noFace(int faceCount) {
            DetectionResult r = new DetectionResult();
            r.error = true;
            r.reason = "no-face";
            r.faceCount = faceCount;
            r.message = "No faces detected";
            return r;
        }

        static DetectionResult multipleFaces(int faceCount) {
            DetectionResult r = new DetectionResult();
            r.error = true;
            r.reason = "multiple-faces";
            r.faceCount = faceCount;
            r.message = "Multiple faces detected. Please make sure only one person is in frame.";
            return r;
        }

        static DetectionResult outOfFrame(int faceCount) {
            DetectionResult r = new DetectionResult();
            r.error = true;
            r.reason = "out-of-frame";
            r.faceCount = faceCount;
            r.message = "Face is outside the frame. Please center your face and try again.";
            return r;
        }

        static DetectionResult blurry(int laplace, int laplacianThreshold, int faceCount) {
            DetectionResult r = new DetectionResult();
            r.error = false;
            r.liveness = false;
            r.score = laplace;
            r.threshold = laplacianThreshold;
            r.reason = "blurry";
            r.faceCount = faceCount;
            r.message = "Image is too blurry. Please try again in better light.";
            return r;
        }

        static DetectionResult classified(float score, float threshold, int faceCount) {
            DetectionResult r = new DetectionResult();
            r.error = false;
            r.score = score;
            r.threshold = threshold;
            r.faceCount = faceCount;
            // Low score means real: the model outputs a spoof confidence.
            r.liveness = score < threshold;
            r.reason = r.liveness ? "live" : "spoof";
            r.message = r.liveness ? "" : "Sorry, we can't find a face or indicate that the photo is real.";
            return r;
        }

        JSObject toJSObject() {
            JSObject o = new JSObject();
            o.put("error", error);
            o.put("liveness", liveness);
            o.put("score", String.valueOf(score));
            o.put("threshold", String.valueOf(threshold));
            o.put("message", message);
            o.put("scoreValue", score);
            o.put("thresholdValue", threshold);
            o.put("reason", reason);
            o.put("faceCount", faceCount);
            return o;
        }
    }
}
