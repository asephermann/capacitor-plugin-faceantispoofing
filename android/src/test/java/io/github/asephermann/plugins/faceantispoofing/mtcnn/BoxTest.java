package io.github.asephermann.plugins.faceantispoofing.mtcnn;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/**
 * Pure JVM tests for the box geometry. These are the calculations that decide
 * which pixels reach the model, and they need no Android runtime.
 */
public class BoxTest {

    @Test
    public void limitSquareClampsBothCorners() {
        Box box = new Box();
        // Bounding box regression can push a box entirely past the right edge.
        box.box = new int[] { 120, 130, 200, 210 };
        box.limitSquare(100, 100);

        assertTrue("left must stay inside", box.box[0] >= 0 && box.box[0] < 100);
        assertTrue("top must stay inside", box.box[1] >= 0 && box.box[1] < 100);
        assertTrue("right must not fall left of left", box.box[2] >= box.box[0]);
        assertTrue("bottom must not rise above top", box.box[3] >= box.box[1]);
        assertTrue("width must be positive", box.width() > 0);
        assertTrue("height must be positive", box.height() > 0);
    }

    @Test
    public void limitSquareLeavesInteriorBoxAlone() {
        Box box = new Box();
        box.box = new int[] { 10, 20, 40, 50 };
        box.limitSquare(100, 100);

        assertEquals(10, box.box[0]);
        assertEquals(20, box.box[1]);
        assertEquals(40, box.box[2]);
        assertEquals(50, box.box[3]);
    }

    @Test
    public void toSquareShapeUsesLongestSide() {
        Box box = new Box();
        box.box = new int[] { 0, 0, 9, 19 }; // 10 x 20
        box.toSquareShape();

        assertEquals(20, box.width());
        assertEquals(20, box.height());
    }

    @Test
    public void calibrateAppliesRegressionOffsets() {
        Box box = new Box();
        box.box = new int[] { 0, 0, 9, 9 }; // 10 x 10
        box.bbr = new float[] { 0.19f, 0.19f, 0f, 0f };
        box.calibrate();

        // 0 + 0.19 * 10 = 1.9, rounded to 2 — not truncated to 1.
        assertEquals(2, box.box[0]);
        assertEquals(2, box.box[1]);
    }
}
