import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(process.argv[2] || 'proof-manifests'),
  out = path.resolve(process.argv[3] || 'gate-report'),
  ref = '4384ce698b39a03be9e540579737a9d124ddaf5e';
fs.mkdirSync(out, { recursive: true });
const read = (d) =>
    !fs.existsSync(d)
      ? []
      : fs.readdirSync(d, { withFileTypes: true }).flatMap((v) =>
          v.isDirectory()
            ? read(path.join(d, v.name))
            : v.name === 'shard.json'
              ? [
                  {
                    file: path.join(d, v.name),
                    cases: JSON.parse(
                      fs.readFileSync(path.join(d, v.name), 'utf8'),
                    ),
                  },
                ]
              : [],
        ),
  rows = read(root).flatMap((f) =>
    f.cases.map((x) => ({ ...x, shard: path.basename(path.dirname(f.file)) })),
  );
const modes = ['light', 'dark'],
  views = ['portrait', 'landscape', 'desktop'],
  themes = ['classic', 'christmas', 'newyear', 'garden', 'minimal', 'spring'],
  accents = [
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
  ],
  events = [
    'ny-announcement',
    'ny-countdown',
    'ny-balloons',
    'ny-fireworks',
    'ny-after-decorations',
  ];
const expected = new Map(),
  add = (engine, id, type) => expected.set(engine + ':' + id, type);
for (const theme of themes)
  for (const m of modes)
    for (const v of views)
      for (const a of theme === 'minimal' ? accents : ['default'])
        for (const engine of ['chromium', 'firefox'])
          add(engine, [theme, m, v, a].join('-'), 'r9');
for (const m of modes)
  for (const v of views)
    add('chromium', 'theme-visual-probe-' + m + '-' + v, 'probe');
for (const k of events)
  for (const v of views) add('chromium', k + '-' + v, 'calendar');
for (const k of events) add('firefox', k + '-portrait', 'calendar');
const expectedRoleCount = JSON.parse(
  fs.readFileSync('scripts/theme-contract.json', 'utf8'),
).roles.length;
const seen = new Set(),
  failures = [];
for (const r of rows) {
  const key = r.browser.split(' ')[0] + ':' + r.id,
    t = expected.get(key);
  if (!t || seen.has(key)) failures.push(key + ': extra or duplicate');
  seen.add(key);
  if (
    r.ref !== ref ||
    (process.env.GITHUB_SHA && (r.sha !== process.env.GITHUB_SHA || !/^https:\/\/github\.com\/[^/]+\/[^/]+\/actions\/runs\/\d+\/artifacts\/\d+$/.test(r.artifactUrl||''))) ||
    r.baselineControl ||
    r.scope.startsWith('DEBUG')
  )
    failures.push(key + ': invalid provenance/scope');
  if (
    r.resolvedRoles !== expectedRoleCount ||
    r.roleContrast?.length !== 5 ||
    (t === 'probe' &&
      (!r.paintProbe ||
        r.paintProbe.scenes !== r.current ||
        !r.paintProbe.responding ||
        r.paintProbe.fixedDistinct.some((x) => x.endsWith('[review]')) ||
        r.roleContrast.some((x) => x.ratio === null || x.ratio < 4.5)))
  )
    failures.push(
      key + ': semantic type, contrast or per-view paint evidence missing',
    );
  if (t === 'r9' || t === 'probe') {
    const lobby=r.lobbyAppearance||[], lobbyNames=['arcade-independent-art','arcade-author-poster','arcade-public-card'];
    if(lobby.length!==lobbyNames.length || lobbyNames.some(scene=>!lobby.find(x=>x.scene===scene&&x.visibleNodes>0&&/^[a-f0-9]{64}$/.test(x.current||''))))
      failures.push(key+': visibly scrolled arcade header, separate artwork and public card evidence missing');
    if(t==='probe'){
      const strokes=lobby.flatMap(x=>x.rows);
      if(strokes.length!==7 || ['bg','surface','text','muted','border','control','accent'].some(role=>
        !strokes.find(s=>s.role===role&&s.hit&&s.actual&&s.wanted===s.actual)))
        failures.push(key+': seven registered palette roles not verified on the actual visible lobby UI');
    }
    const frames=r.tutorialAppearance||[];
    const names=new Set(frames.map(f=>f.scene));
    if(frames.length!==2||!['tutorial-live-frame','tutorial-embedded-settings'].every(n=>names.has(n))||
      frames.some(f=>!f.candidate?.visibleNodes||(t==='probe' ? !f.matchesHost||f.baseline!==null :
        !f.baseline?.visibleNodes||f.baseline.theme!==f.candidate.theme||f.baseline.mode!==f.candidate.mode)))
      failures.push(key+': tutorial iframe paint inheritance/equivalence not verified');
  }
  if (
    !r.pass ||
    r.missing.length ||
    r.errors.length ||
    r.events.length ||
    r.differences.length ||
    r.contrastRegressions.length ||
    !r.current ||
    (t !== 'probe' && r.r9 !== r.current) ||
    (t === 'probe' && (!r.verifications || r.r9 !== 0))
  )
    failures.push(
      key +
        ': blocked (' +
        r.current +
        ' candidate states, ' +
        r.differences.length +
        ' visual differences, ' +
        r.missing.length +
        ' missing)',
    );
}
for (const k of expected.keys())
  if (!seen.has(k)) failures.push(k + ': no evidence');
