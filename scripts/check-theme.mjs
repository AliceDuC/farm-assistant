import fs from 'node:fs';
import { createHash } from 'node:crypto';
import postcss from 'postcss';
import vp from 'postcss-value-parser';
import { parse } from 'acorn';
const base = new URL('../', import.meta.url),
  load = (p) => fs.readFileSync(new URL(p, base), 'utf8');
const src = process.env.FARM_VERIFY_FIXTURE
    ? fs.readFileSync(process.env.FARM_VERIFY_FIXTURE, 'utf8')
    : load('index.html'),
  schema = JSON.parse(load('scripts/theme-contract.json')),
  definitions = new Set(),
  refs = [],
  errors = [],
  fixed = [],
  names = new Set();
const color =
  /^(?:#(?:[a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})|aliceblue|antiquewhite|aqua|aquamarine|azure|beige|bisque|black|blanchedalmond|blue|blueviolet|brown|burlywood|cadetblue|chartreuse|chocolate|coral|cornflowerblue|cornsilk|crimson|cyan|darkblue|darkcyan|darkgoldenrod|darkgray|darkgreen|darkgrey|darkkhaki|darkmagenta|darkolivegreen|darkorange|darkorchid|darkred|darksalmon|darkseagreen|darkslateblue|darkslategray|darkslategrey|darkturquoise|darkviolet|deeppink|deepskyblue|dimgray|dimgrey|dodgerblue|firebrick|floralwhite|forestgreen|fuchsia|gainsboro|ghostwhite|gold|goldenrod|gray|green|greenyellow|grey|honeydew|hotpink|indianred|indigo|ivory|khaki|lavender|lavenderblush|lawngreen|lemonchiffon|lightblue|lightcoral|lightcyan|lightgoldenrodyellow|lightgray|lightgreen|lightgrey|lightpink|lightsalmon|lightseagreen|lightskyblue|lightslategray|lightslategrey|lightsteelblue|lightyellow|lime|limegreen|linen|magenta|maroon|mediumaquamarine|mediumblue|mediumorchid|mediumpurple|mediumseagreen|mediumslateblue|mediumspringgreen|mediumturquoise|mediumvioletred|midnightblue|mintcream|mistyrose|moccasin|navajowhite|navy|oldlace|olive|olivedrab|orange|orangered|orchid|palegoldenrod|palegreen|paleturquoise|palevioletred|papayawhip|peachpuff|peru|pink|plum|powderblue|purple|rebeccapurple|red|rosybrown|royalblue|saddlebrown|salmon|sandybrown|seagreen|seashell|sienna|silver|skyblue|slateblue|slategray|slategrey|snow|springgreen|steelblue|tan|teal|thistle|tomato|turquoise|violet|wheat|white|whitesmoke|yellow|yellowgreen)$/i;
const lit =
  /#(?:[a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})(?![\w-])|\b(?:rgba?|hsla?|oklch|hwb)\(/i;
// CSS Color 4/5 can specify literal channels without a '#' or a named colour.
// Wrappers such as color-mix() may legitimately combine currentColor/transparent;
// inspect their children rather than rejecting semantic mixes wholesale.
const channelColor =
  /^(?:rgba?|hsla?|hwb|lab|oklab|lch|oklch|color|device-cmyk)$/i;
const isLiteralChannelColor = (node) =>
  node.type === 'function' &&
  channelColor.test(node.value) &&
  !/\bvar\s*\(/i.test(vp.stringify(node));
const attributes = (markup) => {
  const rows = [];
  for (const el of markup
    .replace(/<!--[\s\S]*?-->/g, '')
    .matchAll(/<([a-z][\w:-]*)\b((?:[^'">]|"[^"]*"|'[^']*')*)>/gi)) {
    for (const m of el[2].matchAll(
      /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g,
    )) {
      rows.push({
        tag: el[1].toLowerCase(),
        name: m[1].toLowerCase(),
        value: m[2] ?? m[3] ?? m[4] ?? '',
      });
    }
  }
  return rows;
};
const isPaintProperty = (p) =>
  /(?:color|background|stroke|fill|shadow|border|outline|accent)/i.test(p);
const namedPaint = (v) => {
  let yes = false;
  vp(v).walk((n) => {
    if (n.type === 'function' && n.value === 'url') return false;
    if (n.type === 'word' && color.test(n.value)) yes = true;
    if (isLiteralChannelColor(n)) yes = true;
  });
  return yes;
};
const embeddedPaint = (v) =>
  [
    ...v.matchAll(
      /(?:^|[;"'{\s])([a-z-]*(?:colou?r|background|shadow|border|outline|stroke|fill|accent)[a-z-]*)\s*:\s*([^;}"']+)/gi,
    ),
  ].some((x) => isPaintProperty(x[1]) && namedPaint(x[2])) ||
  [
    ...v.matchAll(
      /\b(?:fill|stroke|stop-color|flood-color)\s*=\s*["']([^"']+)["']/gi,
    ),
  ].some((x) => namedPaint(x[1]));
const defs = [...src.matchAll(/<style\b([^>]*)>([\s\S]*?)<\/style>/g)];
let n = 0;
for (const [full, attrs, css] of defs) {
  n++;
  const sheet = postcss.parse(css);
  const isPalette = attrs.includes('id="farmSemanticPalette"');
  sheet.walkDecls((d) => {
    if (d.prop.startsWith('--')) definitions.add(d.prop);
    vp(d.value).walk((k) => {
      if (k.type === 'function' && k.value === 'url') return false;
      if (
        k.type === 'function' &&
        k.value === 'var' &&
        !/^--[a-z_][a-z0-9_-]*$/i.test(
          k.nodes.find((x) => x.type === 'word')?.value || '',
        )
      )
        errors.push('Invalid custom property reference in ' + d.prop);
      if (k.type === 'function' && k.value === 'var') {
        let key = k.nodes.find((x) => x.type === 'word')?.value;
        if (key) refs.push([key, d.parent.selector || d.prop]);
      }
      if (
        !isPalette &&
        ((k.type === 'word' && color.test(k.value)) || isLiteralChannelColor(k))
      )
        errors.push(
          'Unregistered paint in CSS: ' +
            d.prop +
            ' ' +
            (d.parent.selector || '') +
            ' ' +
            vp.stringify(k),
        );
    });
    if (
      isPalette &&
      d.parent.selector === ':root' &&
      d.prop.startsWith('--theme-')
    )
      names.add(d.prop.substring(8));
  });
}
for (const k of schema.roles)
  if (!names.has(k)) errors.push('Missing role ' + k);
for (const [_, attrs, css] of defs) {
  postcss.parse(css).walkRules((r) => {
    const local = new Map();
    r.walkDecls((d) => {
      if (d.parent === r && d.prop.startsWith('--'))
        local.set(
          d.prop,
          [...d.value.matchAll(/var\(\s*(--[a-z0-9_-]+)/gi)].map((x) => x[1]),
        );
    });
    const done = new Set(),
      active = new Set();
    function visit(k) {
      if (active.has(k)) {
        errors.push('Cyclic custom property in ' + r.selector + ': ' + k);
        return;
      }
      if (done.has(k) || !local.has(k)) return;
      active.add(k);
      for (const c of local.get(k)) visit(c);
      active.delete(k);
      done.add(k);
    }
    for (const k of local.keys()) visit(k);
  });
}

const palette = postcss.parse(
  defs.find((d) => d[1].includes('farmSemanticPalette'))[2],
); // The semantic block is omitted by the immutable legacy expansion only if it cannot repaint an existing theme.
for (const n of palette.nodes) {
  if (n.type === 'comment') continue;
  if (
    n.type === 'rule' &&
    n.selector === 'html[data-farm-palette] :where(hr)' &&
    n.nodes.length === 2 &&
    ['color', 'border-color'].every(
      (prop, i) =>
        n.nodes[i].prop === prop && n.nodes[i].value === 'var(--theme-divider)',
    )
  )
    continue;
  if (
    n.type === 'rule' &&
    n.selector === 'html[data-farm-theme=garden]' &&
    n.nodes.length === 2 &&
    n.nodes[0].prop === '--theme-primary' &&
    n.nodes[0].value === 'var(--garden-gold)' &&
    n.nodes[1].prop === '--theme-primary-image' &&
    n.nodes[1].value === 'var(--garden-action)'
  )
    continue;
  if (
    n.type !== 'rule' ||
    !(
      n.selector === ':root' ||
      /^html\[data-farm-palette\](?:$|\[data-farm-mode\]$| :where\((?:a:any-link|:focus-visible)\)$)/.test(
        n.selector,
      )
    )
  ) {
    errors.push('Unscoped semantic palette selector ' + (n.selector || n.type));
    continue;
  }
  if (
    n.selector === ':root' &&
    n.nodes.some((d) => d.type === 'decl' && !/^--(?:fa|theme)-/.test(d.prop))
  )
    errors.push('Direct legacy paint inside palette root');
}
let adapter = palette.nodes.find(
  (x) => x.selector === 'html[data-farm-palette]',
);
for (const p of schema.paints) {
  if (!definitions.has(p.name)) errors.push('Undefined paint ' + p.name);
  if (
    !p.role.startsWith('!') &&
    !adapter.nodes.some(
      (n) =>
        n.prop === p.name &&
        n.value ===
          (p.alphaPercent === undefined
            ? 'var(--theme-' + p.role + ')'
            : 'color-mix(in srgb, var(--theme-' +
              p.role +
              ') ' +
              p.alphaPercent +
              '%, transparent)'),
    )
  )
    errors.push('Missing semantic route ' + p.name);
}
// The same developer-owned hub document already defines AND consumes these seven paint slots.
// Validate their actual styling declarations. Never authorize a --hub-* read in ordinary app CSS/JS.
const hubPaints = new Set(), hubUses = new Set(), slots = ['bg','card','text','border','muted','control','accent'];
for (const t of load('games/index.html').matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
  postcss.parse(t[1]).walkDecls(d=>{
    if(d.prop.startsWith('--hub-'))hubPaints.add(d.prop);
    for(const r of d.value.matchAll(/var\(\s*(--hub-[\w-]+)/g))hubUses.add(r[1]);
  });
}
for(const slot of slots) if(!hubPaints.has('--hub-'+slot)||!hubUses.has('--hub-'+slot))errors.push('Missing defined/consumed lobby role --hub-'+slot);
let scripts = 0;
for (const [_, attrs, js] of [
  ...src.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g),
  [null, 'shared palette registry', load('assets/theme/palettes.js')],
]) {
  if (/application\/json/.test(attrs) || !js.trim()) continue;
  scripts++;
  const ast = parse(js, { ecmaVersion: 'latest' }),
    values = [],
    paintLiterals = new Set();
  const tag = (key, v) => {
    if (
      isPaintProperty(key || '') &&
      v?.type === 'Literal' &&
      typeof v.value === 'string' &&
      namedPaint(v.value)
    )
      paintLiterals.add(v.value);
  };
  const visit = (o) => {
    if (!o || typeof o !== 'object') return;
    if (
      o.type === 'AssignmentExpression' &&
      o.left?.type === 'MemberExpression'
    )
      tag(o.left.property?.name || o.left.property?.value, o.right);
    if (o.type === 'CallExpression') {
      const method = o.callee?.property?.name || o.callee?.property?.value;
      const key = o.arguments[0]?.value;
      if (['setProperty', 'setAttribute'].includes(method))
        tag(key, o.arguments[1]);
      if (typeof key === 'string' && /^--[a-z0-9_-]+$/i.test(key)) {
        if (method === 'setProperty') definitions.add(key);
        else if (method === 'getPropertyValue') {
          const receiver=js.slice(o.callee.object.start,o.callee.object.end);
          if(attrs==='shared palette registry' && receiver==='doc.defaultView.getComputedStyle(doc.documentElement)' && hubPaints.has(key) && hubUses.has(key)){
            // This particular read is in the embedded document, not the dashboard viewport.
          } else refs.push([key, 'runtime computed-style read']);
        }
      }
    }
    if (o.type === 'Literal' && typeof o.value === 'string')
      values.push(o.value);
    if (o.type === 'TemplateElement') values.push(o.value.cooked || '');
    for (const k in o)
      if (k !== 'start' && k !== 'end')
        Array.isArray(o[k]) ? o[k].forEach(visit) : visit(o[k]);
  };
  visit(ast);
  for (const v of values) {
    for (const m of v.matchAll(/var\(\s*(--[a-z0-9_-]+)/gi))
      refs.push([m[1], 'inline script or injected SVG/CSS']);
    if (!lit.test(v) && !embeddedPaint(v) && !paintLiterals.has(v)) continue;
    const digest = createHash('sha256').update(v).digest('hex');
    fixed.push(digest);
  }
}
const html = src.replace(
  /<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>/gi,
  '',
);
for (const a of attributes(html)) {
  if (a.name !== 'style') continue;
  if (lit.test(a.value) || embeddedPaint(a.value))
    errors.push('Unregistered inline paint ' + a.value.slice(0, 65));
  for (const x of a.value.matchAll(/var\(\s*(--[a-z0-9_-]+)/gi))
    refs.push([x[1], 'HTML style attribute']);
}

const allowed = JSON.parse(load('scripts/theme-color-exceptions.json'));
const freq = (xs) => xs.reduce((a, k) => ((a[k] = (a[k] || 0) + 1), a), {});
const observed = freq(fixed);
const foundSVG = {};
for (const m of html.matchAll(/<svg\b[\s\S]*?<\/svg>/gi)) {
  const v = m[0],
    paints = attributes(v)
      .filter((a) =>
        [
          'fill',
          'stroke',
          'stop-color',
          'flood-color',
          'lighting-color',
          'color',
        ].includes(a.name),
      )
      .map((a) => a.value);
  if (paints.some((x) => color.test(x) || namedPaint(x) || lit.test(x))) {
    const key = createHash('sha256').update(v).digest('hex');
    foundSVG[key] = (foundSVG[key] || 0) + 1;
    if (!allowed.svgArt?.[key]?.reason)
      errors.push('Unreviewed SVG paint ' + key.slice(0, 12));
  }
}
for (const [k, row] of Object.entries(allowed.svgArt || {}))
  if (foundSVG[k] !== row.count)
    errors.push('Stale/different illustration ' + k.slice(0, 12));
for (const [hash, count] of Object.entries(observed))
  if (!allowed.scriptPaints[hash] || allowed.scriptPaints[hash].count !== count)
    errors.push('Unreviewed changed script/SVG paint ' + hash.slice(0, 12));
for (const [hash, row] of Object.entries(allowed.scriptPaints))
  if (!observed[hash] || !row.reason)
    errors.push('Stale/undocumented paint exemption ' + hash.slice(0, 12));
for (const [key, selector] of refs)
  if (!definitions.has(key) && !Object.hasOwn(allowed.dynamicVariables, key))
    errors.push('Undefined variable ' + key + ' in ' + selector);
const paletteCount = defs.filter((d) =>
  d[1].includes('farmSemanticPalette'),
).length;
if (paletteCount !== 1) errors.push('Expected a single semantic palette');
if (src.includes('theme-visual-probe'))
  errors.push('Test fixture in production HTML');
if (errors.length) {
  console.error([...new Set(errors)].join('\n'));
  process.exitCode = 1;
} else
  console.log(
    'PASS theme contract: ' +
      schema.roles.length +
      ' public roles; ' +
      schema.paints.length +
      ' distinct painted roles; ' +
      n +
      ' style blocks; ' +
      scripts +
      ' parsed scripts. This is not a browser verdict.',
  );
