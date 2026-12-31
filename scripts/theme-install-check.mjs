// A separate public route, not an in-app dialog. Keep the installer payload and all legacy cascade
// behavior byte-/declaration-equivalent; new palettes consume the same typed registry as the PWA.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import postcss from 'postcss';
import valueParser from 'postcss-value-parser';
import { parse } from 'acorn';
const fixed = '4384ce698b39a03be9e540579737a9d124ddaf5e';
const base = execFileSync('git', ['show', fixed + ':install.html'], {
  encoding: 'utf8',
});
const candidate = fs.readFileSync('install.html', 'utf8'),
  index = fs.readFileSync('index.html', 'utf8');
const shared = fs.readFileSync('assets/theme/palettes.js', 'utf8'),
  sw = fs.readFileSync('sw.js', 'utf8');
assert.ok(index.includes('src="./assets/theme/palettes.js"'));
assert.ok(candidate.includes('src="./assets/theme/palettes.js"'));
assert.ok(
  sw.includes("'assets/theme/palettes.js'") && sw.includes("'install.html'"),
);
parse(shared, { ecmaVersion: 'latest' });
const rollbackWorker = sw
  .replace(",'assets/theme/palettes.js','install.html'", '')
  .replace(/const CACHE='[^']+'/, "const CACHE='(version)'");
const originalWorker = execFileSync('git', ['show', fixed + ':sw.js'], {
  encoding: 'utf8',
}).replace(/const CACHE='[^']+'/, "const CACHE='(version)'");
assert.equal(
  rollbackWorker,
  originalWorker,
  'Only the offline core entries and release cache label may change',
);
const reg = /<style\b([^>]*)>([\s\S]*?)<\/style>/g;
const blocks = (s) => [...s.matchAll(reg)];
const layer = blocks(candidate).find((x) =>
  x[1].includes('id="installSemantic"'),
);
const sheets = postcss.parse(layer[2]);
assert.deepEqual(
  sheets.nodes.map((n) => n.selector),
  [':root', 'html[data-farm-palette]'],
);
const legacy = new Map(sheets.first.nodes.map((v) => [v.prop, v.value])),
  author = new Map(sheets.last.nodes.map((v) => [v.prop, v.value]));
const valid = new Set(
  JSON.parse(fs.readFileSync('scripts/theme-contract.json', 'utf8')).roles,
);
assert.deepEqual([...legacy.keys()], [...author.keys()]);
for (const [k, v] of author) {
  assert.match(k, /^--install-[\w-]+$/);
  assert.match(v, /var\(--theme-/);
  for (const r of v.matchAll(/var\(--theme-([\w-]+)\)/g))
    assert.ok(valid.has(r[1]), k + ': unknown role ' + r[1]);
}
const order = (s, expand) =>
  blocks(s)
    .filter((v) => !v[1].includes('id="installSemantic"'))
    .flatMap((v) => {
      const rows = [];
      postcss.parse(v[2]).walkDecls((d) => {
        const chain = [];
        for (let p = d.parent; p?.type !== 'root'; p = p.parent)
          chain.unshift(
            p.type === 'atrule' ? '@' + p.name + ' ' + p.params : p.selector,
          );
        if (
          expand &&
          /(?:color|background|border|shadow|outline)/.test(d.prop)
        ) {
          const raw = d.value;
          valueParser(raw).walk((n) => {
            if (
              n.type === 'word' &&
              /^(#([\da-f]{3,8})|white|black|red|blue|green|orange|purple)$/i.test(
                n.value,
              )
            )
              throw Error(
                'Unmigrated install paint ' + chain + ' ' + d.prop + ': ' + raw,
              );
          });
        }
        const val = expand
          ? d.value.replace(/var\((--install-[\w-]+)\)/g, (_, k) => {
              assert.ok(legacy.has(k), k);
              return legacy.get(k);
            })
          : d.value;
        rows.push([chain, d.prop, val, d.important || false]);
      });
      return rows;
    });
const ref = order(base, false);
assert.deepEqual(order(candidate, true), ref);
const source = (s) =>
  [...s.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)]
    .filter(
      (x) =>
        !x[1].includes('installPalettePreference') &&
        !x[1].includes('src="./assets/theme/palettes.js"'),
    )
    .map((x) => x[2]);
assert.deepEqual(
  source(candidate),
  source(base),
  'Existing Apple configuration-file download implementation changed',
);
const visible = (s) =>
  s.replace(/<style\b[\s\S]*?<\/style>|<script\b[\s\S]*?<\/script>/g, '');
assert.equal(
  visible(candidate),
  visible(base),
  'Installation markup / physical profile links changed',
);
console.log(
  'PASS standalone installation route: ' +
    ref.length +
    ' ordered r9 declarations, ' +
    legacy.size +
    ' scoped paint/geometry roles, same old markup and profile payload; both routes use one offline registry.',
);
