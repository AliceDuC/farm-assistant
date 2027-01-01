import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { readEntryRoles, runtimeRoles } from './theme-runtime-audit.mjs';
const cfg =
  process.env.USE_FULL_CHROMIUM === '1' ? { channel: 'chromium' } : {};
const app = await chromium.launch(cfg),
  lab = await chromium.launch(cfg);
try {
  const p = await app.newPage(),
    instrument = await lab.newPage();
  const roles = {
    text: '#000',
    bg: '#fff',
    surface: '#fff',
    control: '#fff',
    'on-primary': '#fff',
    primary: '#000',
    'selected-text': '#000',
    selected: '#fff',
  };
  const keys = Object.keys(roles);
  await p.setContent(
    '<html data-farm-theme="actual" data-farm-mode="dark"><div>真实入口</div></html>',
  );
  await p.evaluate((roles) => {
    for (const [k, v] of Object.entries(roles))
      document.documentElement.style.setProperty('--theme-' + k, v);
    HTMLCanvasElement.prototype.getContext = () => {
      throw Error('No canvas reads permitted in measured app renderer');
    };
  }, roles);
  const entry = await readEntryRoles(p, keys);
  assert.deepEqual(entry, { theme: 'actual', mode: 'dark', values: roles });
  await p.evaluate(() =>
    document.documentElement.style.setProperty('--theme-text', '#fff'),
  );
  const result = await runtimeRoles(instrument, keys, true, entry);
  assert.equal(result.capturedEntry.theme, 'actual');
  assert(result.profile.every((x) => x.ratio === 21));
  await assert.rejects(
    runtimeRoles(instrument, keys, true, await readEntryRoles(p, keys)),
    /Unreadable role contrast/,
  );
  await assert.rejects(
    runtimeRoles(instrument, keys, true, {
      ...entry,
      values: { ...entry.values, text: 'not-a-paint' },
    }),
    /Unresolved live semantic role/,
  );
  console.log(
    'PASS untouched application renderer, two independent browser processes, entry snapshot retained; unreadable and invalid paint rejected.',
  );
} finally {
  await Promise.all([lab.close(), app.close()]);
}
