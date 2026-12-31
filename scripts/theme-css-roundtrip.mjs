import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import postcss from 'postcss';
import vp from 'postcss-value-parser';
import { strict as assert } from 'node:assert';
const ref = '4384ce698b39a03be9e540579737a9d124ddaf5e',
  r9 = execFileSync('git', ['show', ref + ':index.html'], { encoding: 'utf8' }),
  current = fs.readFileSync('index.html', 'utf8');
const getStyles = (s) => [
  ...s.matchAll(/<style\b([^>]*)>([\s\S]*?)<\/style>/g),
];
const blocks = getStyles(current),
  registry = blocks.filter((x) => x[1].includes('id="farmSemanticPalette"'));
assert.equal(registry.length, 1);
const palette = postcss
    .parse(registry[0][2])
    .nodes.find((x) => x.selector === ':root'),
  values = new Map(
    palette.nodes.filter((x) => x.prop).map((x) => [x.prop, x.value]),
  );
function expand(v) {
  for (let i = 0; i < 12; i++) {
    const next = v.replace(
      /var\((--fa-[a-z0-9-]+)\)/g,
      (m, k) => values.get(k) ?? m,
    );
    if (v === next) return next;
    v = next;
  }
  throw Error('paint alias cycle ' + v);
}
const norm = (s) =>
  vp(s)
    .toString()
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\s*,\s*/g, ',');
// CSS keyword white and #ffffff (likewise black) are exact CSS Color 3 synonyms, not a visual tolerance. Normalize word tokens only, never selectors or quoted URLs.
function paint(v) {
  const parsed = vp(v);
  parsed.walk((n) => {
    if (n.type === 'function' && n.value === 'url') return false;
    if (n.type === 'word') {
      const k = n.value.toLowerCase();
      if (['white', '#ffffff', '#fff'].includes(k)) n.value = '#fff';
      if (['black', '#000000', '#000'].includes(k)) n.value = '#000';
    }
  });
  return norm(parsed.toString());
}
function sequence(styles, expandPaint) {
  let out = [];
  for (const [, attr, css] of styles) {
    if (attr.includes('id="farmSemanticPalette"')) continue;
    const sheet = postcss.parse(css);
    sheet.walkDecls((d) => {
      const route = [];
      let n = d.parent;
      while (n && n.type !== 'root') {
        route.unshift(
          n.type === 'atrule' ? '@' + n.name + ' ' + n.params : n.selector,
        );
        n = n.parent;
      }
      out.push([
        route.map(norm).join('/'),
        d.prop,
        paint(expandPaint ? expand(d.value) : d.value),
        Boolean(d.important),
      ]);
    });
  }
  return out;
}
const a = sequence(getStyles(r9), false),
  b = sequence(blocks, true),
  delta = [];
for (let i = 0; i < Math.max(a.length, b.length); i++)
  if (JSON.stringify(a[i]) !== JSON.stringify(b[i]))
    delta.push({ index: i, r9: a[i], candidate: b[i] });
if (delta.length)
  console.error(
    'Changed declarations:',
    delta.length,
    JSON.stringify(delta.slice(0, 5), null, 2),
  );
assert.equal(delta.length, 0);
const markup = (s) =>
    s.replace(/<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>/gi, ''),
  inline = (s) =>
    [...markup(s).matchAll(/\bstyle=(["'])(.*?)\1/g)].map((x) => norm(x[2]));
assert.deepEqual(inline(current).map(expand).map(paint), inline(r9).map(paint));
console.log(
  'PASS immutable r9 CSS round trip: ' +
    a.length +
    ' ordered declarations including original selectors, media, keyframes, properties, resolved legacy paint/geometry, importance; ' +
    inline(r9).length +
    ' HTML inline styles. This is supplemental source evidence, never a screenshot verdict.',
);
