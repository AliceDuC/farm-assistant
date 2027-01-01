// One build must stabilize without seeing any expected pixels or future release evidence.
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import { capturedPair } from './theme-stable-frame.mjs';
const image = new PNG({ width: 20, height: 16 }); image.data.fill(255);
const white = PNG.sync.write(image);
image.data[4 * (8 * 20 + 5) + 1] = 0; // One physical green subpixel, no tolerance.
const magenta = PNG.sync.write(image), stationary = { scroll: 308, nodes: ['alarm'] };
let frame = 0, css = 0;
const unchanged = async () => stationary, wait = async () => {};
await assert.rejects(capturedPair(unchanged, async () => ++frame % 2 ? white : magenta,
  wait, 'one physical pixel never stops'), /No co-temporal stable/);
await assert.rejects(capturedPair(async () => ({...stationary,scroll: 307 + (++css % 2)}),
  async () => white, wait, 'identical PNG but unsettled actual DOM'), /No co-temporal stable/);
frame = 0;
const eventual = await capturedPair(unchanged, async () => ++frame === 3 ? magenta : white,
  wait, 'bookend changed');
assert(frame >= 6); assert(eventual.raw.equals(white)); assert.deepEqual(eventual.state, stationary);
console.log('Synchronized capture: 3 fail-closed/stability cases, includes one physical pixel and one CSS pixel.');
