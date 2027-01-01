import {inspectGeneratedPaint} from './theme-boxless-paint.mjs';
import {captureFailedScene} from './theme-failure-snapshot.mjs';
import { capturedPair } from './theme-stable-frame.mjs';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chromium, firefox, webkit } from 'playwright';
import { PNG } from 'pngjs';
import { tour, finishedNativeScene } from './theme-scenes.mjs';
import {
  eventTour,
  runCalendarFor,
  events as calendarFixtures,
} from './theme-event-scenes.mjs';
import { readEntryRoles, runtimeRoles, probeDependencies } from './theme-runtime-audit.mjs';
import { inspectControlStates } from './theme-control-states.mjs';
import {
  id as probeID,
  palette as probePalette,
  selectTestTheme,
  assertTestPalette,
} from './theme-test-palette.mjs';
// A CLI value '0' is not r9-vs-r9. Reject malformed switches before starting a browser;
// every evidence file explicitly records its two sources independent of folder names.
const auditFlag=(k)=>{const v=process.env[k]??'';if(!['','0','1'].includes(v))throw Error('Invalid 0/1 switch: '+k);return v==='1'};
const controlR9=auditFlag('BASELINE_CONTROL'),missingCatalog=auditFlag('MISSING_CATALOG');
const candidateSelf=auditFlag('CANDIDATE_SELF_CONTROL');
if(candidateSelf&&(controlR9||missingCatalog||!process.env.STAGES||['CONTROLS','PROBE','EVENTS','FARM_NATIVE_INPUT'].some(k=>process.env[k]==='1')))
 throw Error('Candidate/self renderer calibration must be explicitly scoped and is never an independent release verdict');
const sideOrder=candidateSelf?['candidate','candidate']:controlR9?['r9','r9']:['r9','candidate'];
// Physical inputs are a separate, synthetic-data-only supplement. They can change DOM focus,
// so they must never be injected into the normal unmodified screenshot tours.
const nativeInputs = process.env.FARM_NATIVE_INPUT === '1';
const nativeScenes = new Set((process.env.FARM_NATIVE_SCENES || 'calculator').split(',').map(x => x.trim()).filter(Boolean));
if (nativeInputs && (nativeScenes.size !== 1 || !process.env.STAGES || ['CONTROLS', 'EVENTS', 'PROBE', 'FARM_GLYPH_CONTRAST'].some(k => process.env[k] === '1'))) {
  throw Error('Native inputs require an independent STAGES-scoped old-theme audit with exactly one expected scene (fresh independent context for each panel)');
}
const inspectNative = nativeInputs ? (await import('./theme-real-input.mjs')).realInputAudit : null;
// Do not calibrate on a release tour or its independent state tests.
const glyphOnly=process.env.FARM_GLYPH_CONTRAST==='1';
const glyphScenes = new Set((process.env.FARM_GLYPH_SCENES || 'home,settings,profile').split(',').map(x => x.trim()).filter(Boolean));
if (glyphOnly && !glyphScenes.size) throw Error('No contrast scenes selected');
if(glyphOnly&&(!process.env.STAGES||process.env.CONTROLS==='1'||process.env.EVENTS==='1'))throw Error('Glyph measurements require a separate STAGES-scoped (non-release) diagnostic');
const glyphMeasure=glyphOnly?(await import('./theme-glyph-contrast.mjs')).actualTextContrast:null;
const R9 = '4384ce698b39a03be9e540579737a9d124ddaf5e',
  OUT = path.resolve(process.env.EVIDENCE || 'theme-evidence'),
  assets = path.join(OUT, 'objects'),
  origin = 'http://farm.test',
  sha = (x) => createHash('sha256').update(x).digest('hex'),
  git = (...a) => execFileSync('git', a, { maxBuffer: 12e6 });
fs.mkdirSync(assets, { recursive: true });
const views = {
  portrait: { width: 390, height: 844 },
  landscape: { width: 844, height: 390 },
  desktop: { width: 1280, height: 850 },
};
const accents = [
  'blue',
  'cyan',
  'green',
  'lime',
  'yellow',
  'orange',
  'pink',
  'magenta',
  'purple',
  'neutral',
];
const tasks = [];
for (const theme of [
  'classic',
  'christmas',
  'newyear',
  'garden',
  'minimal',
  'spring',
])
  for (const mode of ['light', 'dark'])
    for (const view of Object.keys(views))
      for (const accent of theme === 'minimal' ? accents : ['default'])
        tasks.push({
          theme,
          mode,
          view,
          accent,
          id: [theme, mode, view, accent].join('-'),
        });
const objects = (bytes, suffix) => {
  const h = sha(bytes),
    file = path.join(assets, h + '.' + suffix);
  if (!fs.existsSync(file)) fs.writeFileSync(file, bytes);
  return h;
};
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.js': 'text/javascript',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
  '.css': 'text/css',
};
const publicRoles = JSON.parse(
  fs.readFileSync('scripts/theme-contract.json', 'utf8'),
).roles;
const cache = new Map();
function file(side, f) {
  const key = side + f;
  if (cache.has(key)) return cache.get(key);
  let v;
  try {
    v = side === 'r9' ? git('show', R9 + ':' + f) : fs.readFileSync(f);
  } catch {
    return null;
  }
  cache.set(key, v);
  return v;
}
const engine = process.env.ENGINE || 'chromium';
const browserTypes = { chromium, firefox, webkit };
if (!Object.hasOwn(browserTypes, engine))
  throw Error('Unknown browser engine: ' + engine + '; no fallback is allowed');
