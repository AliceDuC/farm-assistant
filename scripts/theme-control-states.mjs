// Extra browser-engine coverage for the displayed peripheral controls. No click handlers, records or user data are changed.
// Real keyboard focus and real pointer-down are covered independently by the main scenario runner.
const selector =
  'button,a[href],input,select,textarea,summary,[role=button],[role=switch],[role=option],[tabindex="0"]';
const properties = [
  'color',
  'backgroundColor',
  'backgroundImage',
  'borderColor',
  'boxShadow',
  'textShadow',
  'borderRadius',
  'outlineColor',
  'outlineStyle',
  'outlineWidth',
  'outlineOffset',
  'opacity',
  'filter',
  'transform',
  'fontWeight',
  'width',
  'height',
  'padding',
  'margin',
  'cursor',
];
export async function inspectControlStates(page, client, seen, group) {
  if (!client)
    return {
      engine:
        'unsupported: selector-state instrumentation requires Chromium CDP',
      records: [],
    };
  const controls = await page.evaluate(
    ({ selector }) => {
      const css = (e) =>
        e.id
          ? '#' + CSS.escape(e.id)
          : e === document.documentElement
            ? 'html'
            : css(e.parentElement) +
              '>' +
              e.localName +
              ':nth-child(' +
              (Array.from(e.parentElement.children).indexOf(e) + 1) +
              ')';
      return [...document.querySelectorAll(selector)]
        .filter((el) => {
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
          if (w <= 0 || h <= 0) return false;
          return [
            [0.5, 0.5],
            [0.2, 0.4],
            [0.8, 0.6],
          ].some(([a, b]) => {
            const top = document.elementFromPoint(l + w * a, t + h * b);
            return top && (el === top || el.contains(top));
          });
        })
        .map((el) => ({
          css: css(el),
          tag: el.localName,
          disabled: el.matches(':disabled,[aria-disabled=true]'),
          checked: el.matches(
            ':checked,[aria-checked=true],[aria-selected=true],[aria-pressed=true]',
          ),
          expanded: el.getAttribute('aria-expanded'),
          state: el.className?.baseVal ?? String(el.className),
          label:
            el.getAttribute('aria-label') ||
            el.innerText?.trim().slice(0, 70) ||
            el.type ||
            el.localName,
        }));
    },
    { selector },
  );
  await client.send('DOM.enable');
  await client.send('CSS.enable');
  const root = (await client.send('DOM.getDocument', { depth: 0 })).root.nodeId;
  const records = [];
  const read = async (el, props) => {
    void getComputedStyle(el).color;
    await Promise.all(
      el
        .getAnimations()
        .filter(
          (a) =>
            a.constructor.name === 'CSSTransition' &&
            Number.isFinite(a.effect?.getComputedTiming().endTime),
        )
        .map((a) => a.finished.catch(() => {})),
    );
    const st = getComputedStyle(el),
      r = el.getBoundingClientRect();
    return {
      style: Object.fromEntries(props.map((k) => [k, st[k]])),
      bounds: [r.width, r.height],
    };
  };
  for (const c of controls) {
    const loc = page.locator(c.css);
    const base = await loc.evaluate(read, properties),
      signature = [
        group,
        c.css,
        c.state,
        c.disabled,
        c.checked,
        c.expanded,
        JSON.stringify(base),
      ].join(';');
    if (seen.has(signature)) continue;
    seen.add(signature);
    const { nodeId } = await client.send('DOM.querySelector', {
      nodeId: root,
      selector: c.css,
    });
    if (!nodeId)
      throw Error('Visible control lost before pseudo-state scan ' + c.css);
    const states = { default: base };
    if (!c.disabled) {
      try {
        for (const [key, s] of [
          ['active', ['active']],
          ['keyboard-focus', ['focus', 'focus-visible']],
          ['hover', ['hover']],
        ]) {
          await client.send('CSS.forcePseudoState', {
            nodeId,
            forcedPseudoClasses: s,
          });
          states[key] = await loc.evaluate(read, properties);
        }
      } finally {
        await client.send('CSS.forcePseudoState', {
          nodeId,
          forcedPseudoClasses: [],
        });
      }
    }
    records.push({ ...c, states });
  }
  return {
    engine:
      'Chromium actual computed styles with DevTools-forced pseudo states; real pointer/keyboard separately',
    records,
  };
}
