# Handoff

**Last updated: 2026-12-21** — keep this file current rather than adding dated copies.

Paste the block below into a new session, or just say "read `docs/handoff.md`".
It assumes `CLAUDE.md` is already loaded, so it carries only what that file
does not: the state of play and what is open.

---

Picking up leather-nest (`~/leather-nest`) where the last session left off.
623 tests passing (run 2026-12-21). Don't redo any of the below.

A foundation-and-hardening pass landed on 2026-09-27. The durable project
knowledge now lives in `AGENTS.md` (rules), `ARCHITECTURE.md` (what is actually
built), `DECISIONS.md` (why), `TEST_PLAN.md` (invariants and known gaps) and
`SECURITY.md` (audit and the production gate). `CLAUDE.md` is now a thin
Claude-specific layer that imports `AGENTS.md`. Read those before this file.

## What is already built

**Tracing a hide from a photo** (new since the last handoff)
- The Hides page traces a hide by **pointing at it**: Segment Anything runs in
  the browser on the GPU and outlines whatever the operator clicks.
  `scripts/digitize.py` is now only the fallback for a browser with no WebGPU
  or a model that will not load. The old thresholding tracer outlined the
  bench, a tray or a tape measure on all twelve real photographs tried.
  Reasons, timings and the three costs accepted: `DECISIONS.md` (2026-12-16).
- **Nothing a tracer produced is saved until the operator has seen it drawn on
  the photograph and pressed a second time.** That covers adding a hide,
  re-photographing a cut one, and adding a component from a photo. The shared
  piece is `src/outline-preview.js`. A person looking is the only reliable
  detector of a wrong outline — see gap 10 in `TEST_PLAN.md`.
- `digitize.py` reports its own doubts ("several readings survived and none
  agreed", "the outline runs into the edge of the photo"). Shown to the
  operator, never enforced.
- Photos are read in the frame the browser showed (EXIF orientation applied).
  Before 2026-11-23 a portrait phone photo was read sideways, so **a hide
  digitized before that date may hold a rotated outline**. Nothing migrates
  them; re-digitize one that looks wrong.
- Colour is sampled from inside the outline, not from its bounding box.

**Hide capture and matching**
- A hide can be photographed, outlined, colour-sampled, and measured for
  matching — either when first added (a toggle plus its own "drag a patch of
  scales" region) or afterwards via `POST /skins/:id/signature`, which changes
  nothing else about the hide.
- Re-digitize after cutting (`POST /skins/:id/redigitize`) replaces the outline
  and colour with what is actually left. Distinct from the above on purpose: a
  part-cut hide measured for matching must stay part-cut.
- Correct a hide's operator-set fields afterwards (`POST /skins/:id`, Edit
  button on each card).

**Matching correctness**
- `cut` is a hard gate: matching never pairs across cuts, because a caiman
  tail and a caiman belly are not the same material. Vocabulary is
  whole/belly/full quill/hornback/leg/tail (`src/skins/cuts.js`). Required
  wherever a signature is produced. Spec:
  `docs/superpowers/specs/2026-09-25-hide-cut-design.md`.
- Colour difference is **CIEDE2000 (ΔE00)**, verified against the Sharma
  reference dataset, not a straight-line a*/b* distance. The old number had no
  unit and meant nothing; ΔE00 arrives with published tolerance bands. Spec:
  `docs/superpowers/specs/2026-09-25-colour-difference-ciede2000-design.md`.
- One shared species list (`src/skins/species.js`), 19 species, used by every
  place that asks for one. This fixed a real bug: the app said "cayman" while
  every supplier chart says "caiman", and matching groups on the exact string.

**Library and products**
- Delete behind a confirmation that names what is lost; six sort orders
  including colour, and the choice persists across reloads.
- Products carry a `demand`; `demandSatisfied` is computed.
- `docs/reference/leather-swatches.json` — the supplier catalogue transcribed:
  39 charts, 413 swatches, 152 colour names, 19 species.

## Read this before proposing nesting work

**The "concave NFP gap" does not exist.** clipper's `MinkowskiSum` is exact for
concave parts — measured twice, most recently 12.1% tighter than the convex
hull's NFP on a deep L. A stale comment claiming otherwise has already cost two
separate sessions: one built and then deleted a whole convex decomposition on
the strength of it (commit `9ff78a9`), and one proposed it again as priority
work. `test/nfp.test.js` guards the real behaviour now.

The real limitation is the greedy first-fit search — a concave L places exactly
as many pieces as its convex hull despite the hull being 32% larger. That is
"stage two" in `docs/superpowers/specs/2026-09-21-packing-density-design.md`,
deliberately deferred until exotics are actually being cut.

## Open, in rough priority order

1. **Nothing from this program has been cut yet.** Largest gap against
   priority 1, and no software work closes it. The checklist for the first job
   is written: `docs/first-laser-job.md`. Two things to bring back from it:
   - **Why the class-day square came out short.** The one piece cut so far
     (2026-10-10, a 56.9mm square on the 150W Boss) measured 54.8 x 54.0mm —
     2 to 3mm short, far too much to be kerf. Leading guess is heat shrinkage
     from engraving first. The test: the same square in card and in
     un-engraved leather, measured with calipers.
   - **Whether pieces land where the drawing put them.** The machine
     registers on one hand-set point, which is coarse. The workaround is to
     draw the hide outline on paper first and lay the leather into it. If that
     is not enough, the nester needs an edge margin — not built, changes
     machine output, needs a measured error first.

   Kerf stays 0 and every clearance number stays an assumption until then.
   Class-day answers, machine facts and the house workflow are in
   `docs/laser-class-questions.md`.
2. **One real hide photographed the way the app asks for.** Click-to-trace was
   verified on a real caiman photograph, but every real photo on hand was shot
   for a supplier catalogue. A correctly shot one (reference object in frame,
   whole hide visible) is the first honest test of the capture flow, and the
   first-job checklist needs it anyway.
3. **The colour threshold is still unset.** CIEDE2000 deliberately did not
   settle it — its spec says so outright: colour still ranks, it does not gate.
   What changed is the starting point. Instead of inventing a number from
   nothing, the question is now "are the published CIE bands (<1 imperceptible,
   2–3.5 practical tolerance, >5 clearly different) the right line for
   leather?" Still needs Andrew to add real hide pairs and give a human verdict
   on which he would accept, including one genuine close call.
