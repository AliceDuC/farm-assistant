import path from 'node:path';
import { chromium } from 'playwright';
import { actualTextContrast } from './theme-glyph-contrast.mjs';
import assert from 'node:assert/strict';
const b = await chromium.launch({
  args: ['--disable-gpu'],
  ...(process.env.USE_FULL_CHROMIUM === '1' ? { channel: 'chromium' } : {}),
  env: {
    ...process.env,
    FONTCONFIG_FILE: path.resolve('scripts/test-fonts.conf'),
    FONTCONFIG_PATH: path.resolve('scripts'),
  },
});
try {
  const p = await b.newPage({ viewport: { width: 600, height: 380 } });
  await p.setContent(
    '<style>*{margin:0} body{font:32px sans-serif} p{padding:10px}#zero{color:#222;background:#222}#clear{background:white;color:black}#grad{color:#333;background:linear-gradient(90deg,#333,white)}</style><p id=zero>Should be invisible</p><p id=clear>Maximum contrast</p><p id=grad>Gradient variation across multiple words</p>',
  );
  await p.evaluate(() => document.fonts.ready);
  const before = await p.screenshot();
  const out = await actualTextContrast(p, before);
  assert.deepStrictEqual(
    before,
    await p.screenshot(),
    'Calibrating glyph ink must leave the actual image unchanged',
  );
  for (const r of out)
    console.log(
      r.key,
      r.status,
      r.min,
      r.max,
      r.backgroundRGBCount,
      r.fullyPaintedGlyphPixels,
    );
  assert.equal(out[0].min, 1);
  assert.equal(out[1].min, 21);
  assert.ok(out[2].min < 3 && out[2].max > 9 && out[2].backgroundRGBCount > 10);
} finally {
  await b.close();
}
