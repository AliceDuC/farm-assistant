import fs from 'node:fs';
import path from 'node:path';
const dir = path.resolve(process.argv[2] || 'theme-evidence');
const all = fs
  .readdirSync(dir)
  .filter(
    (n) =>
      n.endsWith('.json') &&
      !['fonts.json', 'index.json', 'coverage.json', 'shard.json'].includes(n),
  )
  .map((n) => JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')))
  .filter((x) => x.result);
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ],
  );
const link = (hash, ext, t) =>
  hash
    ? '<a href="objects/' + esc(hash) + '.' + ext + '">' + esc(t) + '</a>'
    : '—';
const rows = [];
let controlProfiles = 0,
  contrastRegressions = 0;
const byTheme = {};
for (const d of all) {
  contrastRegressions += (d.result.contrastRegressions || []).length;
  const t = (byTheme[d.theme] ??= {
    cases: 0,
    pass: 0,
    failed: 0,
    pairedScenes: 0,
    candidateScenes: 0,
    viewports: new Set(),
    modes: new Set(),
    accents: new Set(),
  });
  t.cases++;
  t[d.result.pass ? 'pass' : 'failed']++;
  t.viewports.add(d.view);
  t.modes.add(d.mode);
  t.accents.add(d.accent);
  let paired = 0;
  for (const b of d.candidateResult.samples) {
    controlProfiles += b.stateProfiles || 0;
    const a = d.r9.samples.find((x) => x.name === b.name),
      sameScene = d.result.differences.filter((x) => x.name === b.name),
      diff = sameScene.length
        ? {
            changedPixels: Math.max(
              ...sameScene.map((x) => x.changedPixels || 0),
            ),
            styleDiff: [
              ...new Set(sameScene.flatMap((x) => x.styleDiff || [])),
            ],
            diff: sameScene.find((x) => x.diff)?.diff,
          }
        : null;
    if (a) paired++;
    const cf = a
      ? a.contrastBelow +
        ' → ' +
        b.contrastBelow +
        '; 渐变/混合 ' +
        b.contrastMixed
      : '仅验新配色';
    rows.push(
      '<tr><td>' +
        esc(d.id) +
        '</td><td>' +
        esc(b.name) +
        '</td><td>' +
        esc(b.selector) +
        '</td><td>' +
        esc(b.visibleElements) +
        '</td><td>' +
        link(a?.screenshot, 'png', 'r9 图') +
        ' ' +
        link(b.screenshot, 'png', '候选图') +
        ' ' +
        link(diff?.diff, 'png', '差异图') +
        '<details><summary>并排查看</summary><div class="pair">' +
        (a
          ? '<figure><figcaption>r9</figcaption><img loading="lazy" src="objects/' +
            esc(a.screenshot) +
            '.png"></figure>'
          : '') +
        '<figure><figcaption>候选</figcaption><img loading="lazy" src="objects/' +
        esc(b.screenshot) +
        '.png"></figure></div></details></td><td>' +
        link(a?.computed, 'json.gz', 'r9 CSS') +
        ' ' +
        link(b.computed, 'json.gz', '候选 CSS') +
        ' ' +
        link(a?.controlComputed, 'json.gz', 'r9 控件态') +
        ' ' +
        link(b.controlComputed, 'json.gz', '候选控件态') +
        '</td><td>' +
        (a
          ? esc(diff?.changedPixels || 0) +
            ' 像素；' +
            esc(diff?.styleDiff.join(',') || 'CSS 相同')
          : esc((b.paletteProof || []).length) + ' 个额外语义断言') +
        '</td><td>' +
        esc(cf) +
        '</td></tr>',
    );
  }
  t.pairedScenes += paired;
  t.candidateScenes += d.candidateResult.samples.length;
}
for (const t of Object.values(byTheme))
  for (const k of ['viewports', 'modes', 'accents']) t[k] = [...t[k]].sort();