const headed = process.env.HEADED === '1';
const density = Number(process.env.NATIVE_DPR || 1);
if (![1, 2, 3].includes(density)) throw Error('Unsupported native pixel density');
const independentRenderer=auditFlag('ISOLATED_RENDERERS');
const launchBrowser = ({headlessOverride}={}) => browserTypes[engine].launch({
  headless: headlessOverride ?? !headed,
  ...(engine === 'chromium' && process.env.USE_FULL_CHROMIUM === '1'
    ? { channel: 'chromium' }
    : {}),
  ...(engine === 'firefox'
    ? {
        firefoxUserPrefs: {
          'font.name.sans-serif.zh-CN': 'Noto Sans CJK SC',
          'font.name.serif.zh-CN': 'Noto Serif CJK SC',
          'font.name-list.sans-serif.zh-CN': 'Noto Sans CJK SC',
          'font.default.zh-CN': 'sans-serif',
        },
      }
    : {}),
  env: {
    ...process.env,
    FONTCONFIG_FILE: path.resolve('scripts/test-fonts.conf'),
    FONTCONFIG_PATH: path.resolve('scripts'),
  },
  executablePath: process.env.BROWSER_BIN || undefined,
  args:
    engine !== 'chromium'
      ? []
      : [
          '--mute-audio',
          '--disable-lcd-text',
          '--force-color-profile=srgb',
          '--disable-gpu',
          '--disable-gpu-rasterization',
          '--run-all-compositor-stages-before-draw',
          '--disable-background-timer-throttling',
          '--disable-renderer-backgrounding',
          '--disable-partial-raster',
          '--force-device-scale-factor=1',
          '--num-raster-threads=1',
        ],
});
const browser=await launchBrowser();
// Palette type/contrast instrument lives in another OS browser process. It has no page URL,
// clock, keyboard focus, GPU surface or canvas in common with the application context.
let roleInstrument;
function getRoleInstrument(){
  if(!roleInstrument)roleInstrument=launchBrowser({headlessOverride:true}).then(async b=>{
    try{return {browser:b,page:await b.newPage()};}
    catch(err){await b.close();throw err;}
  });
  return roleInstrument;
}
// A blank-font renderer can produce identical PNGs and zero-width real controls. Fail closed.
if (browser.browserType().name() !== engine) throw Error('Launched browser does not match requested engine');
const fp = await browser.newPage();
await fp.setContent(
  '<html lang=zh-CN><meta charset="utf-8"><p style="font:16px sans-serif">农场助手 123</p>',
);
const fontProof = await fp.evaluate(() => {
  const el = document.querySelector('p'),
    range = new Range();
  range.selectNodeContents(el);
  const cvs = document.createElement('canvas'),
    x = cvs.getContext('2d');
  x.font = '16px sans-serif';
  const ink = (k) => {
    x.clearRect(0, 0, 64, 32);
    x.fillText(k, 0, 22);
    return Array.from(x.getImageData(0, 0, 64, 32).data)
      .filter((_, i) => i % 4 === 3)
      .join(',');
  };
  return {
    width: range.getBoundingClientRect().width,
    cjkAdvance: x.measureText('农场助手').width,
    cjkDistinct: ink('农') !== ink('场'),
    glyphPainted: ink('农')
      .split(',')
      .some((x) => Number(x) > 0),
  };
});
if (engine === 'chromium') {
  const fcdp = await fp.context().newCDPSession(fp);
  await fcdp.send('DOM.enable');
  await fcdp.send('CSS.enable');
  const fd = (await fcdp.send('DOM.getDocument')).root;
  const fn = (
    await fcdp.send('DOM.querySelector', { nodeId: fd.nodeId, selector: 'p' })
  ).nodeId;
  fontProof.platform = (
    await fcdp.send('CSS.getPlatformFontsForNode', { nodeId: fn })
  ).fonts;
} else {
  const regional = await fp.evaluate(() => {
    const cv = document.createElement('canvas');
    cv.width = 700;
    cv.height = 60;
    cv.lang = 'zh-CN';
    const c = cv.getContext('2d');
    function draw(font) {
      c.clearRect(0, 0, 700, 60);
      c.font = '30px ' + font;
      c.fillText('骨直令雪角海返遍门写国场农', 0, 40);
      return cv.toDataURL();
    }
    const used = draw('sans-serif'),
      sc = draw('"Noto Sans CJK SC"'),
      jp = draw('"Noto Sans CJK JP"');
    return { matchesSC: used === sc, differentRegion: sc !== jp };
  });
  fontProof.regionReference = regional;
  const family = execFileSync(
    'fc-match',
    ['-f', '%{family}', 'Noto Sans CJK SC'],
    {
      env: {
        ...process.env,
        FONTCONFIG_FILE: path.resolve('scripts/test-fonts.conf'),
        FONTCONFIG_PATH: path.resolve('scripts'),
      },
    },
  ).toString();
  fontProof.platform = [
    {
      familyName: family,
      source:
        'installed family, pinned zh-CN preference; regional glyph comparison recorded separately (no CDP)',
    },
  ];
}
fontProof.emoji = await fp.evaluate(() => {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 48;
  const x = c.getContext('2d');
  x.font = '32px sans-serif';
  x.fillText('🌱', 3, 35);
  const px = x.getImageData(0, 0, 64, 48).data;
  let chromatic = 0;
  for (let i = 0; i < px.length; i += 4)
    if (
      px[i + 3] > 75 &&
      Math.max(px[i], px[i + 1], px[i + 2]) -
        Math.min(px[i], px[i + 1], px[i + 2]) >
        30
    )
      chromatic++;
  return { seedlingColorPixels: chromatic };
});
await fp.close();
if (
  !fontProof.emoji.seedlingColorPixels ||
  fontProof.width < 50 ||
  !fontProof.glyphPainted ||
  !fontProof.cjkDistinct ||
  (engine === 'firefox' &&
    (!fontProof.regionReference?.matchesSC ||
      !fontProof.regionReference?.differentRegion)) ||
  !fontProof.platform.some((x) => /CJK SC/.test(x.familyName))
) {
  await browser.close();
  throw Error('No usable CJK-SC glyphs: ' + JSON.stringify(fontProof));
}
fs.writeFileSync(
  path.join(OUT, 'fonts.json'),
  JSON.stringify(fontProof, null, 2),
);
function seed(cfg) {
  if (window !== top) return;
  if (cfg.event) {
    localStorage.setItem('farmGuideSeen', '1');
    localStorage.setItem('farmNoticeExistingUserV1', '0');
    localStorage.setItem('farmStartup', 'new');
    return;
  }
  const v = {
    farmGuideSeen: '1',
    farmDevMode: 'on',
    farmDevCertified: '1',
    farmDisplayMode: cfg.mode,
    farmDevTheme: cfg.theme,
    farmMinimalTheme: cfg.theme === 'minimal' ? 'on' : 'off',
    farmMinimalAccent: cfg.accent === 'default' ? 'blue' : cfg.accent,
    farmStartup: 'new',
    farmNewYearAfter2027: cfg.theme === 'newyear' ? 'newyear' : 'classic',
    farmChristmasOverride: JSON.stringify({
      year: 2026,
      theme: cfg.theme === 'christmas' ? 'christmas' : 'classic',
    }),
    farmTitleCollectionV1: JSON.stringify({
      owned: ['rainbow', 'guangguai'],
      wearMulti: ['rainbow'],
    }),
  };
  for (const [k, x] of Object.entries(v)) localStorage.setItem(k, x);
}
const props =
  'backgroundColor backgroundImage backgroundSize backgroundPosition backgroundRepeat color borderTopColor borderRightColor borderBottomColor borderLeftColor borderTopWidth borderRightWidth borderBottomWidth borderLeftWidth borderTopStyle borderRightStyle borderBottomStyle borderLeftStyle borderTopLeftRadius borderTopRightRadius borderBottomLeftRadius borderBottomRightRadius boxShadow textShadow opacity fill fillOpacity fillRule stroke strokeOpacity strokeWidth strokeLinecap strokeLinejoin strokeDasharray strokeDashoffset shapeRendering vectorEffect outlineColor outlineStyle outlineWidth accentColor display position overflowX overflowY zIndex width height minWidth minHeight maxWidth maxHeight paddingTop paddingRight paddingBottom paddingLeft marginTop marginRight marginBottom marginLeft gap fontFamily fontSize fontWeight lineHeight letterSpacing alignItems justifyContent flexDirection gridTemplateColumns transform transformOrigin clipPath willChange filter backdropFilter transitionProperty transitionDuration animationName animationDuration scrollBehavior appearance'.split(
    ' ',
  );
