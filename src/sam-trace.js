// Trace a hide's outline by pointing at it, using Segment Anything in the
// browser on the machine's own GPU.
//
// Why this exists at all: scripts/digitize.py thresholds the photograph and
// takes the largest surviving blob. On twelve of this project's own
// photographs it outlined the bench, a tray or a tape measure every single
// time, and passed its own quality check while doing it (see the 2026-11-23
// spike findings). Otsu has no notion of "object" -- only of light and dark,
// and a scaled hide in raking light is both. SAM was trained to answer a
// different question: what is one whole thing here. Pointed at a skin it
// follows a crocodile's ragged leg edge.
//
// WebGPU with the fp32 weights, measured on an M1 Max, 2026-12-16:
//
//     backend   weights   load     per click
//     wasm      fp32      3.1 s      4.8 s
//     wasm      int8      1.0 s      4.8 s
//     webgpu    fp32      0.6 s      1.1 s     <- this
//     webgpu    int8      0.6 s      2.4 s
//
// The int8 weights are SLOWER on the GPU, which is the opposite of the
// obvious guess: the GPU has to unpack them before it can do the fp32
// arithmetic it is actually built for. int8 still loads faster, because
// there is less to download, but that is a first-visit win and not a
// per-click one. Do not "optimise" this to int8 without measuring again.

import {
  SamModel, AutoProcessor, RawImage, env,
} from '/node_modules/@huggingface/transformers/dist/transformers.web.js';

const MODEL_ID = 'Xenova/slimsam-77-uniform';

// Longest edge of the copy the model actually sees. SAM works at roughly this
// size internally, so anything larger is thrown away after being paid for.
const WORKING_EDGE_PX = 1280;

// Served out of node_modules like the clipper build. The WebGPU backend
// still loads a WebAssembly helper, and without this it looks for it beside
// the transformers bundle and quietly fails to find it.
env.allowLocalModels = false;
env.backends.onnx.wasm.wasmPaths = '/node_modules/onnxruntime-web/dist/';

let loading = null;

/** Load once per page and keep it; the weights are ~40 MB over the network. */
export function loadSam() {
  if (!loading) {
    loading = (async () => {
      const [model, processor] = await Promise.all([
        SamModel.from_pretrained(MODEL_ID, { dtype: 'fp32', device: 'webgpu' }),
        AutoProcessor.from_pretrained(MODEL_ID),
      ]);
      return { model, processor };
    })().catch((err) => {
      // Let the next attempt try again rather than caching the failure.
      loading = null;
      throw err;
    });
  }
  return loading;
}

export function webgpuAvailable() {
  return typeof navigator !== 'undefined' && 'gpu' in navigator;
}

/**
 * Trace whatever the operator pointed at.
 *
 * `point` is in whole-photo pixels. Returns the same shape /digitize returns,
 * so the confirm panel and everything downstream of it stay unchanged:
 * polygon in millimetres normalized to its own bounding box, polygonPx in
 * photo pixels for drawing, and a confidence report.
 */
export async function traceAtPoint({ photoUrl, point, mmPerPx }) {
  const { model, processor } = await loadSam();
  const full = await RawImage.read(photoUrl);

  // Work from a downscaled copy. SAM resizes whatever it is handed to about
  // a thousand pixels on its longest side anyway, so feeding it a 24-megapixel
  // phone photograph buys no detail and costs real time: measured on an M1
  // Max, a click on the full-size original took 3.0 s against 1.1 s on a
  // 1280px copy, and all of the difference was handling the pixels rather
  // than running the model.
  //
  // The outline is scaled back to full-photo pixels below, so nothing
  // downstream sees the smaller frame.
  const scale = Math.min(1, WORKING_EDGE_PX / Math.max(full.width, full.height));
  const image = scale < 1
    ? await full.resize(Math.round(full.width * scale), Math.round(full.height * scale))
    : full;

  const inputs = await processor(image, {
    input_points: [[[point.x * scale, point.y * scale]]],
  });
  const outputs = await model(inputs);
  const masks = await processor.post_process_masks(
    outputs.pred_masks, inputs.original_sizes, inputs.reshaped_input_sizes,
  );

  // SAM proposes three masks at different granularities -- roughly a part, a
  // sub-part and the whole object -- and scores each. Take the best-scoring.
  const scores = Array.from(outputs.iou_scores.data);
  let best = 0;
  for (let i = 1; i < scores.length; i++) if (scores[i] > scores[best]) best = i;

  const tensor = masks[0];
  const [, , h, w] = tensor.dims;
  const offset = best * w * h;
  const inside = (x, y) => Boolean(tensor.data[offset + y * w + x]);

  const points = traceBoundary(inside, w, h);
  if (points.length < 3) {
    throw new Error('That point did not land on anything the tracer could outline. Try clicking nearer the middle of the hide.');
  }

  // Back to whole-photo pixels: the mask is in the working frame, which is
  // itself a scaled copy of the photograph.
  const scaleX = full.width / w;
  const scaleY = full.height / h;
  const polygonPx = points.map((p) => ({
    x: Math.round(p.x * scaleX),
    y: Math.round(p.y * scaleY),
  }));

  const mm = polygonPx.map((p) => ({ x: p.x * mmPerPx, y: p.y * mmPerPx }));
  const minX = Math.min(...mm.map((p) => p.x));
  const minY = Math.min(...mm.map((p) => p.y));
  const polygon = mm.map((p) => ({ x: p.x - minX, y: p.y - minY }));

  let on = 0;
  for (let i = 0; i < w * h; i++) if (tensor.data[offset + i]) on++;

  return {
    polygon,
    polygonPx,
    photoWidth: full.width,
    photoHeight: full.height,
    source: 'sam',
    confidence: buildConfidence({
      score: scores[best],
      coverage: on / (w * h),
      polygonPx,
      photoWidth: full.width,
      photoHeight: full.height,
    }),
  };
}

