// Supplemental probes. The legacy reference and its screenshots are never modified by these functions.
// Read the same live entry styles on both builds. Do not create a canvas/draw in a renderer
// whose next frame will be compared; the old document is allowed not to define the new contract.
export async function readEntryRoles(page, keys) {
  return page.evaluate((keys) => {
    const root=document.documentElement, css=getComputedStyle(root);
    return {theme:root.dataset.farmTheme,mode:root.dataset.farmMode,
      values:Object.fromEntries(keys.map(k=>[k,css.getPropertyValue('--theme-'+k).trim()]))};
  }, keys);
}
export async function runtimeRoles(doc, keys, isProbe, entry) {
  if (!entry || typeof entry.values!=='object' || !entry.theme || !entry.mode)
    throw Error('Missing independently captured live entry roles');
  return doc.evaluate(
    ({ keys, isProbe, entry }) => {
      const values = {},
        colorRoles = keys.filter(
          (k) =>
            !k.endsWith('-image') &&
            !['radius', 'radius-scale', 'shadow', 'disabled-opacity'].includes(
              k,
            ),
        );
      for (const k of keys) {
        const v = entry.values[k],
          prop = k.endsWith('-image')
            ? 'background-image'
            : k === 'radius'
              ? 'border-radius'
              : k === 'shadow'
                ? 'box-shadow'
                : k === 'disabled-opacity'
                  ? 'opacity'
                  : k === 'radius-scale'
                    ? 'number'
                    : 'color';
        if (
          !v ||
          v.includes('var(') ||
          (prop === 'number'
            ? !Number.isFinite(Number(v))
            : !CSS.supports(prop, v))
        )
          throw Error('Unresolved live semantic role ' + k + ': ' + v);
        values[k] = v;
      }
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      function lum(role) {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = values[role];
        ctx.fillRect(0, 0, 1, 1);
        const c = ctx.getImageData(0, 0, 1, 1).data;
        if (c[3] !== 255) return null;
        const a = [...c]
          .slice(0, 3)
          .map((x) => x / 255)
          .map((x) =>
            x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4,
          );
        return a[0] * 0.2126 + a[1] * 0.7152 + a[2] * 0.0722;
      }
      const profile = [];
      for (const [text, background] of [
        ['text', 'bg'],
        ['text', 'surface'],
        ['text', 'control'],
        ['on-primary', 'primary'],
        ['selected-text', 'selected'],
      ]) {
        const a = lum(text),
          b = lum(background),
          ratio =
            a == null || b == null
              ? null
              : (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        profile.push({
          text,
          background,
          ratio: ratio == null ? null : Number(ratio.toFixed(3)),
        });
        if (isProbe && ratio != null && ratio < 4.5)
          throw Error(
            'Unreadable role contrast in new palette ' +
              text +
              '/' +
              background +
              ': ' +
              ratio,
          );
      }
      return { values, profile, colorRoleCount: colorRoles.length, capturedEntry:{theme:entry.theme,mode:entry.mode}, rasterScope:'independent post-capture browser' };
    },
    { keys, isProbe, entry },
  );
}
export async function probeDependencies(doc, keys) {
  return doc.evaluate(async (keys) => {
    const root = document.documentElement,
      style = root.style,
      colorKeys = keys.filter(
        (k) =>
          !k.endsWith('-image') &&
          !['radius', 'radius-scale', 'shadow', 'disabled-opacity'].includes(k),
      );
    if (!root.dataset.farmPalette)
      throw Error('Dependency probes require the registered test palette');
    const ink = [
      'color',
      'backgroundColor',
      'backgroundImage',
      'borderTopColor',
      'borderRightColor',
      'borderBottomColor',
      'borderLeftColor',
      'boxShadow',
      'textShadow',
      'fill',
      'stroke',
      'outlineColor',
      'accentColor',
    ];
    const key = (e) =>
      e.id
        ? '#' + e.id
        : e === root
          ? 'html'
          : key(e.parentElement) +
            '>' +
            e.localName +
            ':' +
            Array.from(e.parentElement.children).indexOf(e);
    const elements = [...document.querySelectorAll('body,body *')].filter(
      (el) => {
        const r = el.getBoundingClientRect();
        if (
          !el.checkVisibility({
            checkOpacity: true,
            checkVisibilityCSS: true,
          }) ||
          r.width < 1 ||
          r.height < 1
        )
          return false;
        const l = Math.max(0, r.left),
          t = Math.max(0, r.top),
          w = Math.min(innerWidth, r.right) - l,
          h = Math.min(innerHeight, r.bottom) - t;
        if (w < 1 || h < 1) return false;
        return [
          [0.5, 0.5],
          [0.15, 0.15],
          [0.85, 0.85],
        ].some(([a, b]) => {
          const x = document.elementFromPoint(l + a * w, t + b * h);
          return x && (x === el || el.contains(x));
        });
      },
    );
    // A changed inherited color on an empty wrapper is not proof its face was painted.
    const visiblyColored = (v) =>
        v &&
        v !== 'none' &&
        v !== 'transparent' &&
        !/rgba?\([^)]*(?:,|\/)\s*0(?:\.0+)?\s*\)$/.test(v),
      form = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'OPTION', 'BUTTON']),
      svg = new Set([
        'path',
        'rect',
        'circle',
        'ellipse',
        'line',
        'polyline',
        'polygon',
        'text',
        'use',
      ]);
    function painted(e, c) {
      const out = new Set(),
        text =
          [...e.childNodes].some(
            (n) => n.nodeType === 3 && n.textContent.trim(),
          ) ||
          (form.has(e.tagName) && (!!e.value || !!e.placeholder));
      if (text && visiblyColored(c.color)) out.add('color');
      if (visiblyColored(c.backgroundColor)) out.add('backgroundColor');
      if (c.backgroundImage !== 'none') out.add('backgroundImage');
      for (const side of ['Top', 'Right', 'Bottom', 'Left'])
        if (
          parseFloat(c['border' + side + 'Width']) > 0 &&
          !['none', 'hidden'].includes(c['border' + side + 'Style']) &&
          visiblyColored(c['border' + side + 'Color'])
        )
          out.add('border' + side + 'Color');
      if (c.boxShadow !== 'none') out.add('boxShadow');
      if (text && c.textShadow !== 'none') out.add('textShadow');
      if (svg.has(e.localName)) {
        if (e.localName !== 'line' && visiblyColored(c.fill)) out.add('fill');
        if (parseFloat(c.strokeWidth) > 0 && visiblyColored(c.stroke))
          out.add('stroke');
      }
      if (c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) > 0)
        out.add('outlineColor');
      if (
        e.matches('input:checked,progress,meter,input[type=range]') &&
        c.accentColor !== 'auto'
      )
        out.add('accentColor');
      return [...out];
    }
    const sample = (els) =>
        els.map((e) => {
          const c = getComputedStyle(e);
          return { values: ink.map((k) => c[k]), painted: painted(e, c) };
        }),
      a = sample(elements),
      save = colorKeys.map((k) => [
        k,
        style.getPropertyValue('--theme-' + k),
        style.getPropertyPriority('--theme-' + k),
      ]);
    async function stable() {
      if (!window.__farmTestRaf)
        await new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        );
      else void document.documentElement.offsetTop;
      await Promise.all(
        document
          .getAnimations()
          .filter(
            (a) =>
              ['running', 'pending'].includes(a.playState) &&
              Number.isFinite(a.effect?.getComputedTiming().endTime),
          )
          .map((a) => a.finished.catch(() => {})),
      );
    }
    let result;
    try {
      for (const [i, k] of colorKeys.entries())
        style.setProperty(
          '--theme-' + k,
          'hsl(' +
            ((i * 137.5 + 16) % 360) +
            ' 91% ' +
            (34 + (i % 5) * 4) +
            '%)',
        );
      await stable();
      const b = sample(elements);
      result = elements.map((el, i) => {
        const changed = ink.filter((v, j) => a[i].values[j] !== b[i].values[j]),
          ownInk = [...new Set([...a[i].painted, ...b[i].painted])],
          changedPaint = changed.filter((k) => ownInk.includes(k));
        const protectedGroup = el.closest(
          '[class*=farmTitleChip],[class*=farmAvatarV],.farmAvatarWrap,.farmCertifiedName,.farmProfileVerified,.farmCertBadge,[class*=farmBadge]',
        )
          ? 'identity'
          : el.closest('#farmUnifiedMenu,.farmAccentMenu')
            ? 'native-menu'
            : el.closest('#farmNewYearBanner,#farmNewYearCountdown,#festSnow')
              ? 'seasonal-art'
              : el.closest('.historyStatus,.alarmNode,.farmRecordState')
                ? 'planning-status'
                : (el.getAttribute('style') || '').includes(
                      '--fa-fixed-status-',
                    )
                  ? 'declared-status-warning'
                  : el.closest('#farmGameLayer') ||
                      (el === document.body &&
                        document.documentElement.hasAttribute(
                          'data-farm-game-bar',
                        ))
                    ? 'independent-game-shell'
                    : el.matches('img,canvas,iframe')
                      ? 'bitmap-or-independent-surface'
                      : el.matches(
                            'input[type=checkbox],input[type=radio],select,option',
                          )
                        ? 'native-form'
                        : null;
        return {
          node: key(el),
          tag: el.localName,
          changed,
          ownInk,
          changedPaint,
          protectedGroup,
        };
      });
    } finally {
      for (const [k, v, priority] of save) {
        if (v) style.setProperty('--theme-' + k, v, priority);
        else style.removeProperty('--theme-' + k);
      }
      await stable();
    }
    return {
      visible: elements.length,
      responding: result.filter((x) => x.changed.length > 0).length,
      painted: result.filter((x) => x.ownInk.length).length,
      paintResponding: result.filter((x) => x.changedPaint.length).length,
      fixed: result
        .filter((x) => x.ownInk.length && !x.changedPaint.length)
        .map(({ node, tag, ownInk, protectedGroup }) => ({
          node,
          tag,
          ownInk,
          protectedGroup,
        })),
      perElement: result,
    };
  }, keys);
}
