// test/supplied-outline.test.js
//
// A hide's outline can now arrive already traced, from the browser-side
// tracer in src/sam-trace.js. Nothing else about a hide is measured on the
// client, so this is the boundary that has to hold: the shape is validated
// here exactly like every other shape entering the system, and the colour is
// still sampled from the photograph rather than taken on trust.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { withServer as withServerBase } from './helpers/with-server.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// 400x300 with a black 200x100 rectangle at (100,100)-(299,199) on white.
const FIXTURE = path.join(__dirname, 'fixtures', 'test-rectangle.png');

const withServer = (fn) => withServerBase(fn, { withDataDir: true });

// The rectangle itself, in photo pixels, and the same shape in millimetres
// at the one-pixel-per-millimetre calibration below.
const PIECE_PX = [
  { x: 100, y: 100 }, { x: 299, y: 100 }, { x: 299, y: 199 }, { x: 100, y: 199 },
];
const PIECE_MM = [
  { x: 0, y: 0 }, { x: 199, y: 0 }, { x: 199, y: 99 }, { x: 0, y: 99 },
];

async function postSuppliedOutline(baseUrl, overrides = {}) {
  const fileBuffer = await readFile(FIXTURE);
  const formData = new FormData();
  formData.append('photo', new Blob([fileBuffer]), 'hide.png');
  const fields = {
    captureType: 'outline',
    label: 'Supplied outline',
    species: 'caiman',
    cut: 'whole',
    thicknessMm: 1.2,
    p1x: 0, p1y: 0, p2x: 100, p2y: 0, realDistanceMm: 100,
    outlinePolygon: JSON.stringify(PIECE_MM),
    outlinePolygonPx: JSON.stringify(PIECE_PX),
    ...overrides,
  };
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    formData.append(key, String(value));
  }
  return fetch(`${baseUrl}/skins`, { method: 'POST', body: formData });
}

test('a traced outline sent from the browser is stored as given', async () => {
  await withServer(async (baseUrl) => {
    const response = await postSuppliedOutline(baseUrl);
    assert.equal(response.status, 200);
    const hide = await response.json();
    assert.deepEqual(hide.outlinePolygon, PIECE_MM,
      'the confirmed shape must be the stored shape');
  });
});

test('the colour is sampled from inside the outline, not from the whole box', async () => {
  // The shape has to poke outside the dark piece, or this proves nothing: a
  // rectangle's bounding box IS the rectangle, so masking and not masking
  // give the same answer. An earlier version of this test used the plain
  // rectangle above and passed with the masking deleted.
  //
  // This one hangs a tongue down into the white bench. Its box therefore
  // holds a wide white band the shape itself mostly misses: masked comes out
  // near black, the whole box comes out around mid-grey.
  const TONGUE_PX = [
    { x: 100, y: 100 }, { x: 299, y: 100 }, { x: 299, y: 199 },
    { x: 250, y: 260 }, { x: 100, y: 199 },
  ];
  const TONGUE_MM = TONGUE_PX.map((p) => ({ x: p.x - 100, y: p.y - 100 }));

  await withServer(async (baseUrl) => {
    const hide = await (await postSuppliedOutline(baseUrl, {
      outlinePolygon: JSON.stringify(TONGUE_MM),
      outlinePolygonPx: JSON.stringify(TONGUE_PX),
    })).json();
    // Measured on this fixture: masked 23.3, whole box 37.5. The threshold
    // sits between them, so deleting the masking fails this test.
    assert.ok(hide.colourL < 30,
      `expected the shape's own colour (~23), got L=${hide.colourL} ` +
      '(~37.5 means the whole bounding box was averaged, bench included)');
  });
});

test('a supplied outline is validated like any other shape entering the system', async () => {
  await withServer(async (baseUrl) => {
    for (const [name, polygon] of [
      ['fewer than three points', [{ x: 0, y: 0 }, { x: 10, y: 0 }]],
      ['a non-finite point', [{ x: 0, y: 0 }, { x: 199, y: 0 }, { x: 199, y: Infinity }]],
      ['zero area', [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 }]],
    ]) {
      const response = await postSuppliedOutline(baseUrl, {
        outlinePolygon: JSON.stringify(polygon),
      });
      assert.ok(response.status >= 400,
        `${name} must be refused, got ${response.status}`);
    }
    const list = await (await fetch(`${baseUrl}/skins`)).json();
    assert.equal(list.length, 0, 'no refused capture may leave a record behind');
  });
});

test('a supplied outline without its photo-pixel points is refused', async () => {
  await withServer(async (baseUrl) => {
    // Without them the colour cannot be sampled inside the shape, and
    // falling back to the whole photo would quietly record the bench's
    // colour as the hide's.
    const response = await postSuppliedOutline(baseUrl, { outlinePolygonPx: undefined });
    assert.equal(response.status, 400);
    const body = await response.json();
    assert.match(body.error, /photo-pixel|colour/i);
  });
});

test('with no supplied outline the server still traces the photo itself', async () => {
  await withServer(async (baseUrl) => {
    const response = await postSuppliedOutline(baseUrl, {
      outlinePolygon: undefined, outlinePolygonPx: undefined,
    });
    assert.equal(response.status, 200);
    const hide = await response.json();
    assert.ok(Array.isArray(hide.outlinePolygon) && hide.outlinePolygon.length >= 3);
  });
});
