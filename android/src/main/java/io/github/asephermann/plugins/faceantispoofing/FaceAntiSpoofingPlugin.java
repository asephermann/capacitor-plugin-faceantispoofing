package io.github.asephermann.plugins.faceantispoofing;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;
import android.util.Log;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.util.Vector;

import io.github.asephermann.plugins.faceantispoofing.mtcnn.Align;
import io.github.asephermann.plugins.faceantispoofing.mtcnn.Box;
import io.github.asephermann.plugins.faceantispoofing.mtcnn.MTCNN;

@CapacitorPlugin(name = "FaceAntiSpoofing")
public class FaceAntiSpoofingPlugin extends Plugin {

    private static final String TAG = "FaceAntiSpoofing";

    private FaceAntiSpoofing faceAntiSpoofing;
    private MTCNN mtcnn;

    @Override
    public void load() {
        super.load();
        try {
            faceAntiSpoofing = new FaceAntiSpoofing(getContext().getAssets());
            mtcnn = new MTCNN(getContext().getAssets());
            Log.d(TAG, "Models loaded successfully");
        } catch (IOException e) {
            Log.e(TAG, "Failed to load models", e);
        }
    }

    @PluginMethod
    public void detect(PluginCall call) {
        String image = call.getString("image");

        if (image == null || image.isEmpty()) {
            call.reject("Image data is required");
            return;
        }

        if (faceAntiSpoofing == null || mtcnn == null) {
            call.reject("Models not loaded. Please ensure the plugin is properly initialized.");
            return;
        }

        try {
            Bitmap bitmap = decodeImage(image);
            if (bitmap == null) {
                call.reject("Failed to decode image");
                return;
            }

            DetectionResult result = performAntiSpoofing(bitmap);
            call.resolve(resultToJSObject(result));
        } catch (Exception e) {
            Log.e(TAG, "Error during detection", e);
            call.reject("Error during detection: " + e.getMessage());
        }
    }

    private Bitmap decodeImage(String imageData) throws IOException {
        // Check if it's a base64 string or file path
        if (imageData.startsWith("data:image/")) {
            // Remove data URI prefix if present
            int commaIndex = imageData.indexOf(',');
            if (commaIndex != -1) {
                imageData = imageData.substring(commaIndex + 1);
            }
            byte[] decodedString = Base64.decode(imageData, Base64.DEFAULT);
            return BitmapFactory.decodeByteArray(decodedString, 0, decodedString.length);
        } else if (imageData.startsWith("file://")) {
            String filePath = imageData.substring(7);
            File file = new File(filePath);
            if (file.exists()) {
                FileInputStream fis = new FileInputStream(file);
                Bitmap bitmap = BitmapFactory.decodeStream(fis);
                fis.close();
                return bitmap;
            }
        } else if (imageData.startsWith("/")) {
            // Handle absolute file paths (e.g., /data/user/0/...)
            File file = new File(imageData);
            if (file.exists()) {
                FileInputStream fis = new FileInputStream(file);
                Bitmap bitmap = BitmapFactory.decodeStream(fis);
                fis.close();
                return bitmap;
            }
        } else {
            // Try as base64
            byte[] decodedString = Base64.decode(imageData, Base64.DEFAULT);
            return BitmapFactory.decodeByteArray(decodedString, 0, decodedString.length);
        }
        return null;
    }

    private DetectionResult performAntiSpoofing(Bitmap bitmap) {
        DetectionResult result = new DetectionResult();

        if (bitmap == null) {
            result.error = true;
            result.message = "Please detect face first";
            return result;
        }

        Bitmap bitmapTemp1 = bitmap.copy(bitmap.getConfig(), false);
        Vector<Box> boxes1 = mtcnn.detectFaces(bitmapTemp1, bitmapTemp1.getWidth() / 8);

        if (boxes1.size() == 0) {
            result.error = true;
            result.message = "No faces detected";
            return result;
        }

        Box box1 = boxes1.get(0);
        bitmapTemp1 = Align.face_align(bitmapTemp1, box1.landmark);
        boxes1 = mtcnn.detectFaces(bitmapTemp1, bitmapTemp1.getWidth() / 8);

        if (boxes1.size() == 0) {
            result.error = true;
            result.message = "No faces detected";
            return result;
        }

        box1 = boxes1.get(0);
        box1.toSquareShape();
        box1.limitSquare(bitmapTemp1.getWidth(), bitmapTemp1.getHeight());
        android.graphics.Rect rect1 = box1.transform2Rect();
        Bitmap bitmapCrop1 = MyUtil.crop(bitmapTemp1, rect1);

        int laplace2 = faceAntiSpoofing.laplacian(bitmapCrop1);

        if (laplace2 < FaceAntiSpoofing.LAPLACIAN_THRESHOLD) {
            result.error = false;
            result.score = String.valueOf(laplace2);
            result.threshold = String.valueOf(FaceAntiSpoofing.LAPLACIAN_THRESHOLD);
            result.liveness = false;
            result.message = "";
        } else {
            float score2 = faceAntiSpoofing.antiSpoofing(bitmapCrop1);
            if (score2 < FaceAntiSpoofing.THRESHOLD) {
                result.error = false;
                result.score = String.valueOf(score2);
                result.threshold = String.valueOf(FaceAntiSpoofing.THRESHOLD);
                result.liveness = true;
                result.message = "";
            } else {
                result.error = false;
                result.score = String.valueOf(score2);
                result.threshold = String.valueOf(FaceAntiSpoofing.THRESHOLD);
                result.liveness = false;
                result.message = "Sorry, we can't find a face or indicate that the photo is real.";
            }
        }

        return result;
    }

    private JSObject resultToJSObject(DetectionResult result) {
        JSObject jsObject = new JSObject();
        jsObject.put("error", result.error);
        jsObject.put("liveness", result.liveness);
        jsObject.put("score", result.score);
        jsObject.put("threshold", result.threshold);
        jsObject.put("message", result.message);
        return jsObject;
    }

    private static class DetectionResult {
        boolean error = false;
        boolean liveness = false;
        String score = "0";
        String threshold = "0";
        String message = "";
    }
}
