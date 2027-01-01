import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const root = path.resolve(process.argv[2] || 'theme-glyph-evidence');
const input = path.join(root, 'rendered-text');
const files = fs
  .readdirSync(input)
  .filter((f) => f.endsWith('.json') && f.includes('--candidate--'));
assert.ok(files.length, 'No actual candidate scenes');
const read = (f) => JSON.parse(fs.readFileSync(path.join(input, f), 'utf8'));
const report = {
  method:
    'Full-opacity, dual-colour-calibrated interior pixel samples at original screen positions. Nonuniform backgrounds are measured per pixel. This is supplemental, not a WCAG certificate or the release screenshot gate.',
  scenes: [],
  regressions: [],
};
for (const f of files) {
  const [id, , sceneJSON] = f.split('--'),
    scene = sceneJSON.replace(/\.json$/, '');
  const probe = id.startsWith('theme-visual-probe');
  const old = probe
    ? new Map()
    : new Map(
        read(f.replace('--candidate--', '--r9--')).map((r) => [r.key, r]),
      );
  const records = read(f);
  assert.ok(records.length, 'Empty text evidence: ' + f);
  const pair = {
    id,
    scene,
    visible: records.length,
    measured: 0,
    matchedBaseline: 0,
    identicalMeasuredRange: 0,
    identicalEvidence: 0,
    overImageOrGradient: 0,
    differentUnderlyingColors: 0,
    unmeasured: 0,
    belowThreshold: [],
    uncertain: [],
  };
  for (const r of records) {
    if (r.status !== 'measured') {
      pair.unmeasured++;
      pair.uncertain.push([r.key, r.status]);
      continue;
    }
    pair.measured++;
    if (r.gradient) pair.overImageOrGradient++;
    if (r.backgroundRGBCount > 1) pair.differentUnderlyingColors++;
    const a = old.get(r.key);
    if (a?.status === 'measured' && a.label === r.label) {
      pair.matchedBaseline++;
      if (a.min === r.min && a.max === r.max) pair.identicalMeasuredRange++;
      if (JSON.stringify(a) === JSON.stringify(r)) pair.identicalEvidence++;
    }
    if (r.belowAA)
      pair.belowThreshold.push({
        key: r.key,
        label: r.label,
        minimum: r.min,
        maximum: r.max,
        target: r.target,
        baseline: a?.min ?? null,
      });
    if (
      a?.status === 'measured' &&
      a.label === r.label &&
      r.belowAA &&
      (!a.belowAA || r.min < a.min)
    )
      report.regressions.push({
        id,
        scene,
        key: r.key,
        was: a.min,
        now: r.min,
        target: r.target,
      });
  }
  report.scenes.push(pair);
}
fs.writeFileSync(
  path.join(root, 'rendered-text-report.json'),
  JSON.stringify(report, null, 2),
);
console.log(
  files.length +
    ' visible screen samples; ' +
    report.regressions.length +
    ' newly observed below-threshold regressions. Unmeasured text is reported separately.',
);
if (report.regressions.length) process.exitCode = 1;
