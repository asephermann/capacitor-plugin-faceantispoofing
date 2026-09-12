package io.github.asephermann.plugins.faceantispoofing;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/**
 * Guards the crop bounds rule. Without it, a face at the frame edge produces a
 * negative-width rect and Bitmap.createBitmap throws IllegalArgumentException.
 */
public class MyUtilTest {

    @Test
    public void acceptsRectFullyInsideTheImage() {
        assertTrue(MyUtil.isCroppable(100, 100, 10, 10, 40, 40));
    }

    @Test
    public void acceptsRectTouchingTheFarEdge() {
        assertTrue(MyUtil.isCroppable(100, 100, 60, 60, 40, 40));
    }

    @Test
    public void rejectsEmptyRect() {
        assertFalse(MyUtil.isCroppable(100, 100, 10, 10, 0, 0));
    }

    @Test
    public void rejectsNegativeSize() {
        assertFalse(MyUtil.isCroppable(100, 100, 60, 60, -40, -40));
    }

    @Test
    public void rejectsRectPastTheRightEdge() {
        assertFalse(MyUtil.isCroppable(100, 100, 80, 10, 60, 40));
    }

    @Test
    public void rejectsRectPastTheBottomEdge() {
        assertFalse(MyUtil.isCroppable(100, 100, 10, 80, 40, 60));
    }

    @Test
    public void rejectsNegativeOrigin() {
        assertFalse(MyUtil.isCroppable(100, 100, -5, 10, 40, 40));
    }
}
