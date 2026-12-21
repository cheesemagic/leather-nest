# Handoff

**Last updated: 2026-12-21.** Keep this file current rather than adding dated copies.

Paste the block below into a new session, or just say "read `docs/handoff.md`".
It assumes `CLAUDE.md` is already loaded, so it carries only what that file
does not: the state of play and what is open.

---

Picking up leather-nest (`~/leather-nest`) where the last session left off.
625 tests passing (`npm test`, 2026-12-21). Don't redo any of the below.

The durable project knowledge lives in `AGENTS.md` (rules), `ARCHITECTURE.md`
(what is actually built), `DECISIONS.md` (why), `TEST_PLAN.md` (invariants and
known gaps) and `SECURITY.md` (audit and the production gate). Read those
before this file.

## What changed since the last handoff (late September)

**Tracing a hide** (2026-11-23 to 2026-12-16):
- **The old tracer does not work on real photos.** `scripts/digitize.py`
  thresholds the image, and on twelve of the project's own photos it outlined
  the bench, a tray or a tape measure every time, while passing its own
  quality check. Spike:
  `docs/superpowers/specs/2026-11-23-sam-browser-segmentation-spike-findings.md`.
  Caveat recorded there: none of the twelve was shot the way `digitize.py`
  asks for. Whether it works on its own instructions has not been tested.
- **Adding a hide now uses Segment Anything (SAM)** in the browser. The
  operator clicks the hide; the model outlines it. It needs WebGPU, at about
  1.1 s a click on an M1 Max. Without WebGPU, or if the model fails to load,
  the page falls back to `digitize.py`. This is the first time an outline
  arrives *from* the browser. Why that is allowed, and the three costs (a
  third runtime package, ~480 MB `node_modules`, the trust change), are in
  `DECISIONS.md`.
- **The browser says which pixels are the hide; the server works out the
  size.** The first version stored the browser's millimetres as given. Since
  2026-12-21 the server converts the pixels with the calibration itself and
  ignores any millimetres sent (`DECISIONS.md`, amendment to 2026-12-16).
- **Every path that saves a traced outline now makes the operator confirm
  it.** That covers adding a hide, re-photographing one, and Parts in photo
  mode. The first press draws the outline on the photo with its size and any
  doubts; the second press saves. Shared code is `src/outline-preview.js`.
  Re-photographing and Parts still use `digitize.py`, not SAM.
- **`digitize.py` reports how much to trust its answer** (a `confidence`
  object). It is a report, not a gate. No signal measured separates good
  outlines from bad cleanly, so there is no limit to set.
- **Fixed: portrait phone photos were read sideways.** The scripts read raw
  sensor pixels while the browser sent coordinates in the upright frame. This
  put outlines in the wrong place and turned them a quarter turn, but never
  changed their size. All scripts now use `read_photo()` in
  `scripts/_image.py`. **A hide digitized before 2026-11-23 may still hold a
  rotated outline.** Nothing migrates them; re-digitize one that looks wrong.
- Colour is sampled from inside the outline, not from its bounding box (whose
  corners are mostly bench).

**At the makerspace** (2026-10-10 to 2026-10-12):
- The laser class happened, and one piece was cut: a 56.9 mm square patch on
  the 150W Boss, from LightBurn. It was not made by this program. Answers,
  machine facts and the house workflow are in `docs/laser-class-questions.md`.
- That square measured **2.1 and 2.9 mm short** in its two directions: roughly
  ten times a plausible kerf. It is not recorded as kerf. The leading
  explanation is that the leather shrank. The next test is the same square in
  card and in un-engraved leather, all three measured with calipers.
- `docs/first-laser-job.md` is the checklist for the first real job from this
  program. It has not been used yet.
- Settled: no tannage field; the target machines are the Boss LS-3655 (150W)
  and an 80W Red Sail, both on LightBurn (`DECISIONS.md`, 2026-10-10).

## What was already built before that

- **Hide capture**: photograph, outline, colour-sample, measure for matching,
  re-digitize after cutting, edit operator-set fields.
- **Matching**: `cut` and `finish` are hard gates. Colour difference is
  CIEDE2000 and ranks pairs without gating them. There is one shared species
  list of 19.
