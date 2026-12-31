import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { strict as assert } from 'node:assert';
const root = new URL('../', import.meta.url),
  html = fs.readFileSync(new URL('index.html', root), 'utf8'),
  d = fs.mkdtempSync(path.join(os.tmpdir(), 'farm-css-contract-')),
  f = path.join(d, 'test.html');
const cases = {
  'named paint': [
    '<style>.new{color:papayawhip}</style>',
    'Unregistered paint',
  ],
  'named inline paint': [
    '<i style="color:papayawhip"></i>',
    'Unregistered inline paint',
  ],
  'named script color': [
    '<script>document.body.style.color="papayawhip";</script>',
    'Unreviewed changed script/SVG paint',
  ],
  'named injected SVG': [
    `<script>document.body.innerHTML='<svg fill="papayawhip"><circle r="3"/></svg>';</script>`,
    'Unreviewed changed script/SVG paint',
  ],
  'invalid reference': [
    '<style>.new{color:var(--missing-test-ref)}</style>',
    'Undefined variable',
  ],
  'unscoped central override': [
    '*{background:red!important}',
    'Unscoped semantic palette selector',
    'palette',
  ],
  'circular tokens': [
    '<style>.new{--a:var(--b);--b:var(--a);color:var(--a)}</style>',
    'Cyclic custom property',
  ],
  'broken inline JavaScript CSS': [
    '<script>document.body.style.color="var(--missing-inline-ref)";</script>',
    'Undefined variable',
  ],
  'unapproved inline SVG': [
    '<svg viewBox="0 0 8 8"><path d="M0 0h8v8z" fill="#abcdef"/></svg>',
    'Unreviewed SVG paint',
  ],
  'undeclared source attribute': [
    '<i style="color:#badbad"></i>',
    'Unregistered inline paint',
  ],
};
try {
  for (const [name, [extra, signal, location]] of Object.entries(cases)) {
    fs.writeFileSync(
      f,
      location === 'palette'
        ? html.replace(
            /(<style id="farmSemanticPalette">[\s\S]*?)(<\/style>)/,
            (_, a, b) => a + extra + b,
          )
        : html + extra,
    );
    const r = spawnSync(process.execPath, ['scripts/check-theme.mjs'], {
      cwd: root,
      env: { ...process.env, FARM_VERIFY_FIXTURE: f },
      encoding: 'utf8',
    });
    assert.notEqual(r.status, 0, 'Silently accepted ' + name);
    assert.ok(r.stderr.includes(signal), name + ': wrong failure: ' + r.stderr);
    console.log('PASS rejected ' + name);
  }
} finally {
  fs.rmSync(d, { recursive: true, force: true });
}
