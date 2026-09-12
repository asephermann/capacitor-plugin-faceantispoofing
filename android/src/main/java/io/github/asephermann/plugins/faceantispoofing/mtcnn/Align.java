package io.github.asephermann.plugins.faceantispoofing.mtcnn;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Matrix;
import android.graphics.Point;

public class Align {

    public static Bitmap face_align(Bitmap img, Point[] landmark) {
        // Calculate the average position of eyes
        int x_left_eye = landmark[0].x;
        int y_left_eye = landmark[0].y;
        int x_right_eye = landmark[1].x;
        int y_right_eye = landmark[1].y;

        // Calculate the angle between the eyes
        double dx = x_right_eye - x_left_eye;
        double dy = y_right_eye - y_left_eye;
        double angle = Math.toDegrees(Math.atan2(dy, dx));

        // Rotate the image to align the eyes horizontally
        Matrix matrix = new Matrix();
        matrix.postRotate((float) -angle, img.getWidth() / 2f, img.getHeight() / 2f);
        Bitmap rotatedImg = Bitmap.createBitmap(img, 0, 0, img.getWidth(), img.getHeight(), matrix, true);

        return rotatedImg;
    }
}