for (const k of ['STATIC_RESULT', 'BROWSER_JOB_RESULT', 'PWA_RESULT'])
  if (process.env[k] && process.env[k] !== 'success')
    failures.push(k + ': ' + process.env[k]);
const names = {
  classic: '默认农场',
  christmas: '欢庆圣诞',
  newyear: '欢庆元旦',
  garden: '田园主题',
  minimal: '极简体验',
  spring: '瑞羊迎春',
  'theme-visual-probe': '测试探针',
};
const byTheme = {};
for (const r of rows) {
  const k =
    r.browser.split(' ')[0] +
    ' / ' +
    (names[r.theme] || r.theme) +
    (r.scope === 'public-calendar' ? '（公开日期）' : '');
  const x = (byTheme[k] ??= {
    verified: 0,
    total: 0,
    pairs: 0,
    single: 0,
    controls: 0,
    diffs: 0,
  });
  x.total++;
  x.verified += Number(r.pass);
  x.pairs += r.r9;
  x.single += r.current - r.r9;
  x.controls += r.controls;
  x.diffs += r.differences.length;
}
const report = {
  releaseAllowed: failures.length === 0,
  immutableR9: ref,
  commit: process.env.GITHUB_SHA || null,
  expected: expected.size,
  observed: rows.length,
  basePhysicalCombinations: 36,
  minimalDistinctPalettes: 10,
  actualIPhone: false,
  zeroChangedPixelsRequired: true,
  byTheme,
  failures,
  cases: rows,
};
fs.writeFileSync(
  path.join(out, 'matrix.json'),
  JSON.stringify(report, null, 2),
);
const md = [
    '# 农场助手 · 真实视觉验收',
    '',
    report.releaseAllowed
      ? '浏览器门槛已通过；发布仍由独立复核执行。'
      : '**禁止合并或发布：存在未验收项或精确差异。**',
    '',
    '固定 r9：`' + ref + '`；候选：`' + (report.commit || '本地工作树') + '`。',
    '测试配置 ' +
      rows.length +
      '/' +
      expected.size +
      '；六个主题 36 个基础组合、极简全部十色、测试主题与真实节日日期另计。浏览器视口不是 iPhone 真机。',
    '',
    '| 引擎 / 主题 | 配置通过 | r9 场景 | 单边探针场景 | 测到控件状态组 | 差异场景 |',
    '|--|--:|--:|--:|--:|--:|',
    ...Object.entries(byTheme)
      .sort()
      .map(
        ([k, x]) =>
          '|' +
          k +
          '|' +
          x.verified +
          '/' +
          x.total +
          '|' +
          x.pairs +
          '|' +
          x.single +
          '|' +
          x.controls +
          '|' +
          x.diffs +
          '|',
      ),
    '',
    '### 教程继承要分两件事',
    '',
    '普通主题在北京时间 2026-12-25 12:00 的 r9 教程是独立的沙盒实例。宿主为田园深色时，内页与嵌套设置实际为圣诞浅色；候选如实保留这一旧行为，而非暗改基准。matrix.json 中的 tutorialAppearance 逐状态记录宿主与两端实测主题、明暗和可见节点数。',
    '新增的变量主题单独验收：打开实战页和内部设置后必须真正继承宿主。跨日期、系统外观改变时的嵌套设置保持测试另见同一提交的 service-worker-evidence。',
    '',
    '打开对应证据包的 report.html，可离线并排查看原图、候选图、差图和状态数据。',
    '',
    ...[...new Map(rows.filter(r=>r.artifactUrl).map(r=>[r.shard,r.artifactUrl])).entries()].sort().map(([s,u])=>'- ['+s.replace(/^theme-shard-/, '')+']('+u+')'),
  ],
  tail = failures.length
    ? ['', '## 未通过', '', ...failures.map((x) => '- ' + x)]
    : [];
fs.writeFileSync(path.join(out, 'report.md'), [...md, ...tail, ''].join('\n'));
console.log(md.slice(0, 8).join('\n'));
if (failures.length) process.exitCode = 1;
