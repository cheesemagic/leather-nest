#!/usr/bin/env python3
"""Build the fillable PDF of the Magna field brief.

    venv/bin/python scripts/magna_visit_pdf.py

Writes docs/magna-visit-brief.pdf: the offline counterpart to the two web
versions of the brief, for a workshop with no signal or a visitor with no
account. The text fields are keyed to match the web version one-for-one
(q1-q13, do1-do7, get1-get6, ref, set1-set4) so answers captured on paper and
answers captured online reconcile without a mapping step.

The prose here is a copy of docs/magna-visit.md, not a render of it. Editing
the markdown does not change this script. When the two must agree, change both.

reportlab is in requirements.txt for this script alone; nothing in the nesting
or matching pipeline imports it.
"""
import sys
from pathlib import Path

try:
    from reportlab.lib.colors import Color, white
    from reportlab.lib.pagesizes import letter
    from reportlab.pdfgen import canvas
except ImportError:
    print(
        "reportlab is missing. Install it with:\n"
        "    venv/bin/pip install -r requirements.txt",
        file=sys.stderr,
    )
    sys.exit(1)

OUT = Path(__file__).resolve().parent.parent / "docs" / "magna-visit-brief.pdf"

W, H = letter
ML, MR, MT, MB = 54, 54, 54, 56
CW = W - ML - MR

INK = Color(0.08, 0.10, 0.12)
SLATE = Color(0.38, 0.42, 0.47)
RULE = Color(0.80, 0.82, 0.79)
TAPE = Color(0.62, 0.45, 0.00)
FIELD = Color(0.96, 0.96, 0.95)
BOXBG = Color(0.99, 0.96, 0.87)

# Every field this document is expected to carry. Checked after the build, so a
# question that silently loses its box fails the run instead of shipping.
EXPECTED_TEXT = (
    [f"q{n}" for n in range(1, 14)]
    + [f"do{n}" for n in range(1, 8)]
    + [f"get{n}" for n in range(1, 7)]
    + ["ref"]
    + [f"set{n}" for n in range(1, 5)]
    + [f"log{n}{col}" for n in range(1, 23) for col in ("a", "b")]
)
EXPECTED_CHECKS = 30

# invariant=1 fixes the creation timestamp and document ID that reportlab would
# otherwise stamp per run. Without it two builds of identical input differ in
# bytes, every rebuild shows a diff, and a real content change is impossible to
# spot among the noise.
c = canvas.Canvas(str(OUT), pagesize=letter, invariant=1)
c.setTitle("Magna visit - field brief")
c.setAuthor("leather-nest")
c.setSubject("Questions, tasks and photo log for the Magna leather-matching visit")
af = c.acroForm

y = [H - MT]          # cursor, boxed so the helpers can move it
page_no = [1]
made_text = []
made_checks = []


# ---------------------------------------------------------------- page flow

def footer():
    c.setFont("Helvetica", 7.5)
    c.setFillColor(SLATE)
    c.drawString(ML, MB - 26, "Magna visit - field brief   \u00b7   leather-nest/docs/magna-visit.md")
    c.drawRightString(W - MR, MB - 26, str(page_no[0]))


def new_page():
    footer()
    c.showPage()
    page_no[0] += 1
    y[0] = H - MT


def space(n):
    y[0] -= n


def need(h):
    """Break the page unless h points of room remain."""
    if y[0] - h < MB:
        new_page()


def wrap(text, font, size, width):
    words, lines, cur = text.split(), [], ""
    for w in words:
        trial = (cur + " " + w).strip()
        if c.stringWidth(trial, font, size) <= width:
            cur = trial
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


# ---------------------------------------------------------------- elements

def para(text, font="Helvetica", size=9.5, lead=12.6, color=INK, indent=0, width=None):
    width = width or (CW - indent)
    for line in wrap(text, font, size, width):
        need(lead)
        c.setFont(font, size)
        c.setFillColor(color)
        c.drawString(ML + indent, y[0] - size, line)
        y[0] -= lead


def h1(text):
    need(34)
    c.setFont("Helvetica-Bold", 20)
    c.setFillColor(INK)
    c.drawString(ML, y[0] - 20, text)
    y[0] -= 27