- **Library and products**: delete behind a confirmation; six sort orders;
  products carry `demand`; `nestAcrossHides` spills an order across several
  hides.
- `docs/reference/leather-swatches.json` holds the supplier catalogue: 39
  charts, 413 swatches, 152 colour names. It is confidential.

## Read this before proposing nesting work

**The "concave NFP gap" does not exist.** clipper's `MinkowskiSum` is exact for
concave parts. It has been measured twice, most recently 12.1% tighter than the
convex hull's NFP on a deep L. A stale comment claiming otherwise cost two
sessions already (commit `9ff78a9`). `test/nfp.test.js` guards the real
behaviour.

The real limitation is the greedy first-fit search. That is "stage two" in
`docs/superpowers/specs/2026-09-21-packing-density-design.md`, deliberately
deferred until exotics are actually being cut.

## Open, in rough priority order

1. **Cut the first job from this program.** Follow `docs/first-laser-job.md`
   on a piece of scrap. It is the only real test of priority 1, and nothing
   in the chain has been checked against cut leather: not the SAM outline,
   not the 1 mm clearance, not the paper-template registration. This is a
   makerspace trip, not a coding job.
2. **Measure kerf, and find out why the class square came out short.** Use
   the card / un-engraved leather / calipers test above. `DEFAULT_KERF_MM`
   stays 0 until a square cut from stable material has been measured.
3. **Try the SAM tracer on real scrap before trusting it.** It has been
   measured on photos and in a browser, not on a hide that was then cut.
   Also, it only runs where WebGPU does. On any other machine the page falls
   back to the tracer that is known to fail.
4. **The colour threshold is still unset.** The question is whether the
   published CIE bands (<1 imperceptible, 2–3.5 practical tolerance, >5
   clearly different) are the right line for leather. It needs Andrew to add
   real hide pairs and give a verdict on which he would accept, including one
   genuine close call.
5. **Pooling hides of one colour for a product.** Andrew wants this. The
   nesting half exists (`nestAcrossHides`). It is blocked on #4.
6. **Magna: no answers are recorded.** `docs/magna-visit.md` has a brief, the
   questions and empty *Answer:* slots, and `docs/magna-visit-brief.pdf` was
   added 2026-11-10. Whether the visit happened is unknown to the repo. If it
   did, the answers and photos need writing down.
7. **The taxonomy is mostly modelled.** `cut` and `finish` have landed, and
   `finish` is one field that already covers gloss, treatment and grain
   (matte / glossy / suede / hand-painted / pebble grain / hand-painted
   two-tone / nappa — `src/skins/finishes.js`; `semi-gloss` is gone). Still
   missing: grade and origin. There is also no defect-zone concept anywhere:
   nesting sees an outline and nothing inside it.
8. **Swatch images are not on disk.** `docs/reference/swatches/` is empty
   apart from its README. With the photos there, the 413 colour names become
   measured colour standards.

## Smaller open items

- The charts carry **no scale reference**. One number from the supplier, the
  physical size of a swatch patch, would unlock them.
- **Finish is sometimes inside the colour name** ("Brown Suede", "Matte
  Black").
- **"Natural" is not a colour.** It means undyed, so any lookup must key on
  species + name.
- **Archive vs delete for hides**: add archive when the first hide is actually
  used up, not before.

## Environment notes

- Setup is `npm install` plus a Python venv from `requirements.txt` (see
  `README.md`). `node_modules` is ~480 MB because of the SAM dependency.
- **Without `./venv`, about 94 tests fail with `ENOENT`.** The photo scripts
  are spawned as `venv/bin/python3`. It looks like breakage and is not.
- Prismor is meant to run observe-only and local. Its hooks live on the
  machine, not in the repo, so check `prismor status` rather than assuming.
  Details are in `CLAUDE.md`.
- **Prismor's secret cloaking is not installed.** `prismor status` reported
  `Cloaking: not installed` on 21 December 2026, so nothing is masking secrets
  in agent I/O. The note this came from blamed a missing `jq`, but `jq` ships
  at `/usr/bin/jq` here, so that is not the cause and the real one is still
  unknown. There are no secrets in this repo (`SECURITY.md`), which is why
  this has stayed open rather than become urgent.

---

Start by telling me what you think the highest-value next move is, and why.
Don't build anything until I agree.
