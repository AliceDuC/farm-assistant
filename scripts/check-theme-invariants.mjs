import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { strict as assert } from 'node:assert';
import { parse } from 'acorn';
import postcss from 'postcss';
const ref = '4384ce698b39a03be9e540579737a9d124ddaf5e',
  base = execFileSync('git', ['show', ref + ':index.html'], {
    encoding: 'utf8',
  }),
  candidate = fs.readFileSync('index.html', 'utf8');
const src = (html) =>
  [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter((m) => !m[1].includes('application/json') && m[2].trim())
    .map((m) => m[2]);
const a = src(base),
  b = src(candidate),
  defs = postcss
    .parse(
      candidate.match(/<style id="farmSemanticPalette">([\s\S]*?)<\/style>/)[1],
    )
    .nodes.find((x) => x.selector === ':root'),
  map = new Map(defs.nodes.filter((x) => x.prop).map((d) => [d.prop, d.value]));
const expand = (js) =>
  js.replace(/var\((--fa-[a-z0-9-]+)\)/g, (m, k) => map.get(k) ?? m);
const selector = (ref) => (js) => js.includes(ref);
const critical = [
  [
    'planting / watering calculator, only exact legacy paint substitution',
    selector('function farmOrdinal('),
    expand,
  ],
  [
    'stored plan and alarm publication, only exact legacy paint substitution',
    selector('function newPlanId('),
    expand,
  ],
  [
    'alarm scheduling and selection',
    selector('function alarmPlanSource('),
    (s) => s,
  ],
  [
    'seasonal countdown and sound/session implementation',
    selector("welcome.id='farmNYWelcome'"),
    (s) => s,
  ],
  [
    'festival real-time particles',
    selector("canvas.id='farmNewYearParticles'"),
    (s) => s,
  ],
];
for (const [name, pick, filter] of critical) {
  const left = a.filter(pick),
    right = b.filter(pick);
  assert.equal(left.length, 1, 'Ambiguous baseline script ' + name);
  assert.equal(right.length, 1, 'Ambiguous candidate script ' + name);
  assert.equal(filter(right[0]), left[0], 'Nonvisual logic changed: ' + name);
  console.log('PASS frozen source ' + name);
}
for (const js of a.filter((s) =>
  /AudioContext|new Audio\(|audioSession|new webkitAudioContext/.test(s),
)) {
  assert.ok(b.includes(js), 'Independent audio/session script changed');
}
// The single direct-entrance bootstrap is the only allowed change in the complete games tree.
// Verbatim reconstruction guards everything else (cabinet HTML/JS, menus, art, nav, back handlers).
const originalLobby=execFileSync('git',['show',ref+':games/index.html'],{encoding:'utf8'});
const actualLobby=fs.readFileSync('games/index.html','utf8'),entrance='<script id="farmStandalonePaletteEntry">(()=>{if(self!==top)return;function load(){try{if(!localStorage.getItem(\'farmPalettePreference\')||document.getElementById(\'farmStandalonePaletteCatalog\'))return;const script=document.createElement(\'script\');script.id=\'farmStandalonePaletteCatalog\';script.src=\'../assets/theme/palettes.js\';script.onload=()=>window.FarmThemePalettes?.mountStandaloneLobby();script.onerror=()=>script.remove();document.head.append(script)}catch{}}load();addEventListener(\'storage\',load);addEventListener(\'pageshow\',load)})();</script>';
const anchor='<script src="navigation.js"></script>';
assert.equal(originalLobby.split(anchor).length,2,'Unexpected r9 lobby navigation layout');
assert.equal(actualLobby,originalLobby.replace(anchor,anchor+'\n'+entrance),'Independent-game or non-whitelisted lobby bytes changed');
const touched = execFileSync(
  'git',
  [
    'diff',
    '--name-only',
    ref,
    '--',
    'games/', ':(exclude)games/index.html',
    'assets/newyear/audio/',
    'announcements.json',
    'manifest.json',
  ],
  { encoding: 'utf8' },
).trim();
assert.equal(
  touched,
  '',
  'Unrelated protected trees/records changed: ' + touched,
);
console.log(
  'PASS all r9 game bytes intact except exact, independently audited standalone lobby hook; unmodified existing audio assets, manifest and announcements metadata (tree IDs only, no audio opened).',
);