def h2(verb, text):
    need(40)
    space(8)
    tw = 0
    if verb:
        c.setFont("Helvetica-Bold", 7.5)
        tw = c.stringWidth(verb, "Helvetica-Bold", 7.5) + 10
        c.setFillColor(INK)
        c.rect(ML, y[0] - 13, tw, 13, stroke=0, fill=1)
        c.setFillColor(white)
        c.drawString(ML + 5, y[0] - 9.5, verb)
    c.setFont("Helvetica-Bold", 13)
    c.setFillColor(INK)
    c.drawString(ML + tw + (6 if verb else 0), y[0] - 11, text)
    y[0] -= 17
    c.setStrokeColor(INK)
    c.setLineWidth(1.2)
    c.line(ML, y[0], ML + CW, y[0])
    y[0] -= 13


def h3(text):
    need(22)
    space(6)
    c.setFont("Helvetica-Bold", 9.5)
    c.setFillColor(INK)
    c.drawString(ML, y[0] - 9.5, text)
    y[0] -= 15


def why(text, indent=0):
    para(text, "Helvetica-Oblique", 8.3, 10.6, SLATE, indent)


def field(name, label, lines=2, indent=0):
    hgt = 13.5 * lines + 6
    need(hgt + 14)
    c.setFont("Helvetica-Bold", 6.6)
    c.setFillColor(SLATE)
    c.drawString(ML + indent, y[0] - 6.6, label.upper())
    y[0] -= 11
    af.textfield(
        name=name, tooltip=label,
        x=ML + indent, y=y[0] - hgt, width=CW - indent, height=hgt,
        fieldFlags="multiline" if lines > 1 else "",
        borderWidth=0.6, borderColor=RULE, fillColor=FIELD,
        textColor=INK, fontName="Helvetica", fontSize=9, forceBorder=True,
    )
    made_text.append(name)
    y[0] -= hgt + 9


def tick(name, text, reserve=0):
    """A checkbox. reserve holds room for a field that follows it, so the two
    never land on opposite sides of a page break."""
    lines = wrap(text, "Helvetica", 9.5, CW - 20)
    need(len(lines) * 12.6 + 4 + reserve)
    af.checkbox(
        name=name, x=ML, y=y[0] - 10.5, size=9.5,
        buttonStyle="check", borderWidth=0.6, borderColor=SLATE,
        fillColor=white, textColor=TAPE, forceBorder=True,
    )
    made_checks.append(name)
    for i, line in enumerate(lines):
        c.setFont("Helvetica", 9.5)
        c.setFillColor(INK)
        c.drawString(ML + 17, y[0] - 9.5, line)
        y[0] -= 12.6
        if i < len(lines) - 1:
            need(12.6)
    y[0] -= 3.5


def question(n, text, why_text=None, reserve=64):
    """A numbered question. reserve is the height of its answer box: measured
    up front so a question never strands itself at the foot of a page."""
    qh = len(wrap(text, "Helvetica-Bold", 10, CW - 20)) * 13.5
    if why_text:
        qh += len(wrap(why_text, "Helvetica-Oblique", 8.3, CW - 20)) * 10.6
    need(qh + reserve)
    c.setFont("Helvetica-Bold", 8.5)
    c.setFillColor(SLATE)
    c.drawString(ML, y[0] - 10, str(n))
    for line in wrap(text, "Helvetica-Bold", 10, CW - 20):
        need(13.5)
        c.setFont("Helvetica-Bold", 10)
        c.setFillColor(INK)
        c.drawString(ML + 20, y[0] - 10, line)
        y[0] -= 13.5
    if why_text:
        why(why_text, 20)
    y[0] -= 3


def numbered(n, text):
    lines = wrap(text, "Helvetica", 9.5, CW - 20)
    need(len(lines) * 12.6 + 3)
    c.setFont("Helvetica-Bold", 8.5)
    c.setFillColor(TAPE)
    c.drawString(ML, y[0] - 9.5, str(n) + ".")
    for i, line in enumerate(lines):
        c.setFont("Helvetica", 9.5)
        c.setFillColor(INK)
        c.drawString(ML + 17, y[0] - 9.5, line)
        y[0] -= 12.6
        if i < len(lines) - 1:
            need(12.6)
    y[0] -= 3


def callout(eyebrow, lead_text, tail_text):
    lead_lines = wrap(lead_text, "Helvetica-Bold", 10, CW - 24)
    tail_lines = wrap(tail_text, "Helvetica", 9, CW - 24)
    box_h = (len(lead_lines) + len(tail_lines)) * 13 + 35
    need(box_h)
    c.setFillColor(BOXBG)
    c.setStrokeColor(TAPE)
    c.setLineWidth(0.8)
    c.rect(ML, y[0] - box_h, CW, box_h, stroke=1, fill=1)
    c.setFont("Helvetica-Bold", 7)
    c.setFillColor(TAPE)
    c.drawString(ML + 12, y[0] - 15, eyebrow)
    ly = y[0] - 31
    for line in lead_lines:
        c.setFont("Helvetica-Bold", 10)
        c.setFillColor(INK)
        c.drawString(ML + 12, ly, line)
        ly -= 13
    ly -= 5
    for line in tail_lines:
        c.setFont("Helvetica", 9)
        c.setFillColor(SLATE)
        c.drawString(ML + 12, ly, line)
        ly -= 13
    y[0] -= box_h + 14


