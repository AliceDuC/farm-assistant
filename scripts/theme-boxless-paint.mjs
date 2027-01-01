// A display:contents element has no principal box and fails checkVisibility(), but its generated
// boxes still paint. This never makes them interactive evidence: first open and hit a real control,
// compare its unaltered screenshot, then inspect the browser's independent layout of the underlay.
const paintKeys = [
  'content',
  'display',
  'position',
  'top',
  'left',
  'right',
  'bottom',
  'width',
  'height',
  'zIndex',
  'opacity',
  'backgroundColor',
  'backgroundImage',
  'backdropFilter',
  'webkitBackdropFilter',
  'maskImage',
  'webkitMaskImage',
  'transform',
  'pointerEvents',
  'visibility',
];
export async function inspectGeneratedPaint(
  p,
  cdp,
  { host = '#farmDrawerFooter', kind = 'before' } = {},
) {
  if (!['before', 'after'].includes(kind))
    throw Error('Unexpected generated paint type');
  const state = await p.evaluate(
    ({ host, kind, paintKeys }) => {
      const e = document.querySelector(host);
      if (!e) return { error: 'missing host' };
      const cs = getComputedStyle(e);
      if (cs.display !== 'contents')
        return { error: 'expected boxless display:contents' };
      for (let n = e; n; n = n.parentElement) {
        const s = getComputedStyle(n);
        if (
          n.hidden ||
          s.display === 'none' ||
          s.visibility === 'hidden' ||
          s.visibility === 'collapse' ||
          Number(s.opacity) === 0 ||
          s.contentVisibility === 'hidden'
        )
          return { error: 'hidden ancestor' };
      }
      const ps = getComputedStyle(e, '::' + kind);
      if (
        ['none', 'normal'].includes(ps.content) ||
        ps.display === 'none' ||
        ['hidden', 'collapse'].includes(ps.visibility) ||
        Number(ps.opacity) === 0
      )
        return { error: 'pseudo does not render' };
      const parent = e.getBoundingClientRect(),
        css = Object.fromEntries(paintKeys.map((k) => [k, ps[k] || '']));
      return {
        kind,
        host,
        hostBox: [parent.x, parent.y, parent.width, parent.height],
        css,
        viewport: [innerWidth, innerHeight],
      };
    },
    { host, kind, paintKeys },
  );
  if (state.error) throw Error(host + '::' + kind + ': ' + state.error);
  if (state.hostBox[2] !== 0 || state.hostBox[3] !== 0)
    throw Error('Expected no principal box');
  if (!cdp)
    return {
      ...state,
      layoutProof:
        'CSS declarations only; no independent pseudo geometry on this engine',
    };
  const root = (await cdp.send('DOM.getDocument', { depth: 0 })).root;
  const { nodeId } = await cdp.send('DOM.querySelector', {
    nodeId: root.nodeId,
    selector: host,
  });
  if (!nodeId) throw Error('Missing live generated-box host');
  const { node } = await cdp.send('DOM.describeNode', { nodeId, depth: 1 });
  const generated = node.pseudoElements?.find((x) => x.pseudoType === kind);
  if (!generated) throw Error('Engine did not generate ' + host + '::' + kind);
  const { model } = await cdp.send('DOM.getBoxModel', {
    backendNodeId: generated.backendNodeId,
  });
  const q = model?.border;
  if (!Array.isArray(q) || q.length !== 8 || !q.every(Number.isFinite))
    throw Error('Missing actual generated border quad');
  const xs = q.filter((_, i) => i % 2 === 0),
    ys = q.filter((_, i) => i % 2 === 1);
  const bounds = [
    Math.min(...xs),
    Math.min(...ys),
    Math.max(...xs),
    Math.max(...ys),
  ];
  if (
    bounds[2] <= Math.max(0, bounds[0]) ||
    bounds[3] <= Math.max(0, bounds[1]) ||
    bounds[0] >= state.viewport[0] ||
    bounds[1] >= state.viewport[1] ||
    model.width <= 0 ||
    model.height <= 0
  )
    throw Error('No generated box intersects the viewport');
  return {
    ...state,
    layoutProof: 'Chromium DOM.getBoxModel on pseudo-element itself',
    borderQuad: q,
    contentQuad: model.content,
    size: [model.width, model.height],
  };
}
