// Supplemental, visible glyph interiors only. Never perform this calibration on the raw release tour.
// Natural screenshot + three diagnostic captures at identical geometry: transparent ink reveals
// the local background; two distinct calibration colours identify ink even for foreground==background.
// Natural fill must also equal the browser-declared solid ink. Shadows, nonopaque or blended
// text, and no solid glyph interiors stay unmeasured. Calibration sheets are removed in finally;
// their images are neither stored nor used as release comparison screenshots.
import { PNG } from 'pngjs';
export async function actualTextContrast(p, original) {
  const before = await p.evaluate(() => {
    const crc = document
        .createElement('canvas')
        .getContext('2d', { willReadFrequently: true }),
      out = [],
      ids = new Set();
    const lookup = (el) =>
      el.id
        ? '#' + el.id
        : el.parentElement
          ? lookup(el.parentElement) +
            '>' +
            el.tagName.toLowerCase() +
            ':' +
            Array.from(el.parentElement.children).indexOf(el)
          : 'html';
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    let node;
    while ((node = walker.nextNode())) {
      if (!/[\p{L}\p{N}]/u.test(node.nodeValue) || !node.parentElement)
        continue;
      const e = node.parentElement;
      if (
        !e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) ||
        e.matches('option,style,script,:disabled')
      )
        continue;
      const r = document.createRange();
      r.selectNodeContents(node);
      const rects = [...r.getClientRects()]
        .map((x) => [
          Math.max(0, x.left),
          Math.max(0, x.top),
          Math.min(innerWidth, x.right),
          Math.min(innerHeight, x.bottom),
        ])
        .filter(
          ([l, t, r, b]) =>
            r > l + 1 &&
            b > t + 1 &&
            [0.17, 0.5, 0.85].some((k) => {
              const h = document.elementFromPoint(l + (r - l) * k, (t + b) / 2);
              return h === e || e.contains(h);
            }),
        );
      if (!rects.length) continue;
      const s = getComputedStyle(e),
        key = lookup(e) + ':text' + [...e.childNodes].indexOf(node),
        flags = [];
      let gradient = false;
      for (let a = e; a; a = a.parentElement) {
        const c = getComputedStyle(a);
        gradient ||= c.backgroundImage !== 'none';
        if (+c.opacity !== 1) flags.push('group-opacity');
        if (c.mixBlendMode !== 'normal') flags.push('blend');
        if (c.filter !== 'none') flags.push('filter');
      }
      if (s.textShadow !== 'none') flags.push('text-shadow');
      crc.clearRect(0, 0, 1, 1);
      crc.fillStyle = s.webkitTextFillColor || s.color;
      crc.fillRect(0, 0, 1, 1);
      const fg = [...crc.getImageData(0, 0, 1, 1).data];
      if (fg[3] !== 255) flags.push('nonopaque-foreground');
      const wanted =
        parseFloat(s.fontSize) >= 24 ||
        (parseFloat(s.fontSize) >= 18.66 && +s.fontWeight >= 700)
          ? 3
          : 4.5;
      const label = node.nodeValue.trim().slice(0, 65);
      out.push({
        key,
        label,
        rects,
        fg,
        target: wanted,
        gradient,
        flags: [...new Set(flags)],
      });
      ids.add(e);
    }
    window.__farmContrastRects = () =>
      [...ids].map((e) => {
        const r = e.getBoundingClientRect();
        return [lookup(e), r.x, r.y, r.width, r.height];
      });
    return {
      entries: out,
      rects: window.__farmContrastRects(),
      geometry: [innerWidth, innerHeight, scrollX, scrollY, devicePixelRatio],
    };
  });
  const diagnosticPaint = async (color) => {
    const css = await p.addStyleTag({
      content:
        'html,body,body * { -webkit-text-fill-color: ' +
        color +
        ' !important; }',
    });
    try {
      await p.evaluate(
        () =>
          new Promise((f) =>
            requestAnimationFrame(() => requestAnimationFrame(f)),
          ),
      );
      const check = await p.evaluate(() => ({
        r: window.__farmContrastRects(),
        g: [innerWidth, innerHeight, scrollX, scrollY, devicePixelRatio],
      }));
      if (
        JSON.stringify(check.r) !== JSON.stringify(before.rects) ||
        JSON.stringify(check.g) !== JSON.stringify(before.geometry)
      )
        throw Error(
          'Calibration changed the geometry; no readable contrast result',
        );
      return PNG.sync.read(
        await p.screenshot({ animations: 'allow', timeout: 12000 }),
      );
    } finally {
      await css.evaluate((el) => el.remove());
      await css.dispose();
    }
  };
  let bg, calA, calB;
  try {
    bg = await diagnosticPaint('transparent');
    calA = await diagnosticPaint('rgb(255,0,176)');
    calB = await diagnosticPaint('rgb(0,192,48)');
  } finally {
    await p.evaluate(() => {
      delete window.__farmContrastRects;
    });
  }
  const image = PNG.sync.read(original);
  if (
    before.geometry[4] !== 1 ||
    image.width !== bg.width ||
    image.height !== bg.height
  )
    throw Error('Unexpected screenshot density/size');
  const lin = (c) => {
      c /= 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    },
    L = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return before.entries.map(
    ({ key, label, rects, fg, flags, target, gradient }) => {
      if (flags.length)
        return { key, label, target, gradient, status: flags.join(',') };
      let n = 0,
        min = Infinity,
        max = 0;
      const fgL = L(...fg),
        colors = new Set();
      for (const [l, t, r, b] of rects) {
        for (let y = Math.ceil(t); y < Math.floor(b); y++)
          for (let x = Math.ceil(l); x < Math.floor(r); x++) {
            const i = (y * image.width + x) * 4,
              v = image.data,
              back = bg.data;
            if (v[i] !== fg[0] || v[i + 1] !== fg[1] || v[i + 2] !== fg[2])
              continue;
            if (
              calA.data[i] !== 255 ||
              calA.data[i + 1] !== 0 ||
              calA.data[i + 2] !== 176 ||
              calB.data[i] !== 0 ||
              calB.data[i + 1] !== 192 ||
              calB.data[i + 2] !== 48
            )
              continue;
            const bl = L(back[i], back[i + 1], back[i + 2]),
              r = (Math.max(fgL, bl) + 0.05) / (Math.min(fgL, bl) + 0.05);
            colors.add((back[i] << 16) | (back[i + 1] << 8) | back[i + 2]);
            n++;
            min = Math.min(min, r);
            max = Math.max(max, r);
          }
      }
      return n < 5
        ? {
            key,
            label,
            target,
            gradient,
            status: 'no-sufficient-solid-glyph-interior',
          }
        : {
            key,
            label,
            target,
            gradient,
            status: 'measured',
            fullyPaintedGlyphPixels: n,
            backgroundRGBCount: colors.size,
            min: +min.toFixed(3),
            max: +max.toFixed(3),
            belowAA: min < target,
          };
    },
  );
}
