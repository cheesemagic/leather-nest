#!/usr/bin/env python3
import sys
import json
import math
import cv2
import numpy as np

from _image import read_photo


def fail(message):
    print(message, file=sys.stderr)
    sys.exit(1)


def main():
    if len(sys.argv) not in (6, 7):
        fail(
            "Usage: colour_sample.py <image_path> <roi_x> <roi_y> <roi_w> <roi_h> "
            "[<polygon_px_json>]"
        )

    image_path = sys.argv[1]
    try:
        roi_x, roi_y, roi_w, roi_h = (float(v) for v in sys.argv[2:6])
    except ValueError:
        fail("Region values must be numbers.")

    if not all(math.isfinite(v) for v in (roi_x, roi_y, roi_w, roi_h)):
        fail("Region values must be finite.")

    roi_x, roi_y, roi_w, roi_h = (int(round(v)) for v in (roi_x, roi_y, roi_w, roi_h))
    if roi_w <= 0 or roi_h <= 0:
        fail("Selected region must have positive width and height.")

    # Read in the frame the browser showed the operator; see scripts/_image.py.
    image = read_photo(image_path)
    if image is None:
        fail("Could not read image file.")

    img_h, img_w = image.shape[:2]
    if roi_x < 0 or roi_y < 0 or roi_x + roi_w > img_w or roi_y + roi_h > img_h:
        fail("Selected region falls outside the photo bounds.")

    roi = image[roi_y:roi_y + roi_h, roi_x:roi_x + roi_w]

    # LAB, not RGB: distance in LAB corresponds to what the eye judges as
    # "the same brown", which is the comparison the products spec needs.
    lab = cv2.cvtColor(roi, cv2.COLOR_BGR2LAB).astype(np.float64)

    # With an outline, sample only what is inside it, the way digitize.py
    # already does when it traces the shape itself. Averaging the whole
    # rectangle would mix in however much bench the box happens to contain,
    # and a hide is never rectangular -- on a ragged crocodile skin the
    # corners are nearly all bench.
    if len(sys.argv) == 7:
        try:
            polygon = json.loads(sys.argv[6])
        except json.JSONDecodeError:
            fail("Outline must be valid JSON.")
        if not isinstance(polygon, list) or len(polygon) < 3:
            fail("Outline must be a list of at least three points.")
        try:
            pts = np.array(
                [[int(round(p["x"])) - roi_x, int(round(p["y"])) - roi_y] for p in polygon],
                dtype=np.int32,
            )
        except (TypeError, KeyError, ValueError):
            fail("Every outline point needs a numeric x and y.")

        mask = np.zeros(lab.shape[:2], dtype=np.uint8)
        cv2.fillPoly(mask, [pts], 255)
        if cv2.countNonZero(mask) == 0:
            fail("The outline does not overlap the selected region.")
        mean_l, mean_a, mean_b = cv2.mean(
            cv2.cvtColor(roi, cv2.COLOR_BGR2LAB), mask=mask
        )[:3]
    else:
        mean_l, mean_a, mean_b = lab.reshape(-1, 3).mean(axis=0)

    print(json.dumps({
        # OpenCV packs LAB into 0-255; rescale to the conventional ranges
        # (L*: 0-100, a*/b*: roughly -128..127) so deltas are comparable to
        # published just-noticeable-difference thresholds.
        "l": mean_l * 100 / 255,
        "a": mean_a - 128,
        "b": mean_b - 128,
    }))


if __name__ == "__main__":
    main()
