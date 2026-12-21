// test/supplied-outline.test.js
//
// A hide's outline can now arrive already traced, from the browser-side
// tracer in src/sam-trace.js, as photo-pixel points. This is the boundary
// that has to hold: the client says only *which pixels*. The millimetres are
// worked out on the server from those points and the calibration, the shape
// is validated here exactly like every other shape entering the system, and
// the colour is sampled from the photograph rather than taken on trust.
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
    outlinePolygonPx: JSON.stringify(PIECE_PX),
    ...overrides,
  };
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    formData.append(key, String(value));
  }
  return fetch(`${baseUrl}/skins`, { method: 'POST', body: formData });
}

test('a traced outline is stored in millimetres worked out from its pixels and the calibration', async () => {
  await withServer(async (baseUrl) => {
    const response = await postSuppliedOutline(baseUrl);
    assert.equal(response.status, 200);
    const hide = await response.json();
    assert.deepEqual(hide.outlinePolygon, PIECE_MM,
      'at one pixel per millimetre the confirmed pixels are the stored millimetres');
  });

  await withServer(async (baseUrl) => {
    // Two pixels per millimetre: the calibration points are 200px apart for
    // 100mm. The same pixels must come out half the size.
    const response = await postSuppliedOutline(baseUrl, { p2x: 200 });
    assert.equal(response.status, 200);
    const hide = await response.json();
    assert.deepEqual(hide.outlinePolygon, PIECE_MM.map((p) => ({ x: p.x / 2, y: p.y / 2 })),
      'the scale must come from the calibration sent with the photo');
  });
});

test('a millimetre outline sent by the client is ignored', async () => {
  // Older pages sent the browser's own millimetre outline alongside the
  // pixels, and the server stored it as given -- so the browser set the
  // hide's size and nothing checked it against the pixels. Here it claims a
  // hide ten times the size the pixels and calibration say. The stored size
  // must be the one the server worked out.
  await withServer(async (baseUrl) => {
    const response = await postSuppliedOutline(baseUrl, {
      outlinePolygon: JSON.stringify(PIECE_MM.map((p) => ({ x: p.x * 10, y: p.y * 10 }))),
    });
    assert.equal(response.status, 200);
    const hide = await response.json();
    assert.deepEqual(hide.outlinePolygon, PIECE_MM);
  });
});

test('a traced outline with no usable calibration is refused', async () => {
  await withServer(async (baseUrl) => {
    for (const [name, overrides] of [
      ['no real distance', { realDistanceMm: undefined }],
      ['a zero real distance', { realDistanceMm: 0 }],
      ['a negative real distance', { realDistanceMm: -100 }],
      ['the same point twice', { p2x: 0 }],
      ['an empty coordinate', { p1x: '' }],
      ['a blank coordinate', { p1x: ' ' }],
      ['a hexadecimal coordinate', { p2x: '0x64' }],
      ['a coordinate that is not a number', { p2y: 'top' }],
    ]) {
      const response = await postSuppliedOutline(baseUrl, overrides);
      assert.equal(response.status, 400, `${name} must be refused, got ${response.status}`);
      const body = await response.json();
      assert.match(body.error, /calibration/i, name);
    }
    const list = await (await fetch(`${baseUrl}/skins`)).json();
    assert.equal(list.length, 0, 'no refused capture may leave a record behind');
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

  await withServer(async (baseUrl) => {
    const hide = await (await postSuppliedOutline(baseUrl, {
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
    // In photo pixels now, since that is what the client sends; the
    // millimetre shape worked out from them is what validatePolygon sees.
    for (const [name, polygonPx] of [
      ['fewer than three points', [{ x: 100, y: 100 }, { x: 110, y: 100 }]],
      ['a point that is not a number', [{ x: 100, y: 100 }, { x: 299, y: 100 }, { x: 299, y: 'low' }]],
      ['zero area', [{ x: 100, y: 100 }, { x: 150, y: 100 }, { x: 200, y: 100 }]],
      // Lopsided on purpose: a symmetric bowtie has zero signed area and is
      // refused as that instead, never reaching the crossing check.
      ['a self-crossing outline', [{ x: 100, y: 100 }, { x: 299, y: 199 }, { x: 299, y: 100 }, { x: 100, y: 150 }]],
      ['a point that is null', [{ x: 100, y: 100 }, { x: 299, y: 100 }, { x: null, y: 199 }]],
      ['a point that is a boolean', [{ x: 100, y: 100 }, { x: 299, y: 100 }, { x: true, y: 199 }]],
    ]) {
      const response = await postSuppliedOutline(baseUrl, {
        outlinePolygonPx: JSON.stringify(polygonPx),
      });
      assert.ok(response.status >= 400,
        `${name} must be refused, got ${response.status}`);
      if (name === 'a self-crossing outline') {
        assert.match((await response.json()).error, /crosses itself/,
          'refused by the crossing check itself, not by some earlier one');
      }
    }
    const list = await (await fetch(`${baseUrl}/skins`)).json();
    assert.equal(list.length, 0, 'no refused capture may leave a record behind');
  });
});

test('a supplied outline without its photo-pixel points is refused', async () => {
  await withServer(async (baseUrl) => {
    // Without them neither the size nor the colour can be measured from the
    // photo, and falling back to tracing the photo would quietly swap the
    // outline the operator confirmed for a different one.
    const response = await postSuppliedOutline(baseUrl, {
      outlinePolygon: JSON.stringify(PIECE_MM),
      outlinePolygonPx: undefined,
    });
    assert.equal(response.status, 400);
    const body = await response.json();
    assert.match(body.error, /photo-pixel/i);
  });
});

test('with no supplied outline the server still traces the photo itself', async () => {
  await withServer(async (baseUrl) => {
    const response = await postSuppliedOutline(baseUrl, {
      outlinePolygonPx: undefined,
    });
    assert.equal(response.status, 200);
    const hide = await response.json();
    assert.ok(Array.isArray(hide.outlinePolygon) && hide.outlinePolygon.length >= 3);
  });
});
