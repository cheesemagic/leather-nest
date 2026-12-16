import { attachImageOverlay } from './image-overlay.js';
import { boundingBox } from './nesting/geometry.js';

// Shared "look at the outline before it is saved" step.
//
// Three places trace an outline from a photograph: adding a hide,
// re-photographing one after cutting, and adding a component on the Parts
// page. All three used to save whatever came back without showing it, so an
// outline around the bench went in looking exactly like a good one.
//
// This lives in one module rather than three copies on purpose. The last time
// the same few lines were pasted into four scripts, the comment above them
// drifted until it described the opposite of what the code did, and that bug
// survived for months. One copy, one explanation.
//
// It reports and gates; it never edits. The caller still owns its own submit
// button and its own save request.

const CUT_COLOUR = '#FF0000';
const STROKE_WIDTH = 2;

/**
 * Wire up a preview panel and the two-press flow around it.
 *
 * `elements` are the panel's parts; `labels` are what the single primary
 * button says before and after a trace. Returns the small surface a page
 * needs: whether an outline is currently confirmed-pending, how to throw one
 * away, and how to go and get one.
 */
export function createOutlineConfirm({
  wrapper, container, sizeEl, doubtsEl, retraceButton, submitButton,
  traceLabel = 'Trace outline',
  confirmLabel = 'Looks right — save',
}) {
  let traced = null;

  function clear() {
    traced = null;
    wrapper.hidden = true;
    container.innerHTML = '';
    sizeEl.textContent = '';
    doubtsEl.hidden = true;
    doubtsEl.innerHTML = '';
    retraceButton.hidden = true;
    submitButton.textContent = traceLabel;
  }

  function show(result, photo) {
    traced = result;
    wrapper.hidden = false;

    const { img, overlay } = attachImageOverlay(container, URL.createObjectURL(photo), draw);
    overlay.style.cursor = 'default';

    function draw() {
      const ctx = overlay.getContext('2d');
      ctx.clearRect(0, 0, overlay.width, overlay.height);
      if (!result.polygonPx || !result.polygonPx.length) return;
      // polygonPx is in whole-photo pixels and the element is scaled to fit
      // the dialog, so the outline has to be scaled the same way or it would
      // sit beside the piece rather than on it.
      const scaleX = overlay.width / (result.photoWidth || img.naturalWidth);
      const scaleY = overlay.height / (result.photoHeight || img.naturalHeight);
      ctx.beginPath();
      result.polygonPx.forEach((p, i) => {
        const x = p.x * scaleX;
        const y = p.y * scaleY;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.strokeStyle = CUT_COLOUR;
      ctx.lineWidth = STROKE_WIDTH;
      ctx.stroke();
    }
    draw();

    const b = boundingBox(result.polygon);
    sizeEl.textContent =
      `Traced ${Math.round(b.maxX - b.minX)} × ${Math.round(b.maxY - b.minY)} mm.`;

    // Built as text nodes rather than markup. These sentences come back from
    // digitize.py and there is no reason for them to be able to carry HTML.
    doubtsEl.innerHTML = '';
    const reasons = (result.confidence && result.confidence.reasons) || [];
    for (const reason of reasons) {
      const li = document.createElement('li');
      li.textContent = reason;
      doubtsEl.appendChild(li);
    }
    doubtsEl.hidden = reasons.length === 0;

    retraceButton.hidden = false;
    submitButton.textContent = confirmLabel;
  }

  /**
   * Trace, and show the result. Saves nothing.
   *
   * The outline is deliberately not handed on to whatever saves afterwards.
   * The server traces again from the photograph, which costs a second run of
   * the same deterministic work and keeps a measurement the browser could
   * have tampered with out of the record. What the operator confirmed and
   * what gets stored match because the input matches, not because the answer
   * was passed along.
   */
  async function trace({ photo, calibration, region, setStatus }) {
    const formData = new FormData();
    formData.append('photo', photo);
    formData.append('p1x', calibration.p1x);
    formData.append('p1y', calibration.p1y);
    formData.append('p2x', calibration.p2x);
    formData.append('p2y', calibration.p2y);
    formData.append('realDistanceMm', calibration.realDistanceMm);
    if (region) {
      formData.append('roiX', region.roiX);
      formData.append('roiY', region.roiY);
      formData.append('roiWidth', region.roiWidth);
      formData.append('roiHeight', region.roiHeight);
    }

    setStatus('Tracing…');
    submitButton.disabled = true;
    try {
      const response = await fetch('/digitize', { method: 'POST', body: formData });
      const body = await response.json();
      if (!response.ok) {
        setStatus(`Error: ${body.error}`);
        return false;
      }
      show(body, photo);
      setStatus('');
      return true;
    } catch {
      setStatus('Error: could not reach the server. Please try again.');
      return false;
    } finally {
      submitButton.disabled = false;
    }
  }

  return {
    isTraced: () => traced !== null,
    /** What was traced, so a caller can send it on if it traced it itself. */
    result: () => traced,
    clear,
    trace,
    /**
     * Show an outline that was produced somewhere else -- the browser-side
     * tracer in src/sam-trace.js returns the same shape /digitize does, so
     * the panel does not care which produced it.
     */
    show,
  };
}