const notes = all.flatMap((d) =>
  [
    ...d.result.errors,
    ...(d.r9.events || []),
    ...(d.candidateResult.events || []),
    ...(d.missing || []),
  ].map((e) => d.id + ': ' + e),
);
const data = {
  ref: all[0]?.baseline,
  engines: [...new Set(all.map((x) => x.browser))],
  scopes: [...new Set(all.map((x) => x.scope))],
  cases: all.length,
  passed: all.filter((x) => x.result.pass).length,
  failed: all.filter((x) => !x.result.pass).length,
  actualIPhone: false,
  controlProfiles,
  contrastRegressions,
  byTheme,
  notes,
};
fs.writeFileSync(
  path.join(dir, 'coverage.json'),
  JSON.stringify(data, null, 2),
);
fs.writeFileSync(
  path.join(dir, 'report.html'),
  '<!doctype html><html lang="zh-CN"><meta charset=utf-8><title>农场助手 · r9 视觉证据</title><style>body{font:15px system-ui,sans-serif;margin:2rem}h1{font-size:1.6rem}table{border-collapse:collapse}td,th{padding:.4rem;border:1px solid #ccc;text-align:left}pre{white-space:pre-wrap}tr:nth-child(even){background:#f5f6fa}.pair{display:flex;gap:.4rem;align-items:flex-start}.pair figure{flex:1;margin:0}.pair img{display:block;max-width:min(34vw,500px);height:auto}</style><h1>r9 前后对照</h1><p>点击具体状态打开无损截图或压缩的可见节点计算样式。相同图像仅去重，不跳过浏览器运行。阈值是 0。浏览器引擎和视口见下表，不是 iPhone 真机。</p><pre>' +
    esc(JSON.stringify(data, null, 2)) +
    '</pre><table><thead><tr><th>场景配置</th><th>界面状态</th><th>已点开目标</th><th>实见节点</th><th>前后图</th><th>计算样式</th><th>结论</th><th>低对比度节点：之前 → 之后；估算不确定数</th></tr></thead><tbody>' +
    rows.join('') +
    '</tbody></table></html>',
);
// Actual iframe paint state is reported separately; matching r9 is not the same thing as inheriting the host.
function tutorialAppearance(x) {
  return ['tutorial-live-frame', 'tutorial-embedded-settings'].flatMap(scene => {
    const current=x.candidateResult.samples.find(s=>s.name===scene)?.frame;
    if(!current)return [];
    const old=x.r9.samples.find(s=>s.name===scene)?.frame;
    const capture=v=>v?{theme:v.theme,mode:v.mode,visibleNodes:v.nodes}:null;
    return [{scene,baseline:capture(old),candidate:capture(current),matchesHost:current.theme===x.theme&&current.mode===x.mode}];
  });
}
const shard = all.map((x) => ({
  id: x.id,
  theme: x.theme,
  mode: x.mode,
  view: x.view,
  accent: x.accent,
  scope: x.scope,
  browser: x.browser,
  ref: x.baseline,
  sha: x.candidate,
  baselineControl: x.baselineControl,
  pass: x.result.pass,
  missing: x.missing || [],
  errors: x.result.errors,
  events: [...(x.r9.events || []), ...(x.candidateResult.events || [])],
  r9: x.r9.samples.length,
  current: x.candidateResult.samples.length,
  tutorialAppearance: tutorialAppearance(x),
  lobbyAppearance: x.candidateResult.samples.filter(s=>['arcade-independent-art','arcade-author-poster','arcade-public-card'].includes(s.name)).map(s=>({
    scene:s.name,visibleNodes:s.frame?.nodes||0, current:s.screenshot, rows:s.paletteProof||[],
  })),
  resolvedRoles: Object.keys(x.candidateResult.roleAudit?.values || {}).length,
  roleContrast: x.candidateResult.roleAudit?.profile || [],
  paintProbe:
    x.theme === 'theme-visual-probe'
      ? {
          scenes: x.candidateResult.samples.filter((s) => s.paletteDependency)
            .length,
          visible: x.candidateResult.samples.reduce(
            (n, s) => n + (s.paletteDependency?.visible || 0),
            0,
          ),
          painted: x.candidateResult.samples.reduce(
            (n, s) => n + (s.paletteDependency?.painted || 0),
            0,
          ),
          responding: x.candidateResult.samples.reduce(
            (n, s) => n + (s.paletteDependency?.paintResponding || 0),
            0,
          ),
          fixedDistinct: [
            ...new Set(
              x.candidateResult.samples.flatMap((s) =>
                (s.paletteDependency?.fixed || []).map(
                  (n) => n.node + ' [' + (n.protectedGroup || 'review') + ']',
                ),
              ),
            ),
          ].sort(),
        }
      : null,
  controls: x.candidateResult.samples.reduce(
    (n, s) => n + (s.stateProfiles || 0),
    0,
  ),
  verifications: x.candidateResult.samples.flatMap((s) => s.paletteProof || [])
    .length,
  contrastRegressions: x.result.contrastRegressions || [],
  differences: x.result.differences.map((d) => ({
    n: d.name,
    pixels: d.changedPixels,
    fields: d.styleDiff,
  })),
}));
fs.writeFileSync(path.join(dir, 'shard.json'), JSON.stringify(shard));
if (!all.length) {
  process.exitCode = 1;
  console.error('No browser cases were measured.');
}
console.log(
  data.passed +
    '/' +
    data.cases +
    ' observed cases passed; ' +
    data.failed +
    ' failed. ' +
    rows.length +
    ' visible scenario rows; hardware iPhone: not tested.',
);