# ---------------------------------------------------------------- the brief

h1("Magna visit")
c.setFont("Helvetica", 7.5)
c.setFillColor(SLATE)
c.drawString(ML, y[0] - 7, "FIELD BRIEF  \u00b7  WRITTEN 27 SEP 2026  \u00b7  FOR T")
y[0] -= 18
para("What to ask, what to do, what to bring back - and why each one matters to the program. "
     "Type into the grey boxes and save, or print this and write in them.",
     "Helvetica", 9.5, 12.6, SLATE)
space(10)

callout(
    "IF YOU ONLY DO ONE THING",
    "Photograph two skins they say ARE a match, and two they say are NOT - with a tape "
    "measure and a grey card in the frame, all four shot in the same spot under the same light.",
    "That one act unblocks the biggest stuck piece of this project. Everything else here "
    "is worth having; that is worth the trip.",
)

h2(None, "Why we need Magna")
para("The people at Magna already do this, by hand, every day - and we have been guessing at how. "
     "The program decides two hides match by measuring two things from a photograph: how big the "
     "scales are, and what colour the leather is. Both were our idea of what matters. Three guesses "
     "in particular could be wrong:")
space(4)
numbered(1, "We assume scale size is worth measuring precisely. The trade matches on shade, on cut and on "
            "pattern by eye. That might mean we have found something new, or that it is irrelevant.")
numbered(2, "We assume that if two hides match, every piece cut from one matches every piece cut from the "
            "other. A hide varies across its own surface, so that may be nonsense.")
numbered(3, "We have no idea where \"close enough\" stops. Nobody has ever shown the program an example of a "
            "match and an example of a rejection.")
space(6)
para("We are not auditing them and not asking them to change anything. If a question feels like prying, "
     "skip it - the photographs matter far more than the answers.",
     "Helvetica-Oblique", 9, 12, SLATE)

h2("KIT", "Bring")
tick("kit1", "A tape measure or steel rule - essential, see the photo rules")
tick("kit2", "A grey card, 8x10 inch (DGK 18% gray card, about $10). Size is the point: a credit-card size "
             "card is too few pixels to average a colour from in a whole-skin frame.")
tick("kit3", "Your phone, with plenty of storage free")
tick("kit4", "Calipers, if you can lay hands on a pair")
tick("kit5", "Something to write on")

new_page()
h2("ASK", "The cobblers")
para("Ask whoever actually picks the hides. If you can, ask more than one person - two people "
     "disagreeing about what matters would itself be a valuable finding.")
h3("The core seven")

CORE = [
    (1, "When you pick two hides as a match, what exactly are you looking for?",
     "Let them talk before narrowing it down. What they mention first, unprompted, is the most useful part.", 3),
    (2, "Are you measuring the scales - ruler, compass, calipers - or judging by eye?",
     "Matters most. The program's entire scale-measuring pipeline assumes this is a real, precise judgement.", 3),
    (3, "If two hides match, is it safe to assume every piece cut from one will match every piece cut from the other?",
     "Or does it depend where on the hide a piece comes from? This decides the design of a feature we are about to build.", 3),
    (4, "What is the first thing you look at that rules a skin OUT?",
     "The program can only rule out on species, cut and finish. If their first disqualifier is a scar or a grade, we are missing it.", 3),
    (5, "How big an area needs to match?",
     "A patch, a whole panel, or the area a piece gets cut from? We measure one small patch.", 3),
    (6, "If two skins match, can you make several pairs of sneakers from them, or just one?",
     "It changes what a match is worth, and what the program should report.", 2),
    (7, "Anything else about how you pick - including the parts that are hard to put into words.",
     None, 3),
]
for n, text, why_text, lines in CORE:
    question(n, text, why_text)
    field(f"q{n}", "Answer", lines)

