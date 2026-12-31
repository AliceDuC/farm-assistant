// Real local web origin + real service worker/cache, no external media, no configuration profile installation.
import http from 'node:http';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { palette, id } from './theme-test-palette.mjs';
const files = new Map(
  Object.entries({
    'index.html': 'text/html; charset=utf-8',
    'install.html': 'text/html; charset=utf-8',
    'manifest.json': 'application/json',
    'sw.js': 'application/javascript',
    'assets/theme/palettes.js': 'application/javascript',
    'games/navigation.js': 'application/javascript',
    'announcements.json': 'application/json',
    'icon.png': 'image/png',
    'icon512.png': 'image/png',
  }),
);
const media = [],
  events = [];
let selected = 'production', online = true;
const blocked = [];
const server = http.createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  if (!online) { blocked.push(pathname); res.destroy(); return; }
  if (req.method !== 'GET' || !pathname.startsWith('/farm-assistant/')) {
    res.writeHead(404).end();
    return;
  }
  const path = pathname.slice('/farm-assistant/'.length) || 'index.html';
  if (!files.has(path)) {
    if (/\/audio\/|\.(?:m4a|wav|mp[34]|ogg)$/i.test(path)) media.push(path);
    res.writeHead(404).end();
    return;
  }
  try {
    let bytes = await fs.readFile(path);
    if (path === 'assets/theme/palettes.js' && selected === 'author-fixture') {
      const marker = '/* farm-palette-catalog */{}';
      assert.ok(bytes.toString().includes(marker));
      bytes = Buffer.from(
        bytes
          .toString()
          .replace(marker, () => JSON.stringify({ [id]: palette })),
      );
    }
    res
      .writeHead(200, {
        'Content-Type': files.get(path),
        'Cache-Control': 'no-cache',
      })
      .end(bytes);
  } catch {
    res.writeHead(500).end();
  }
});
await new Promise((ok, no) => {
  server.once('error', no);
  server.listen(0, '127.0.0.1', ok);
});
const url = 'http://127.0.0.1:' + server.address().port + '/farm-assistant/';
const out = [];
let browser;
try {
  browser = await chromium.launch({
    headless: true,
    ...(process.env.USE_FULL_CHROMIUM === '1' ? { channel: 'chromium' } : {}),
    args: ['--mute-audio', '--force-color-profile=srgb'],
  });
  for (selected of ['production', 'author-fixture']) {
    online = true;
    const context = await browser.newContext({
      serviceWorkers: 'allow',
      locale: 'zh-CN',
      colorScheme: 'light',
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    await context.route(/^https:\/\//, (r) => r.abort());
    await context.addInitScript(() => {
      try {
        localStorage.setItem('farmGuideSeen', '1');
        localStorage.setItem('farmNoticeExistingUserV1', '0');
        localStorage.setItem('farmDisplayMode', 'light');
        localStorage.setItem('farmDevMode', 'on');
        localStorage.setItem('farmDevCertified', '1');
      } catch {}
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    if (process.env.TRACE_STEPS) {
      page.on('framenavigated', (f) => {
        if (f === page.mainFrame())
          console.log(
            selected,
            'navigated',
            new URL(f.url()).pathname + new URL(f.url()).hash,
          );
      });
      page.on('requestfailed', (r) =>
        console.log(
          'failed',
          new URL(r.url()).pathname,
          r.failure()?.errorText,
        ),
      );
    }
    await page.clock.setFixedTime(new Date('2026-12-25T04:00:00Z'));
    page.on('pageerror', (e) => events.push(String(e)));
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(
      () => navigator.serviceWorker.controller !== null,
      null,
      { timeout: 25000 },
    );
    const cache = await page.evaluate(async () => {
      const name = (await caches.keys()).find((n) => n.startsWith('farm-'));
      if (!name) throw Error('No farm cache');
      const c = await caches.open(name),
        core = (await c.keys()).map((r) => new URL(r.url).pathname).sort();
      return {
        name,
        core,
        active: new URL(navigator.serviceWorker.controller.scriptURL).pathname,
      };
    });
    assert.ok(
      cache.core.includes('/farm-assistant/assets/theme/palettes.js') &&
        cache.core.includes('/farm-assistant/install.html'),
    );
    assert.equal(
      await page.evaluate(() => FarmThemePalettes.has('theme-visual-probe')),
      selected === 'author-fixture',
    );
    if (selected === 'author-fixture') {
      for (const q of [
        '#alarmNoticeDialog[open] #alarmNoticeClose',
        '#farmNYNotice[open] .nyNoticeClose',
      ])
        if (await page.locator(q).isVisible()) await page.locator(q).click();
      await page.locator('#betaMenu').click();
      await page
        .locator('#betaTools button')
        .filter({ hasText: '设置' })
        .click();
      await page.locator('#farmThemeUnified').click();
      await page
        .locator('#farmUnifiedMenu [role=option]')
        .filter({ hasText: palette.label })
        .click();
      const display=page.locator('#farmDisplayMode');const mi=await display.evaluate(e=>Array.from(e.options).filter(o=>!o.disabled&&!o.hidden).findIndex(o=>o.value==='system'));assert.ok(mi>=0);
      await page.locator('#farmDisplayModeUnified').click();await page.locator('#farmUnifiedMenu [role=option]').nth(mi).click();
      await page.locator('#settingsClose').click();
      assert.equal(
        await page.locator('html').getAttribute('data-farm-palette'),
        id,
      );
      // A native srcdoc tutorial has an opaque origin and its own calendar/isolated storage.
      // Even if the frame believes the mandatory public New Year window is active at midnight,
      // the host's selected author palette (including requested light mode) must remain authoritative.
      await page.locator('#betaMenu').click();
      await page.locator('#betaTools button').filter({hasText:'使用教程'}).click();
      const frameNode=page.locator('iframe.guideNative');
      const frame=await (await frameNode.elementHandle()).contentFrame();
      await frame.locator('html[data-farm-tutorial=on]').waitFor({state:'attached'});
      await frame.waitForFunction(()=>!!document.getElementById('farmDisplayMode'));
      const hostClock=await page.evaluate(()=>Date.now());
      await frame.evaluate(()=>{Date.now=()=>Date.UTC(2026,11,31,16,12)});
      await page.locator('#guideNext').click();
      await frame.waitForFunction(id=>document.documentElement.dataset.farmTheme===id&&document.documentElement.dataset.farmMode==='light'&&window.farmTutorialPalette?.id===id,id);
      const isolated=await frame.evaluate(()=>({origin:self.origin,theme:document.documentElement.dataset.farmTheme,mode:document.documentElement.dataset.farmMode,catalog:document.getElementById('farmPaletteRegistry').getAttribute('src'),ink:getComputedStyle(document.documentElement).getPropertyValue('--theme-text').trim(),childClock:Date.now()}));
      assert.equal(isolated.origin,'null');
      assert.equal(isolated.catalog,null,'The native opaque document must not depend on a second catalog fetch');
      assert.equal(isolated.ink,palette.light.text);
      assert.equal(isolated.childClock,Date.UTC(2026,11,31,16,12));
      assert.equal(await page.evaluate(()=>Date.now()),hostClock);
      assert.ok(!(await frameNode.getAttribute('sandbox')).includes('allow-same-origin'));
      out.push({case:'native-tutorial-isolation',hostClock,isolated});
      await page.locator('#guideDots button').last().click();
      await frame.locator('#betaTools button').filter({hasText:'设置'}).click();
      assert.ok(await frame.locator('#settingsClose').isVisible());
      const currentStep=()=>page.locator('#guideDots button[aria-current="page"]').getAttribute('aria-label');
      const before=await currentStep();assert.equal(before,'其他功能');await page.emulateMedia({colorScheme:'dark'});
      await page.waitForFunction(()=>document.documentElement.dataset.farmMode==='dark');
      await frame.waitForFunction(()=>document.documentElement.dataset.farmMode==='dark',null,{timeout:5000});
      const osChange=await frame.evaluate(()=>({theme:document.documentElement.dataset.farmTheme,mode:document.documentElement.dataset.farmMode,ink:getComputedStyle(document.documentElement).getPropertyValue('--theme-text').trim()}));
      out.push({case:'live-system-mode-in-open-tutorial',beforeStep:before,osChange});
      assert.equal(osChange.mode,'dark');assert.equal(osChange.ink,palette.dark.text);assert.equal(await currentStep(),before);assert.ok(await frame.locator('#settingsClose').isVisible(),'Appearance change closed an in-progress embedded dialog');

      await page.locator('#guideClose').click();
    }
    online = false;
    await context.setOffline(true);
    assert.equal(await page.evaluate(() => navigator.onLine), false);
    const installed = await page.goto(url + 'install.html');
    assert.ok(
      installed.fromServiceWorker(),
      'Guide must come from the real service worker',
    );
    const expected = selected === 'production' ? null : id;
    assert.equal(
      await page.locator('html').getAttribute('data-farm-palette'),
      expected,
    );
    await page.locator('.installChoices .cta').click();
    await page.waitForURL('**/install.html#bookmarkGuide');
    await page.locator('.installChoices .secondaryInstall').click();
    assert.equal(new URL(page.url()).hash, '#profileGuide');
    assert.ok(await page.locator('#download').isVisible()); // Do NOT click.
    // Navigate to the actual href (its interactive click is covered independently in the visible-views matrix).
    const appURL = await page.locator('header a[href="./"]').evaluate(a=>a.href);
    assert.equal(appURL, url);
    const response = await page.goto(appURL,{ waitUntil:'domcontentloaded', timeout:20000 });
    assert.ok(
      response.fromServiceWorker(),
      'App must come from real service worker',
    );
    await page.locator('#betaMenu').waitFor({ state: 'visible' });
    assert.equal(
      await page.locator('html').getAttribute('data-farm-palette'),
      expected,
    );
    out.push({
      catalog: selected,
      cache,
      offlineGuide: true,
      offlineApplication: true,
      appliedTheme: expected,
      hardwareIPhone: false,
    });
    await context.close();
  }
  assert.deepEqual(events, []);
  assert.deepEqual(media, []);
  await fs.mkdir(process.env.EVIDENCE || 'pwa-evidence', { recursive: true });
  await fs.writeFile(
    (process.env.EVIDENCE || 'pwa-evidence') + '/pwa-smoke.json',
    JSON.stringify(
      {
        pass: true,
        browser: browser.version(),
        noMediaRequested: true,
        offlineNetworkDenied:true,
        blockedOriginFallbackAttempts:blocked.length,
        configurationProfileInstalled: false,
        results: out,
      },
      null,
      2,
    ),
  );
  console.log(
    'PASS real service worker + offline source for both application and installation guide, production and variables-only author catalog:',
    out.length,
  );
} finally {
  if (browser) await browser.close();
  await new Promise((ok) => server.close(ok));
}