// How far apart the kept boundary points are, in mask pixels. The mask is
// about a thousand pixels across, so every third step is still finer than the
// half-millimetre the rest of the pipeline simplifies to, and it keeps the
// stored outline to a few hundred points instead of a few thousand.
const BOUNDARY_STRIDE = 3;

/**
 * Walk the outside edge of the mask and return it as a ring.
 *
 * Moore neighbourhood tracing: find a pixel on the edge, then keep turning
 * around the current pixel from where you came until the next edge pixel
 * turns up, and repeat until you are back at the start. Only the largest
 * region is followed, so a stray speck somewhere else in the mask cannot
 * become the outline.
 */
function traceBoundary(inside, w, h) {
  let start = null;
  for (let y = 0; y < h && !start; y++) {
    for (let x = 0; x < w; x++) {
      if (inside(x, y)) { start = { x, y }; break; }
    }
  }
  if (!start) return [];

  // Clockwise from "west", the direction tracing conventionally resumes from.
  const N = [[-1, 0], [-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1]];
  const ring = [];
  let current = start;
  let backtrack = 0;
  const limit = 8 * w * h;

  for (let steps = 0; steps < limit; steps++) {
    ring.push(current);
    let next = null;
    for (let i = 1; i <= 8; i++) {
      const dir = (backtrack + i) % 8;
      const nx = current.x + N[dir][0];
      const ny = current.y + N[dir][1];
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || !inside(nx, ny)) continue;
      next = { x: nx, y: ny };
      // Resume the search from just behind where we came in, so the walk
      // hugs the edge instead of cutting across the inside.
      backtrack = (dir + 5) % 8;
      break;
    }
    if (!next) break;
    if (next.x === start.x && next.y === start.y && ring.length > 2) break;
    current = next;
  }

  const thinned = ring.filter((_, i) => i % BOUNDARY_STRIDE === 0);
  return thinned.length >= 3 ? thinned : ring;
}

/**
 * The same doubts digitize.py reports, asked of a SAM mask.
 *
 * SAM cannot disagree with itself the way six thresholding attempts can, so
 * the "readings disagreed" reason has no counterpart here. What does carry
 * over is the edge check -- a mask that runs off the photograph is as likely
 * to be the bench as a threshold blob that does.
 */
function buildConfidence({ score, coverage, polygonPx, photoWidth, photoHeight }) {
  const xs = polygonPx.map((p) => p.x);
  const ys = polygonPx.map((p) => p.y);
  const edges =
    (Math.min(...xs) <= 1 ? 1 : 0) +
    (Math.min(...ys) <= 1 ? 1 : 0) +
    (Math.max(...xs) >= photoWidth - 2 ? 1 : 0) +
    (Math.max(...ys) >= photoHeight - 2 ? 1 : 0);

  const reasons = [];
  if (edges) {
    reasons.push(
      `the outline runs into ${edges} edge${edges > 1 ? 's' : ''} of the photo, ` +
      'so it may be tracing the bench rather than the piece',
    );
  }
  // Measured on this project's photographs: a hide on a bench covered 9% to
  // 55% of the frame. Below a couple of percent the click landed on a single
  // scale or a buckle; above about three quarters it has taken in the bench.
  if (coverage < 0.02) {
    reasons.push('the outline covers very little of the photo, so the click may have landed on a detail rather than the whole hide');
  }
  if (coverage > 0.75) {
    reasons.push('the outline covers most of the photo, so it may have taken in the bench as well as the hide');
  }

  return {
    certain: reasons.length === 0,
    reasons,
    areaPct: Math.round(coverage * 1000) / 10,
    samScore: Math.round(score * 1000) / 1000,
    edgesTouched: edges,
  };
}