new_page()
h3("If the conversation allows")
EXTRA = [
    (8, "How do you describe a colour to each other?",
     "By the supplier's name off the chart (\"Cognac\"), by eye, or by holding it against something?"),
    (9, "Do you use grades?",
     "The trade grades exotic skins 1-4, alligator 1-5, on defect count. Matching, buying, or neither?"),
    (10, "Have you heard the term \"shade sorting\"?",
     "The garment trade's name for grouping dyed material so panels from different lots do not show a difference."),
    (11, "Does a pair of alligator skins make two pairs of boots - one from the matching tails, one from the bellies?",
     "We read this and built a rule on it. Worth hearing it confirmed or corrected."),
    (12, "Under what light do you judge colour?",
     "Daylight, a particular lamp, a light box? It tells us how far our photographs can be trusted."),
    (13, "How long does picking a match usually take?",
     "If it is quick for them, the program may be solving a problem they do not have."),
]
for n, text, why_text in EXTRA:
    question(n, text, why_text)
    field(f"q{n}", "Answer", 2)

new_page()
h2("DO", "While you are there")
para("Doing beats asking. People are far better at showing their process than describing it.")
space(4)

DO = [
    ("do1", "Watch someone pick a match, start to finish, without interrupting. Ask your questions afterwards.",
     "What you saw - order of actions, where they stood, how long", 3),
    ("do2", "Ask what they just rejected, and why. Rejections tell us more than acceptances.",
     "What they rejected, and why", 3),
    ("do3", "Measure a swatch patch on the supplier's sample card - one printed colour square, in millimetres.",
     "Patch size in mm, and whose chart", 1),
    ("do4", "Measure real scales with calipers on a skin they called a good match. Note species, cut and where.",
     "Species, cut, where on the skin, mm", 3),
    ("do5", "Note the lighting wherever they judge colour, and photograph it if that is not awkward.",
     "Lighting", 1),
    ("do6", "Find out who decides. One person, or a consensus? Do disagreements happen?",
     "Who decides", 2),
    ("do7", "Ask whether they would look at ranked results later and say whether they would have picked them.",
     "Their answer, and who to send it to", 2),
]
for key, text, label, lines in DO:
    tick(f"t_{key}", text, reserve=13.5 * lines + 26)
    field(key, label, lines)

new_page()
h2("GET", "Files to ask for")
para("Ask for what is easy. Anything touching their intellectual property, do not push - note that it "
     "exists and we will ask properly later.")
space(4)

GET = [
    ("get1", "The supplier's swatch chart images, high-resolution files rather than photos of a screen. "
             "413 transcribed names would become 413 measured standards."),
    ("get2", "Any grading or quality standard they work to - a chart, spec sheet, supplier document."),
    ("get3", "Any existing photographs of hides they already keep."),
    ("get4", "Colour references: Pantone numbers, LAB values, a spectrophotometer readout - anything numeric."),
    ("get5", "Pattern files for a sneaker (DXF, SVG, AI). Ask carefully, only if it comes up naturally - "
             "this is their IP."),
    ("get6", "Do they shoot their own photographs of skins? If so, how, and could we see an example?"),
]
for key, text in GET:
    tick(f"t_{key}", text, reserve=39)
    field(key, "Got it? Who to chase", 1)

new_page()
h2("SHOOT", "The photographs")
para("The most valuable thing you can bring back. The rules matter more than the quantity.")
h3("Every photo, no exceptions")
numbered(1, "A tape measure or rule flat in the frame, beside the skin. Without it a photograph has no scale. "
            "This is the one rule that makes a photo useless if broken.")
numbered(2, "A grey card in the frame, flat, in the same light as the skin.")
numbered(3, "Straight down, flat. Shot at an angle, the scale changes across the frame.")
numbered(4, "Even light, no glare. A bright highlight loses all colour where it lands.")
numbered(5, "Both skins of a pair in the same place, same light, same session.")
numbered(6, "Grain side up - the outside, the scales - unless it is suede.")

h3("If you could not get a grey card")
para("Matching compares two hides against each other, not against an absolute standard. A reference that "
     "is imperfect but identical in every photo still removes the lighting difference between shots, which "
     "is the error we are actually fighting. In order of preference: grey mat board, a neutral grey paint "
     "chip, then plain white paper as a last resort (it carries optical brighteners and reads blue).")
para("One object, in every photo, never swapped mid-session. Photograph it once on its own as well.",
     "Helvetica-Bold", 9, 12)
space(4)
field("ref", "What you used as the grey reference", 1)

h3("Three shots per skin")
tick("s1", "The whole skin, flat, everything in frame, rule and grey card included")
tick("s2", "A close-up of a clean patch of scales - sharp, in focus, scales filling most of the frame, "
           "rule still in shot")
