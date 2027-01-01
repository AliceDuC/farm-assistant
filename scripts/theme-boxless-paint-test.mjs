import assert from 'node:assert/strict';
import { chromium, firefox } from 'playwright';
import { inspectGeneratedPaint } from './theme-boxless-paint.mjs';
const isFX = process.env.ENGINE === 'firefox';
const b = await (isFX ? firefox : chromium).launch(
  process.env.USE_FULL_CHROMIUM === '1' && !isFX ? { channel: 'chromium' } : {},
);
try {
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  const c = isFX ? null : await p.context().newCDPSession(p);
  const base =
    '*{margin:0}#owner{position:relative;width:200px;height:70px}#farmDrawerFooter{display:contents}#farmDrawerFooter::before{content:"";display:block;position:absolute;inset:0;background:linear-gradient(#fff,#000);backdrop-filter:blur(5px);pointer-events:none;}';
  const page = async (rules) => {
    await p.setContent(
      '<style>' +
        base +
        rules +
        '</style><div id="owner"><span id="farmDrawerFooter"><button>Real control</button></span></div>',
    );
  };
  await page('');
  const read = () => inspectGeneratedPaint(p, c);
  const original = await read();
  assert.deepEqual(original.hostBox, [0, 0, 0, 0]);
  assert.equal(original.css.pointerEvents, 'none');
  assert.match(original.css.backgroundImage, /linear-gradient/);
  if (!isFX) {
    assert.deepEqual(original.size, [200, 70]);
    assert.deepEqual(original.borderQuad, [0, 0, 200, 0, 200, 70, 0, 70]);
    assert.match(original.layoutProof, /DOM.getBoxModel/);
  }
  for (const rule of [
    '#owner{display:none}',
    '#owner{visibility:hidden}',
    '#owner{opacity:0}',
    '#farmDrawerFooter::before{display:none}',
    '#farmDrawerFooter::before{content:none}',
    '#farmDrawerFooter{display:block}',
    ...(!isFX
      ? ['#farmDrawerFooter::before{width:0;height:0}', '#owner{top:1000px}']
      : []),
  ]) {
    await page(rule);
    await assert.rejects(read);
  }
  await page(
    '#farmDrawerFooter::before{background:linear-gradient(#fff,#010101)}',
  );
  const changed = await read();
  assert.notEqual(changed.css.backgroundImage, original.css.backgroundImage);
  console.log(
    'PASS',
    isFX
      ? 'Firefox declarations (not independent layout)'
      : 'Chromium actual independent generated-box geometry',
    '; rejects unrendered, 0-box/off-screen (Chromium), different paint.',
  );
} finally {
  await b.close();
}