function snapshot({ properties }) {
  const vis = (e, r) => {
    if (
      !e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) ||
      r.width <= 0 ||
      r.height <= 0 ||
      r.right <= 0 ||
      r.bottom <= 0 ||
      r.left >= innerWidth ||
      r.top >= innerHeight
    )
      return false;
    const x0 = Math.max(0, r.left),
      y0 = Math.max(0, r.top),
      w = Math.min(innerWidth, r.right) - x0,
      h = Math.min(innerHeight, r.bottom) - y0;
    return [
      [0.5, 0.5],
      [0.1, 0.1],
      [0.9, 0.9],
      [0.1, 0.9],
      [0.9, 0.1],
    ].some(([a, b]) => {
      const t = document.elementFromPoint(x0 + w * a, y0 + h * b);
      return t && (e === t || e.contains(t));
    });
  };
  const sels = (e) =>
    e.id
      ? '#' + e.id
      : e === document.body
        ? 'body'
        : e === document.documentElement
          ? 'html'
          : sels(e.parentElement) +
            '>' +
            e.localName +
            ':' +
            Array.from(e.parentElement.children).indexOf(e);
  const nodes = [],
    paintLayers = [],
    contrast = [];
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true }),
    colors = new Map();
  const parse = (c) => {
    if (!colors.has(c)) {
      cx.clearRect(0, 0, 1, 1);
      cx.fillStyle = c;
      cx.fillRect(0, 0, 1, 1);
      colors.set(c, Array.from(cx.getImageData(0, 0, 1, 1).data));
    }
    return colors.get(c);
  };
  const lum = (rgb) => {
    let v = rgb
      .slice(0, 3)
      .map((c) => c / 255)
      .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return v[0] * 0.2126 + v[1] * 0.7152 + v[2] * 0.0722;
  };
  const blend = (bottom, top) => {
    let a = top[3] / 255;
    return top
      .slice(0, 3)
      .map((v, i) => v * a + bottom[i] * (1 - a))
      .concat(255);
  };
  for (const e of document.querySelectorAll('body,body *')) {
    const r = e.getBoundingClientRect();
    if (
      !e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) ||
      r.width <= 0 ||
      r.height <= 0 ||
      r.bottom <= 0 ||
      r.right <= 0 ||
      r.top >= innerHeight ||
      r.left >= innerWidth
    )
      continue;
    const hittable = vis(e, r);
    const cs = getComputedStyle(e),
      key = sels(e),
      style = Object.fromEntries(properties.map((k) => [k, cs[k]]));
    const b = [r.x, r.y, r.width, r.height],
      text = [...e.childNodes]
        .filter((n) => n.nodeType === 3)
        .map((n) => n.textContent.trim())
        .filter(Boolean)
        .join(' ');
    const a = {};
    if (e.matches('input:not([type=password]),select,textarea')) {
      a.value = e.value;
      if (e.matches('input[type=checkbox],input[type=radio]'))
        a.liveChecked = e.checked;
      if (e.matches('select')) a.selectedIndex = e.selectedIndex;
    }
    if (
      e.namespaceURI === 'http://www.w3.org/2000/svg' &&
      typeof e.getScreenCTM === 'function'
    ) {
      const m = e.getScreenCTM();
      a.svg = {
        ctm: m ? [m.a, m.b, m.c, m.d, m.e, m.f] : null,
        attributes: Object.fromEntries(
          [
            'viewBox',
            'd',
            'r',
            'rx',
            'ry',
            'cx',
            'cy',
            'x1',
            'y1',
            'x2',
            'y2',
            'points',
            'stroke-width',
            'stroke-linecap',
            'stroke-linejoin',
            'vector-effect',
            'preserveAspectRatio',
          ]
            .filter((n) => e.hasAttribute(n))
            .map((n) => [n, e.getAttribute(n)]),
        ),
      };
    }
    if (e.scrollTop || e.scrollLeft) a.scrolled = [e.scrollLeft, e.scrollTop];
    if (e === document.activeElement) a.focused = true;
    if (e.matches(':active')) a.active = true;
    for (const n of [
      'open',
      'disabled',
      'checked',
      'aria-expanded',
      'aria-selected',
      'aria-pressed',
      'aria-checked',
      'aria-current',
    ])
      if (e.hasAttribute(n)) a[n] = e.getAttribute(n);
    const pseudo = {};
    for (const k of [
      '::before',
      '::after',
      ...(e.matches('dialog[open]') ? ['::backdrop'] : []),
    ]) {
      const pc = getComputedStyle(e, k);
      if (k === '::backdrop' || !['none', 'normal'].includes(pc.content))
        pseudo[k] = Object.fromEntries(
          ['content', ...properties].map((n) => [n, pc[n]]),
        );
    }
    if (!hittable) {
      paintLayers.push({ key, b, style, a, pseudo, text });
      continue;
    }
    nodes.push({ key, b, style, a, pseudo, text });
    if (
      [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) &&
      !e.matches(':disabled')
    ) {
      let stack = [],
        mixed = false;
      for (let el = e; el; el = el.parentElement) {
        let c = getComputedStyle(el);
        if (
          c.backgroundImage !== 'none' ||
          Number(c.opacity) < 1 ||
          c.mixBlendMode !== 'normal' ||
          c.filter !== 'none' ||
          (c.backdropFilter && c.backdropFilter !== 'none') ||
          (c.maskImage && c.maskImage !== 'none')
        )
          mixed = true;
        const layer = parse(c.backgroundColor);
        stack.push(layer);
        if (
          layer[3] === 255 &&
          c.backgroundImage === 'none' &&
          Number(c.opacity) === 1 &&
          c.mixBlendMode === 'normal'
        )
          break;
      }
      const bg = stack.reverse().reduce(blend, [255, 255, 255, 255]),
        fg = blend(bg, parse(cs.color)),
        l = [lum(bg), lum(fg)].sort((a, b) => b - a),
        ratio = (l[0] + 0.05) / (l[1] + 0.05);
      contrast.push({
        key,
        ratio: Number(ratio.toFixed(3)),
        target:
          parseFloat(cs.fontSize) >= 24 ||
          (parseFloat(cs.fontSize) >= 18.66 && Number(cs.fontWeight) >= 700)
            ? 3
            : 4.5,
        mixedBackdrop: mixed,
      });
    }
  }
  return {
    nodes,
    paintLayers,
    contrast,
    interaction: {
      focus: document.activeElement ? sels(document.activeElement) : null,
      hovered: [...document.querySelectorAll(':hover')]
        .filter((e) =>
          e.matches('button,input,select,summary,a[href],[role=button]'),
        )
        .map(sels),
      active: [...document.querySelectorAll(':active')]
        .filter((e) =>
          e.matches('button,input,select,summary,a[href],[role=button]'),
        )
        .map(sels),
    },
    scroll: [scrollX, scrollY],
    theme: document.documentElement.dataset.farmTheme,
    mode: document.documentElement.dataset.farmMode,
    accent: document.documentElement.dataset.farmAccent ?? null,
  };
}
const sampleAnimations = async (p, phase = 400) => {
  for (const f of p.frames())
    await f.evaluate(async (phase) => {
      const finite = [];
      for (const a of document.getAnimations()) {
        const t = a.effect?.getComputedTiming();
        if (!t) continue;
        if (Number.isFinite(t.endTime)) {
          if (a.playState === 'running' || a.pending)
            finite.push(a.finished.catch(() => {}));
        } else {
          a.pause();
          a.currentTime = phase;
        }
      }
      if (finite.length) await Promise.all(finite);
    }, phase);
};
async function run(cfg, side, controlPass = false, captureOrdinal = 0) {
  // A fresh operating-system process for EACH side removes cross-side compositor cache history;
  // ordinary paired runs (and their raw differences) remain independent diagnostics.
  const runner=independentRenderer?await launchBrowser():browser;
  const c = await runner.newContext({
    viewport: views[cfg.view],
    deviceScaleFactor: density,
    isMobile: engine !== 'firefox' && cfg.view !== 'desktop',
    hasTouch: cfg.view !== 'desktop',
    serviceWorkers: 'block',
    timezoneId: 'Asia/Shanghai',
    locale: 'zh-CN',
    colorScheme: cfg.mode,
  });
  const p = await c.newPage(),
    events = [],
    samples = [],
    failures = [],
    resources = [];
  const captureCdp =
    controlPass && engine === 'chromium' ? await c.newCDPSession(p) : null;
  let generatedCdp=null;
  const scanned = new Set();
  let roleAudit = null;
  const screenshot = () =>
    p.screenshot({ animations: 'allow', timeout: 12000 });
  p.setDefaultTimeout(8000);
  p.setDefaultNavigationTimeout(30000);
  p.on('pageerror', (e) => events.push(e.message));
  p.__farmObservedDialogs=[];
  p.on('dialog', async (d) => {
    const item={type:d.type(),message:d.message(),dismissed:false};
    p.__farmObservedDialogs.push(item);
    try { await d.dismiss(); item.dismissed=true; } catch(err) { item.error=String(err); }
  });
  await c.route('**/*', async (r) => {
    const req = r.request(),
      u = new URL(req.url());
    if (
      u.origin !== origin ||
      /\/audio\/|\.(m4a|mp3|wav|ogg|mp4)$/i.test(u.pathname)
    )
      return r.abort();
    const filePath =
      decodeURIComponent(u.pathname)
        .replace(/^\/farm-assistant\/?/, '')
        .replace(/^\//, '') || 'index.html';
    if (filePath.includes('..')) return r.abort();
    const f = filePath.endsWith('/') ? filePath + 'index.html' : filePath;
    let x = file(side, f);
    if (missingCatalog && f === 'assets/theme/palettes.js')
      return r.abort();
    // A hypothetical author changes only their catalog entry. Never alter r9 or production files,
    // and exercise the identical catalog on both real navigation endpoints.
    if (
      x &&
      cfg.theme === probeID &&
      side !== 'r9' &&
      f === 'assets/theme/palettes.js'
    ) {
      const input = x.toString(),
        marker = '/* farm-palette-catalog */{}';
      if (input.split(marker).length !== 2)
        throw Error('Ambiguous author catalog location');
      x = Buffer.from(
        input.replace(marker, () =>
          JSON.stringify({ [probeID]: probePalette }),
        ),
      );
    }

    if (!x) {
      resources.push(f);
      return r.fulfill({ status: 404, body: 'not found' });
    }
    await r.fulfill({
      status: 200,
      contentType: TYPES[path.extname(f)] || 'application/octet-stream',
      body: x,
      headers: {
        'access-control-allow-origin': '*',
        'cache-control': 'no-store',
      },
    });
  });
  try {
    await c.addInitScript(seed, cfg);
    await c.addInitScript(() => {
      try {
        history.scrollRestoration = 'manual';
      } catch {}
      let s = 631;
      Math.random = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
    });
    if (cfg.event) {
      const t = new Date(cfg.event.instant);
      await p.clock.install({ time: new Date(t.getTime() - 60000) });
      await p.clock.pauseAt(t);
      await c.addInitScript((epoch) => {
        queueMicrotask(() => {
          const now = () => Date.now() - epoch;
          Object.defineProperty(performance, 'now', {
            configurable: true,
            value: now,
          });
          Object.defineProperty(performance, 'timeOrigin', {
            configurable: true,
            value: epoch,
          });
          let q = new Map(),
            id = 0,
            ticks = 0;
          window.requestAnimationFrame = (fn) => {
            const k = ++id;
            q.set(k, fn);
            return k;
          };
          window.cancelAnimationFrame = (k) => q.delete(k);
          window.__farmCalendarFrames = {
            get ticks() {
              return ticks;
            },
            step() {
              const current = q;
              q = new Map();
              ticks++;
              for (const fn of current.values()) fn(now());
            },
          };
        });
      }, t.getTime());
    } else if(nativeInputs && (nativeScenes.has('tutorial-dialog') || nativeScenes.has('calculator'))) {
      await p.clock.install({time:new Date('2026-12-25T04:00:00Z')});
    } else await p.clock.setFixedTime(new Date('2026-12-25T04:00:00Z'));
    await p.bringToFront();
    await p.goto(origin + '/farm-assistant/', { waitUntil: 'load' });
    await p.evaluate(() => document.fonts.ready);
    if (cfg.event) await runCalendarFor(p, 256);
    if (cfg.theme === probeID) {
      await selectTestTheme(p, cfg.mode);
    }
    await p.waitForFunction(
      (x) =>
        document.documentElement.dataset.farmTheme === x.theme &&
        document.documentElement.dataset.farmMode === x.mode,
      cfg,
      { timeout: 2500 },
    );
    const entryRoles=await readEntryRoles(p, publicRoles);
    if(entryRoles.theme!==cfg.theme||entryRoles.mode!==cfg.mode)throw Error('Wrong live role source');
    if (
      cfg.theme === 'minimal' &&
      (await p.locator('html').getAttribute('data-farm-accent')) !== cfg.accent
    )
      throw Error(
        'Incorrect live minimal accent: ' +
          (await p.locator('html').getAttribute('data-farm-accent')),
      );
    await (cfg.event ? eventTour : tour)(
      p,
      async (name, q, extra) => {
        if (nativeInputs && !nativeScenes.has(name)) return;
        if(glyphOnly&&!glyphScenes.has(name))return;
        if (cfg.event) {
          for (const f of p.frames())
            await f.evaluate(() => {
              for (const a of document.getAnimations()) {
                const t = a.effect?.getComputedTiming();
                if (!t) continue;
                a.pause();
                a.currentTime = Number.isFinite(t.endTime)
                  ? Math.min(t.endTime, 1306)
                  : 400;
              }
            });
        } else await sampleAnimations(p, extra?.phase ?? 400);
        if (!cfg.event)
          await p.evaluate(() =>
            window.__farmTestRaf
              ? Promise.resolve()
              : new Promise((r) =>
                  requestAnimationFrame(() => requestAnimationFrame(r)),
                ),
          );
        if (process.env.TRACE_STEPS) console.log(side, name);
        const loc = p.locator(q).first();
        if (
          !cfg.event &&
          !name.startsWith('fold-motion-') &&
          !name.startsWith('page-scroll') &&
          !['keyboard-focus', 'pointer-pressed'].includes(name)
        ) {
          // Position the *real* target only after in-flight JS height motion is over. The scroll behavior itself is compared in dedicated real-wheel and fold samples.
          await p.waitForFunction(
            () =>
              !document.querySelector('#farmPlanInputs')?.style.height &&
              !document.documentElement.classList.contains('farmFoldMotion'),
            null,
            { timeout: 4000 },
          );
          await loc.evaluate((e) => {
            const outer = e.ownerDocument.scrollingElement;
            if (outer) outer.scrollTop = 0;
            for (
              let n = e.parentElement;
              n && n !== outer;
              n = n.parentElement
            ) {
              if (
                n.scrollHeight > n.clientHeight &&
                /auto|scroll/.test(getComputedStyle(n).overflowY)
              )
                n.scrollTop = 0;
            }
            e.scrollIntoView({
              block: 'center',
              inline: 'nearest',
              behavior: 'instant',
            });
          });
          await p.evaluate(
            () =>
              new Promise((r) =>
                requestAnimationFrame(() => requestAnimationFrame(r)),
              ),
          );
        }
        if (
          !cfg.event &&
          ![
            'alarm-checkbox-hover',
            'keyboard-focus',
            'pointer-pressed',
          ].includes(name) &&
          !name.startsWith('fold-motion-') &&
          !name.startsWith('page-scroll') &&
          !name.startsWith('touch-drawer')
        ) {
          await p.mouse.move(0, 0);
          await p.evaluate(
            () =>
              new Promise((f) =>
                requestAnimationFrame(() => requestAnimationFrame(f)),
              ),
          );
        }
        // Set deterministic *real input* for native controls. A dead button's last mouse location
        // otherwise hovers whichever checkbox moves underneath, especially after the dialog scrolls.
        // Native hover is also captured as its own real state; do not turn it off or style it away.
        if (name === 'alarm-checkbox-hover') {
          await p.mouse.move(0, 0);
          await loc.scrollIntoViewIfNeeded();
          const rect = await loc.boundingBox();
          if (!rect) throw Error('Native hover has no box');
          await p.mouse.move(
            rect.x + rect.width / 2,
            rect.y + rect.height / 2,
            { steps: 6 },
          );
          await p.waitForFunction(
            (q) => {
              const e = document.querySelector(q);
              return e?.matches(':hover');
            },
            q,
            { timeout: 4000 },
          );
        } else if (
          name.startsWith('alarm-') &&
          (await p.locator('#alarmSelectDialog[open]').count())
        ) {
          await p.mouse.move(0, 0);
          if (
            await p
              .locator('#alarmSelectDialog input[type=checkbox]:hover')
              .count()
          )
            throw Error('pointer was not neutral at alarm measurement');
        }
        // Browser may retain transient raster/compositor layers after computed transforms already settle. Wait for the fully presented end state, without suppressing motion/scroll fixtures.
        if (
          !controlPass &&
          !name.startsWith('fold-motion-') &&
          !name.startsWith('page-scroll')
        )
          await p.waitForTimeout(1200);
        const reached = await loc.evaluate((e) => {
          const r = e.getBoundingClientRect(),
            x = Math.min(
              innerWidth - 1,
              Math.max(
                0,
                (Math.max(0, r.left) + Math.min(innerWidth, r.right)) / 2,
              ),
            ),
            y = Math.min(
              innerHeight - 1,
              Math.max(
                0,
                (Math.max(0, r.top) + Math.min(innerHeight, r.bottom)) / 2,
              ),
            );
          const t = document.elementFromPoint(x, y);
          return {
            inViewport:
              r.width > 0 &&
              r.height > 0 &&
              r.right > 0 &&
              r.bottom > 0 &&
              r.left < innerWidth &&
              r.top < innerHeight,
            hit: !!t && (t === e || e.contains(t)),
            visible: e.checkVisibility({ checkOpacity: true }),
            tag: e.localName,
          };
        });
        if (!reached.inViewport || !reached.hit || !reached.visible)
          throw Error(
            'Target not visibly reachable: ' +
              name +
              ' ' +
              q +
              ' ' +
              JSON.stringify(reached),
          );
        if (controlPass) {
          const controls = await inspectControlStates(
            p,
            captureCdp,
            scanned,
            name.split('-')[0],
          );
          const json = Buffer.from(JSON.stringify(controls));
          samples.push({
            name,
            selector: q,
            reached,
            profiles: controls.records.length,
            states: objects(zlib.gzipSync(json, { level: 4 }), 'json.gz'),
          });
          return;
        }
        const readVisible = async () => {
          const state = await p.evaluate(snapshot, { properties: props });
          if(['drawer','profile-entry-ready','profile'].includes(name)){if(engine==='chromium'&&!generatedCdp)generatedCdp=await c.newCDPSession(p);state.generatedPaint=await inspectGeneratedPaint(p,generatedCdp);}
          if(name==='minimal-accent-switched'||name==='minimal-accent-restored')state.accentChoice=await p.evaluate(()=>({event:window.__farmLiveAccentInteraction,root:document.documentElement.dataset.farmAccent,stored:localStorage.getItem('farmMinimalAccent'),visibleLabel:document.querySelector('#farmAccentUnified').textContent.trim(),selectedValue:document.querySelector('#farmAccent').value}));
          if(name==='history-delete-cancelled'){
            if(!p.__farmHistoryCancellation?.nativeDismissed)throw Error('Missing native history confirmation receipt');
            state.historyConfirmation=p.__farmHistoryCancellation;
          }
          if (extra?.raster) state.raster = extra.raster;
          if (extra?.decorativeLayer) {
            state.decoration = await p
              .locator(extra.decorativeLayer)
              .evaluate((el, phase) => {
                const data = [...el.children].map((x, n) => {
                  const b = x.getBoundingClientRect(),
                    c = getComputedStyle(x);
                  return {
                    n,
                    x: b.x,
                    y: b.y,
                    w: b.width,
                    h: b.height,
                    transform: c.transform,
                    opacity: c.opacity,
                    animation: c.animationName,
                    visible:
                      b.right > 0 &&
                      b.bottom > 0 &&
                      b.left < innerWidth &&
                      b.top < innerHeight &&
                      Number(c.opacity) > 0,
                  };
                });
                return {
                  phase,
                  painted: data.filter((x) => x.visible).length,
                  items: data,
                };
              }, extra.phase);
            if (
              !state.decoration.painted ||
              !state.decoration.items.some((x) => x.animation !== 'none')
            )
              throw Error(
                'Seasonal animation has no real visible geometry: ' + name,
              );
          }
          if (extra?.frame) {
            const f = await p
              .locator(extra.frame)
              .elementHandle()
              .then((el) => el.contentFrame());
            await f.locator(extra.inner).waitFor({ state: 'visible' });
            state.frame = await f.evaluate(snapshot, { properties: props });
            if (!state.frame.nodes.length)
              throw Error('Empty/suppressed tutorial document');
          }
          return state;
        };
        const { raw, state } = await capturedPair(
          readVisible, screenshot, (ms) => p.waitForTimeout(ms), name,
        );
        const paletteProof =
          cfg.theme === probeID
            ? await assertTestPalette(p, name, cfg.mode, state)
            : undefined;
        if (cfg.theme === probeID) {
          const d =
            extra?.frame && name.startsWith('tutorial')
              ? await p
                  .locator(extra.frame)
                  .elementHandle()
                  .then((x) => x.contentFrame())
              : p;
          state.dependencyAudit = await probeDependencies(d, publicRoles);
        }
        if(glyphOnly){
          const data=await glyphMeasure(p,raw);const folder=path.join(OUT,'rendered-text');
          fs.mkdirSync(folder,{recursive:true});
          fs.writeFileSync(path.join(folder,cfg.id+'--'+side+'--'+name+'.json'),JSON.stringify(data));
        }
        if (nativeInputs) {
          const wantsTouch = process.env.FARM_TOUCH_HOLD === '1';
          if (wantsTouch && (engine !== 'chromium' || cfg.view === 'desktop'))
            throw Error('Touch-hold proof requires a Chromium touch-emulated portrait/landscape profile');
          const records = await inspectNative(p, objects, name, {touch: wantsTouch});
          const dir = path.join(OUT, 'native-input');
          fs.mkdirSync(dir, {recursive: true});
          if(![1,2].includes(captureOrdinal))throw Error('Missing independently identified native-input sweep');
          const label=sideOrder[0]===sideOrder[1]?side+'-self-'+captureOrdinal:side,sourceRevision=side==='r9'?R9:(process.env.GITHUB_SHA||git('rev-parse','HEAD').toString().trim());
          fs.writeFileSync(path.join(dir,cfg.id+'--'+label+'--'+name+'.json'),JSON.stringify({...records,provenance:{source:side,captureOrdinal,sourceRevision}}));
        }
        const shot = objects(raw, 'png'),
          json = Buffer.from(JSON.stringify(state)),
          styles = objects(zlib.gzipSync(json, { level: 4 }), 'json.gz');
        samples.push({
          name,
          paletteProof,
          selector: q,
          reached,
          visibleElements: state.nodes.length,
          screenshot: shot,
          computed: styles,
          bytes: raw.length,
          stateProfiles: state.controlStates?.records.length,
          paletteDependency: state.dependencyAudit
            ? {
                visible: state.dependencyAudit.visible,
                responding: state.dependencyAudit.responding,
                painted: state.dependencyAudit.painted,
                paintResponding: state.dependencyAudit.paintResponding,
                fixed: state.dependencyAudit.fixed,
              }
            : undefined,
          foreground: state.contrast.length,
          contrastBelow: state.contrast.filter(
            (r) => !r.mixedBackdrop && r.ratio < r.target,
          ).length,
          contrastMixed: state.contrast.filter((r) => r.mixedBackdrop).length,
          frame: state.frame
            ? {
                theme: state.frame.theme,
                mode: state.frame.mode,
                nodes: state.frame.nodes.length,
              }
            : undefined,
        });
        if (nativeInputs) throw finishedNativeScene;
      },
      {
        ...cfg,
        isolatedNative: nativeInputs,
        browserEngine: engine,
        onGroupFailure: async (group,e) => { failures.push(await captureFailedScene(p,objects,group,e)); },
        afterReload:
          cfg.theme === probeID
            ? () => selectTestTheme(p, cfg.mode)
            : undefined,
      },
    );
    if(side!=='r9'){
      const {page:instrument}=await getRoleInstrument();
      roleAudit=await runtimeRoles(instrument,publicRoles,cfg.theme===probeID,entryRoles);
    }
    return { samples, events, resources, roleAudit, failures, ...(p.__farmTutorialReport?{tutorialReadiness:p.__farmTutorialReport}:{}) };
  } catch (e) {
    const debug = await p
      .evaluate(() =>
        Object.fromEntries(
          [
            '#alarmSelectDialog',
            '#alarmSelectList',
            '#alarmSelectList .alarmEditRow',
            '#alarmSelectList .alarmEditLine',
            '#alarmSelectList .editNode',
            '#alarmSelectList .alarmNodePanel',
            '#alarmSelectList .alarmNodePanel input[type=time]',
            '#farmUnifiedMenu',
            '#farmGuide',
          ].map((q) => {
            const el = document.querySelector(q);
            return [
              q,
              el
                ? {
                    open: el.open,
                    hidden: el.hidden,
                    display: getComputedStyle(el).display,
                    r: el.getBoundingClientRect().toJSON(),
                    inert: el.inert,
                  }
                : null,
            ];
          }),
        ),
      )
      .catch(() => null);
    return {
      samples,
      events,
      resources,
      roleAudit,
      failures,
      error: String(e).slice(0, 1500),
      debug,
    };
  } finally {
    try{await c.close();}finally{if(independentRenderer)await runner.close();}
  }
}
function compare(a, b) {
  let bad = 0;
  const differences = [],
    contrastRegressions = [];
  for (const x of a.samples) {
    const y = b.samples.find((v) => v.name === x.name);
    if (!y) {
      bad++;
      continue;
    }
    let changedPixels = 0,
      diffHash = null;
    if (x.screenshot !== y.screenshot) {
      const read = (h) =>
          PNG.sync.read(fs.readFileSync(path.join(assets, h + '.png'))),
        aa = read(x.screenshot),
        bb = read(y.screenshot),
        d = new PNG({ width: aa.width, height: aa.height });
      for (let k = 0; k < aa.data.length; k += 4) {
        let changed = false;
        for (let j = 0; j < 4; j++)
          if (aa.data[k + j] !== bb.data[k + j]) changed = true;
        if (changed) {
          changedPixels++;
          d.data.set([255, 40, 0, 255], k);
        }
      }
      if (changedPixels) diffHash = objects(PNG.sync.write(d), 'png');
    }
    let styleDiff = [];
    if (x.computed !== y.computed) {
      const read = (h) =>
          JSON.parse(
            zlib.gunzipSync(fs.readFileSync(path.join(assets, h + '.json.gz'))),
          ),
        aa = read(x.computed),
        bb = read(y.computed);
      for (const [label, prev, next] of [
        ['top', aa, bb],
        ['frame', aa.frame, bb.frame],
      ]) {
        if (!prev || !next) continue;
        const history = new Map(prev.contrast.map((x) => [x.key, x]));
        for (const cur of next.contrast) {
          const old = history.get(cur.key);
          if (
            old &&
            !old.mixedBackdrop &&
            !cur.mixedBackdrop &&
            cur.ratio < cur.target &&
            cur.ratio < old.ratio
          )
            contrastRegressions.push({
              scene: x.name,
              document: label,
              node: cur.key,
              baseline: old.ratio,
              candidate: cur.ratio,
              required: cur.target,
            });
        }
      }
      for (const k of [
        'nodes',
        'paintLayers',
        'generatedPaint',
        'accentChoice',
        'historyConfirmation',
        'interaction',
        'contrast',
        'scroll',
        'frame',
        'theme',
        'mode',
        'accent',
        'raster',
        'decoration',
        'controlStates',
      ])
        if (JSON.stringify(aa[k]) !== JSON.stringify(bb[k])) styleDiff.push(k);
    }
    if (changedPixels || styleDiff.length) {
      bad++;
      differences.push({
        name: x.name,
        changedPixels,
        styleDiff,
        diff: diffHash,
      });
    }
  }
  return {
    pass:
      !bad &&
      !contrastRegressions.length &&
      !a.error &&
      !b.error &&
      a.samples.length === b.samples.length &&
      !a.events.length &&
      !b.events.length,
    errors: [a.error, b.error].filter(Boolean),
    bad,
    differences,
    contrastRegressions,
  };
}
if (process.env.EVENTS === '1') {
  tasks.length = 0;
  for (const event of calendarFixtures)
    for (const view of Object.keys(views))
      tasks.push({
        theme: 'newyear',
        mode: event.mode,
        view,
        accent: 'default',
        event,
        id: [event.key, view].join('-'),
      });
}
if (process.env.PROBE === '1') {
  tasks.length = 0;
  for (const mode of ['light', 'dark'])
    for (const view of Object.keys(views))
      tasks.push({
        theme: probeID,
        mode,
        view,
        accent: 'default',
        id: [probeID, mode, view].join('-'),
      });
}
const selected = tasks.filter(
    (x) => !process.env.CASE || new RegExp(process.env.CASE).test(x.id),
  ),
  summary = [];
if(!selected.length)throw Error('No test configurations matched CASE; there is no visual verdict');
let jobs = [...selected],
  workers = Math.max(1, Math.min(6, Number(process.env.WORKERS) || 1));
const must = [
  'home',
  'planner-inputs',
  'planner-folded',
  'planner-expanded',
  'planner-editing',
  'alarm-setup',
  'alarm-select',
  'alarm-node-disabled',
  'alarm-node-checked',
  'alarm-edit',
  'alarm-node-time',
  'history-saved',
  'historical-plan-reopened',
  'history-delete-cancelled',
  'legacy-record-details',
  'legacy-record-folded',
  'profile',
  'profile-entry-ready',
  'arcade-entry-ready',
  'profile-reset',
  'titles-selected',
  'certification-badge',
  'special-title',
  'calculator',
  'calculator-parameters',
  'settings',
  'theme-menu-open',
  'menu-closed',
  'history-preferences',
  'developer',
  'developer-deployment',
  'notice-manager',
  'alarm-announcement-details',
  'newyear-announcement-details',
  'tutorial-dialog',
  'tutorial-prev-disabled',
  'tutorial-live-frame',
  'tutorial-embedded-settings',
  'keyboard-focus',
  'pointer-pressed',
  'fold-motion-early',
  'fold-motion-late',
  'page-scrolled',
  'page-scroll-returned',
  'busy-open',
  'busy-added',
  'plan-warning',
  'shortcut-expanded',
  'shortcut-collapsed',
  'calculator-maturity-slider',
  'calculator-water-empty',
  'calculator-water-full',
  'calculator-date-mode',
  'arcade-independent-art',
  'arcade-author-poster',
  'arcade-public-card',
  'install-overview',
  'install-features',
  'install-safari-guide',
  'install-profile-guide',
  'install-return-to-app',
];
async function worker() {
  while (jobs.length) {
    const cfg = jobs.shift();
    const a =
        cfg.theme === probeID
          ? { samples: [], events: [] }
          : await run(cfg, sideOrder[0],false,1),
      b = await run(cfg, sideOrder[1],false,2),
      r =
        cfg.theme === probeID
          ? {
              pass:
                !b.error &&
                !b.events.length &&
                (process.env.STAGES
                  ? b.samples.length > 0
                  : b.samples.some((s) => s.name === 'tutorial-live-frame')),
              errors: [b.error].filter(Boolean),
              bad: 0,
              differences: [],
            }
          : compare(a, b);
    if (process.env.CONTROLS === '1' && engine === 'chromium' && !cfg.event) {
      const ca = cfg.theme === probeID ? null : await run(cfg, 'r9', true),
        cb = await run(
          cfg,
          controlR9 ? 'r9' : 'candidate',
          true,
        );
      if (ca) a.controlCoverage = ca.samples;
      b.controlCoverage = cb.samples;
      for (const [label, pass, base] of [
        ['r9', ca, a],
        ['candidate', cb, b],
      ]) {
        if (!pass) continue;
        if (
          pass.error ||
          pass.events.length ||
          pass.samples.length !== base.samples.length
        ) {
          r.pass = false;
          r.errors.push(
            label +
              ' separate control tour: ' +
              (pass.error || pass.events.join(';') || 'missing states'),
          );
        }
        for (const row of pass.samples) {
          const orig = base.samples.find((x) => x.name === row.name);
          if (orig) {
            orig.stateProfiles = row.profiles;
            orig.controlComputed = row.states;
          }
        }
      }
      if (ca)
        for (const x of ca.samples) {
          const y = cb.samples.find((q) => q.name === x.name);
          if (!y || x.states !== y.states) {
            r.pass = false;
            r.differences.push({
              name: x.name,
              changedPixels: 0,
              styleDiff: ['isolated visible control pseudo states'],
              diff: null,
            });
          }
        }
    }
    const expected = cfg.event
        ? [
            'public-home',
            ...{
              notice: ['public-newyear-announcement'],
              countdown: ['public-countdown', 'public-countdown-next'],
              particles: ['public-particles-a', 'public-particles-b'],
              after: ['public-decorations-ended'],
            }[cfg.event.kind],
          ]
        : [
            ...must,
            ...(cfg.view === 'desktop' ? ['alarm-checkbox-hover'] : []),
            ...(['classic', probeID].includes(cfg.theme)
              ? ['settings-switch-roundtrip']
              : []),
            ...(cfg.theme === 'minimal' ? ['minimal-accent-menu','minimal-accent-switched','minimal-accent-restored'] : []),
            ...(['spring', 'christmas'].includes(cfg.theme)
              ? ['seasonal-motion-a', 'seasonal-motion-b']
              : []),
            ...(cfg.view !== 'desktop'
              ? ['touch-drawer-open', 'touch-drawer-dismissed']
              : []),
          ],
      missing = process.env.STAGES
        ? []
        : expected.flatMap((n) => [
            ...(!b.samples.some((x) => x.name === n) ? ['candidate:' + n] : []),
            ...(cfg.theme !== probeID && !a.samples.some((x) => x.name === n)
              ? ['r9:' + n]
              : []),
          ]);
    if (
      !process.env.STAGES ||
      process.env.STAGES.split(',').includes('season-art')
    )
      if (['spring', 'christmas'].includes(cfg.theme)) {
        for (const side of [a, b]) {
          const first = side.samples.find(
              (x) => x.name === 'seasonal-motion-a',
            ),
            last = side.samples.find((x) => x.name === 'seasonal-motion-b');
          if (first && last && first.screenshot === last.screenshot) {
            r.pass = false;
            r.errors.push(
              'Frozen seasonal animation: both independently sampled frames are identical',
            );
          }
        }
      }
    if (!b.samples.length || (cfg.theme !== probeID && !a.samples.length)) {
      r.pass = false;
      r.errors.push('No visible screenshots were captured on a required side; an empty stage filter is not a passing run');
    }
    if (missing.length) {
      r.pass = false;
      r.errors.push('Missing expected actual scenes: ' + missing.join(', '));
    }
    const out = {
      ...cfg,
      scope: cfg.event
        ? 'public-calendar'
        : process.env.STAGES
          ? 'DEBUG-' + process.env.STAGES
          : 'all-required-scenes',
      missing,
      baseline: R9,
      ...(nativeInputs ? {nativeInputScenes: [...nativeScenes],nativeSourceSchema:1,requireDateSelection:process.env.FARM_REAL_TEXT_SELECTION==='1'} : {}),
      candidate:
        process.env.GITHUB_SHA || git('rev-parse', 'HEAD').toString().trim(),
      browser: engine + ' ' + browser.version(),
      actualHardware: false,
      nativePixelRatio: density,
      renderer: headed ? 'Browser with a real window on a private Linux X display' :
        engine === 'chromium'
          ? process.env.USE_FULL_CHROMIUM === '1'
            ? 'Chromium unified-headless (full binary)'
            : 'Chromium headless shell'
          : engine === 'webkit' ? 'Playwright WebKit MiniBrowser (not iPhone Safari)' : 'Firefox headless',
      scrollInput: engine === 'webkit' ? 'keyboard PageDown/Home' : 'wheel',
      fontProof,
      independentRenderer,
      sideOrder,
      baselineControl: controlR9 || candidateSelf || missingCatalog,
      r9: a,
      candidateResult: b,
      result: r,
    };
    fs.writeFileSync(
      path.join(OUT, cfg.id + '.json'),
      JSON.stringify(out, null, 2),
    );
    summary.push({
      id: cfg.id,
      pass: r.pass,
      scenes: b.samples.length,
      errors: r.errors,
      diffs: r.differences.length,
    });
    console.log(
      cfg.id,
      r.pass ? 'PASS' : 'FAIL',
      a.samples.length + '/' + b.samples.length,
      r.errors[0]?.slice(0, 135) ||
        r.differences
          .map((x) => x.name + ':' + x.changedPixels)
          .slice(0, 4)
          .join(','),
      a.events[0] || b.events[0] || '',
    );
  }
}
try {
  await Promise.all(Array.from({ length: workers }, worker));
} finally {
  await browser.close();
  if(roleInstrument)await roleInstrument.then(x=>x.browser.close()).catch(()=>{});
  fs.writeFileSync(
    path.join(OUT, 'index.json'),
    JSON.stringify(
      {
        baseline: R9,
        kind:
          engine + ' browser, virtual viewport; not an iPhone hardware test',
        strictPixelTolerance: 0,
        ...(nativeInputs ? {nativeInputScenes: [...nativeScenes],nativeSourceSchema:1,requireDateSelection:process.env.FARM_REAL_TEXT_SELECTION==='1'} : {}),
        expected: selected.length,
        completed: summary.length,
        summary,
      },
      null,
      2,
    ),
  );
}
if (
  !selected.length ||
  summary.length !== selected.length ||
  summary.some((x) => !x.pass)
)
  process.exitCode = 1;

if (nativeInputs) {
  const { compareNativeDirectory } = await import('./theme-real-input-report.mjs');
  const r = compareNativeDirectory(OUT);
  console.log('Real input states:', JSON.stringify(r.totals));
  if (!r.pass) process.exitCode = 1;
}
