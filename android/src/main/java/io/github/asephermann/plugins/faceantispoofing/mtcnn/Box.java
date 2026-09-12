package io.github.asephermann.plugins.faceantispoofing.mtcnn;

import android.graphics.Point;
import android.graphics.Rect;

public class Box {

    public int[] box = new int[4];
    public float score;
    public float[] bbr = new float[4];
    public boolean deleted = false;
    public Point[] landmark = new Point[5];

    public int left() {
        return box[0];
    }

    public int right() {
        return box[2];
    }

    public int top() {
        return box[1];
    }

    public int bottom() {
        return box[3];
    }

    public int width() {
        return box[2] - box[0] + 1;
    }

    public int height() {
        return box[3] - box[1] + 1;
    }

    public Rect transform2Rect() {
        return new Rect(box[0], box[1], box[2], box[3]);
    }

    public int area() {
        return width() * height();
    }

    public void calibrate() {
        int w = width();
        int h = height();
        box[0] = Math.round(box[0] + bbr[0] * w);
        box[1] = Math.round(box[1] + bbr[1] * h);
        box[2] = Math.round(box[2] + bbr[2] * w);
        box[3] = Math.round(box[3] + bbr[3] * h);
    }

    public void toSquareShape() {
        int w = width();
        int h = height();
        int maxSide = Math.max(w, h);
        box[2] = box[0] + maxSide - 1;
        box[3] = box[1] + maxSide - 1;
    }

    /**
     * Clamps the box inside a w x h image. Both corners are clamped: clamping
     * only the far corner leaves box[0] > box[2] for boxes that regression
     * pushed past the right edge, which produces a negative-width crop.
     */
    public void limitSquare(int w, int h) {
        if (box[0] < 0) box[0] = 0;
        if (box[1] < 0) box[1] = 0;
        if (box[0] > w - 1) box[0] = w - 1;
        if (box[1] > h - 1) box[1] = h - 1;
        if (box[2] >= w) box[2] = w - 1;
        if (box[3] >= h) box[3] = h - 1;
        if (box[2] < box[0]) box[2] = box[0];
        if (box[3] < box[1]) box[3] = box[1];
    }
}