tick("s3", "A close-up of the area they would actually cut the visible pieces from")

new_page()
h3("The sets that matter, in order")
SETS = [
    ("set1", "A confirmed MATCH. Two skins they say go together, both shot properly.",
     "Which skins, photo numbers, and what product they would go into", 3),
    ("set2", "A confirmed REJECTION. Two skins they say do NOT go together - ask why.",
     "Which skins, photo numbers, and the reason given", 3),
    ("set3", "A genuine close call. The single most informative thing possible - it is the actual borderline.",
     "Which skins, photo numbers, and what made it close", 3),
    ("set4", "More of the above. Three or four of each would be strong; ten of each exceptional.",
     "Running tally", 1),
]
for key, text, label, lines in SETS:
    tick(f"t_{key}", text, reserve=13.5 * lines + 26)
    field(key, label, lines)

h3("Variations, if the skins are there")
tick("v1", "Different species - caiman, alligator, python, ostrich, stingray")
tick("v2", "Different cuts - belly, tail, hornback, leg, full quill. The program refuses to pair a tail "
           "with a belly.")
tick("v3", "Different finishes - glossy, matte, suede. The program refuses to pair a suede with a glossy.")
tick("v4", "A glossy skin specifically, shot carefully to avoid glare")
tick("v5", "A skin with a visible scar or defect, if they will allow it")

# ---------------------------------------------------------------- photo log

new_page()
h2("LOG", "Photo log")
para("Photographs travel separately, at full resolution, straight off the camera - putting them inside a "
     "document re-compresses exactly the detail we need to measure. This page is what ties them back to "
     "the answers: note each file's name or number and which skin it shows.")
space(8)

LOG_COL1 = 150
LOG_ROWS = 22
c.setFont("Helvetica-Bold", 6.6)
c.setFillColor(SLATE)
c.drawString(ML, y[0] - 6.6, "PHOTO FILE OR NUMBER")
c.drawString(ML + LOG_COL1 + 8, y[0] - 6.6, "WHICH SKIN, WHICH SET, AND WHICH OF THE THREE SHOTS")
y[0] -= 11

for i in range(1, LOG_ROWS + 1):
    need(22)
    for name, x, width, tip in (
        (f"log{i}a", ML, LOG_COL1, "Photo file or number"),
        (f"log{i}b", ML + LOG_COL1 + 8, CW - LOG_COL1 - 8, "Which skin and set"),
    ):
        af.textfield(
            name=name, tooltip=tip, x=x, y=y[0] - 17, width=width, height=17,
            borderWidth=0.6, borderColor=RULE, fillColor=FIELD,
            textColor=INK, fontName="Helvetica", fontSize=9, forceBorder=True,
        )
        made_text.append(name)
    y[0] -= 20

space(10)
need(60)
c.setStrokeColor(INK)
c.setLineWidth(1.2)
c.line(ML, y[0], ML + CW, y[0])
y[0] -= 14
para("If the visit is short and you have to choose: photographs of a match and a rejection, shot to the "
     "rules above, beat every answer in this document.", "Helvetica-Bold", 9.5, 12.6)
para("Words about a process can be re-asked over a phone. Two skins side by side under one light, with a "
     "rule and a grey card in the frame, cannot.", "Helvetica", 9.5, 12.6, SLATE)

footer()
c.save()

# ---------------------------------------------------------------- check

missing = [n for n in EXPECTED_TEXT if n not in made_text]
unexpected = [n for n in made_text if n not in EXPECTED_TEXT]
duplicated = sorted({n for n in made_text if made_text.count(n) > 1})

problems = []
if missing:
    problems.append(f"missing text fields: {missing}")
if unexpected:
    problems.append(f"unexpected text fields: {unexpected}")
if duplicated:
    problems.append(f"duplicate field names: {duplicated}")
if len(made_checks) != EXPECTED_CHECKS:
    problems.append(f"expected {EXPECTED_CHECKS} checkboxes, drew {len(made_checks)}")
if len(set(made_checks)) != len(made_checks):
    problems.append("duplicate checkbox names")

if problems:
    print("PDF written but FAILED its checks:", file=sys.stderr)
    for p in problems:
        print(f"  - {p}", file=sys.stderr)
    sys.exit(1)

print(f"{OUT.relative_to(Path.cwd()) if OUT.is_relative_to(Path.cwd()) else OUT}: "
      f"{page_no[0]} pages, {len(made_text)} text fields, {len(made_checks)} checkboxes")