4. **Multi-hide colour pooling for products** — Andrew confirmed he wants it:
   non-sneaker products should draw from all hides of the same colour. Blocked
   on #3 for the threshold. The nesting half already exists:
   `nestAcrossHides` (`src/nesting/multi.js`, `test/multi-bin.test.js`)
   spills an order across several hides, and the Across Library mode uses
   it. What is missing is choosing *which* hides pool, which is #3.
5. **Magna's answers.** The field document is written (`docs/magna-visit.md`:
   seven core questions, things to do on site, files to ask for, a photo
   checklist). **The repo does not record whether the visit has happened** —
   ask Andrew before assuming either way. Nothing from it has been written
   back.
6. **The taxonomy is mostly modelled.** `cut` and `finish` are both hard
   gates on matching; `finish` is one field covering gloss, treatment and
   grain (matte / glossy / suede / hand-painted / pebble grain / hand-painted
   two-tone / nappa). `semi-gloss` was ours, not a supplier's, and is gone; a
   test keeps it gone. Still unmodelled: grade (gnarly) and origin
   (Argentine / American / Australian). There is also no defect-zone concept
   anywhere — nesting sees an outline and nothing inside it.
7. **Swatch images are still not on disk.** `docs/reference/swatches/` exists
   with a README explaining what goes there and why, but it is empty. The
   photos arrived as chat attachments and cannot be written from there. With
   them on disk, 413 colour *names* become 413 measured colour *standards*.

## Smaller open items

- The charts carry **no scale reference**, so they are colour names only. One
  number from the supplier unlocks them: the physical size of a swatch patch.
- **Finish is sometimes inside the colour name** ("Brown" and "Brown Suede" on
  one chart; "Matte Black"; "Silver Metallic"). A vocabulary built on these
  strings alone treats those as unrelated colours.
- **"Natural" is not a colour** — it is undyed, and a Natural cobra looks
  nothing like a Natural viper. Any name-to-colour lookup must key on
  species + name.
- **Archive vs delete for hides**: decided to add archive when the first hide
  is actually used up, not before. Nothing is near spent.

## Environment note

- **The tests need the Python environment at `./venv`** — the photo scripts
  are spawned as `venv/bin/python3`. Without it about 94 tests fail with
  `ENOENT`, which looks like breakage and is not. Setup is in `README.md`.
- `node_modules` is about 480 MB since click-to-trace, most of it a build the
  browser never touches. Gitignored.
- Click-to-trace timings (1.1 s a click) were measured on an M1 Max with
  WebGPU. No other machine's timing is recorded.

Prismor (runtime security for coding agents) is installed **observe-only, scoped
to this workspace**, with no data leaving the device — no `--judge`, not
enrolled, no transcript backfill. Two caveats:

- **Secret cloaking is NOT active.** Its install step failed with `jq not
  found`. Fix: `brew install jq`, then re-run the same `prismor setup` command.
- It appended a "Security (Prismor)" section to `CLAUDE.md` and installed a
  654-line skill at `.claude/skills/immunity-agent/` (gitignored, local only).

---

Start by telling me what you think the highest-value next move is, and why.
Don't build anything until I agree.
