// Public wall-clock fixtures; no developer preferences or media and no system alarm imports.
// Pause real product timers at a fixed tick, then advance actual JavaScript/rAF clock.
export const events = [
  {
    key: 'ny-announcement',
    instant: '2026-12-31T05:30:00+08:00',
    mode: 'dark',
    kind: 'notice',
  },
  {
    key: 'ny-countdown',
    instant: '2026-12-31T23:59:51+08:00',
    mode: 'dark',
    kind: 'countdown',
  },
  {
    key: 'ny-balloons',
    instant: '2027-01-01T09:00:00+08:00',
    mode: 'light',
    kind: 'particles',
  },
  {
    key: 'ny-fireworks',
    instant: '2027-01-01T19:00:00+08:00',
    mode: 'dark',
    kind: 'particles',
  },
  {
    key: 'ny-after-decorations',
    instant: '2027-01-02T08:00:00+08:00',
    mode: 'light',
    kind: 'after',
  },
];
export async function runCalendarFor(p, ms) {
  for (let left = ms; left > 0; ) {
    const d = Math.min(16, left);
    await p.clock.runFor(d);
    await p.evaluate(() => window.__farmCalendarFrames.step());
    left -= d;
  }
}
export async function eventTour(p, capture, cfg) {
  const kind = cfg.event.kind;
  await runCalendarFor(p, 1050);
  if ((await p.locator('html').getAttribute('data-farm-dev')) === 'on')
    throw Error('Not a public fixture');
  if (await p.locator('#farmNYWelcome[open]').isVisible()) {
    await capture('public-welcome', '#farmNYWelcome [data-enter]');
    await p.keyboard.press('Escape');
    await runCalendarFor(p, 32);
  }
  const notices = p.locator('#farmNYNotice');
  if (kind === 'notice') {
    await p.locator('#farmNYNotice[open]').waitFor({ state: 'visible' });
    await capture(
      'public-newyear-announcement',
      '#farmNYNotice .nyNoticeClose',
    );
    await p.locator('#farmNYNotice .nyNoticeClose').click();
  }
  if (kind === 'countdown') {
    await p.locator('#farmNewYearCountdown').waitFor({ state: 'visible' });
    const ring = p.locator('#farmNewYearCountdown');
    const start = await ring.textContent();
    await capture('public-countdown', '#farmNewYearCountdown');
    await runCalendarFor(p, 1008);
    if (start === (await ring.textContent()))
      throw Error('The visible public countdown did not tick');
    await capture('public-countdown-next', '#farmNewYearCountdown');
  }
  if (kind === 'particles') {
    const particle = p.locator('#farmNewYearParticles');
    await particle.waitFor({ state: 'visible' });
    const read = () =>
      particle.evaluate((c) => {
        const a = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        let opaque = 0,
          h = 2166136261;
        for (let i = 0; i < a.length; i += 4) {
          if (a[i + 3]) opaque++;
          h = Math.imul(h ^ a[i], 16777619);
          h = Math.imul(h ^ a[i + 1], 16777619);
          h = Math.imul(h ^ a[i + 2], 16777619);
          h = Math.imul(h ^ a[i + 3], 16777619);
        }
        return {
          width: c.width,
          height: c.height,
          ink: opaque,
          signature: h >>> 0,
          epoch: Date.now(),
          perf: performance.now(),
          effectiveClock: window.farmNYClock?.() || Date.now(),
          frame: window.__farmCalendarFrames?.ticks,
        };
      });
    let a = await read();
    if (!a.ink) {
      await runCalendarFor(p, 640);
      a = await read();
    }
    await capture('public-particles-a', 'body', { raster: a });
    await runCalendarFor(p, 480);
    const b = await read();
    if (!a.ink || !b.ink || a.signature === b.signature)
      throw Error('Animation canvas did not draw distinct real frames');
    await capture('public-particles-b', 'body', { raster: b });
  }
  if (kind === 'after') {
    if (await p.locator('#farmNewYearParticles').isVisible())
      throw Error('Decorations linger after their window');
    await capture('public-decorations-ended', '#betaMenu');
  }
  await capture('public-home', '#betaMenu');
  return;
}
