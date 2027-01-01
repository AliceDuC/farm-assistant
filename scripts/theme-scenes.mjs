import {pickLiveAccent,accentNames} from './theme-accent-choice.mjs';
import {waitForGuidePlanner,observeGuideProtocol} from './theme-tutorial-ready.mjs';
// Use only controls in the product. No showModal(), toggling hidden, forced clicks or synthetic class changes.
export const finishedNativeScene = Symbol('captured full isolated real-input scene');
export async function tour(p, capture, options = {}) {
  let isolatedDone = false;
  const sel = (q) => p.locator(q).first(),
    show = async (q) => await sel(q).isVisible(),
    tap = async (q) => {
      await sel(q).click({ timeout: 4000 });
    };
  const tool = (t) => '#betaTools button:has-text("' + t + '")';
  const drawer = async () => {
    if (
      !(await p
        .locator('html')
        .evaluate((e) => e.classList.contains('betaOpen')))
    )
      await tap('#betaMenu');
  };
  const settings = async () => {
    await drawer();
    await tap(tool('设置'));
  };
  const sample = async (name, q, assert) => {
    await sel(q).waitFor({ state: 'visible', timeout: 4000 });
    if (name === 'planner-folded' || name === 'planner-expanded')
      await p.waitForFunction(
        () => !document.querySelector('#farmPlanInputs').style.height,
      );
    await sel(q).evaluate((e) =>
      e.scrollIntoView({
        block: 'center',
        inline: 'nearest',
        behavior: 'instant',
      }),
    );
    if (assert) {
      let success = false;
      for (let n = 0; n < 25; n++) {
        if (await sel(q).evaluate(assert)) {
          success = true;
          break;
        }
        await p.waitForTimeout(60);
      }
      if (!success) throw Error('Wrong state: ' + name + ' ' + q);
    }
    if (name === 'planner-folded' || name === 'planner-expanded')
      await p.waitForFunction(
        () => !document.querySelector('#farmPlanInputs').style.height,
      );
    await capture(name, q);
  };
  const failed = [],
    seen = new Set(),
    group = async (name, work, initial = false) => {
      if (isolatedDone) return;
      if (process.env.STAGES && !process.env.STAGES.split(',').includes(name))
        return;
      try {
        if (!initial) {
          const url = new URL(p.url());
          url.searchParams.set('visual-scenario', name);
          await p.goto(url.href, { waitUntil: 'load' });
          await p.evaluate(async () => {
            await document.fonts.ready;
            scrollTo({ top: 0, behavior: 'instant' });
          });
          if (options.afterReload) await options.afterReload();
          if (await show('#alarmNoticeDialog[open]'))
            await tap('#alarmNoticeClose');
          if (await show('#farmNYNotice[open]'))
            await tap('#farmNYNotice .nyNoticeClose');
        }
        await work();
      } catch (e) {
        if (options.isolatedNative && e === finishedNativeScene) { isolatedDone = true; return; }
        failed.push(name + ': ' + String(e));
        if (options.onGroupFailure) await options.onGroupFailure(name,e);
        if (process.env.TRACE_STEPS)
          console.log('BLOCKED', name, String(e).slice(0, 160));
      }
    };
  await group(
    'plan',
    async () => {
      if (await show('#alarmNoticeDialog[open]')) {
        await sample('alarm-announcement', '#alarmNoticeClose');
        await tap('#alarmNoticeClose');
      }
      if (await show('#farmNYNotice[open]')) {
        await sample(
          'newyear-auto-announcement',
          '#farmNYNotice .nyNoticeClose',
        );
        await tap('#farmNYNotice .nyNoticeClose');
      }
      await sample('home', '#betaMenu');
      await sample('planner-inputs', '#pc');
      await tap('#farmPlanInputs .farmFoldToggle');
      await sample('planner-folded', '#farmPlanInputs .farmFoldToggle', (e) =>
        e.closest('#farmPlanInputs').classList.contains('farmModuleFolded'),
      );
      await tap('#farmPlanInputs .farmFoldToggle');
      await sample('planner-expanded', '#pc');
      await sample('planner-results', '#farmPlanEdit');
      await tap('#farmPlanEdit');
      await sample(
        'planner-editing',
        '#farmPlanEdit',
        (e) =>
          e.textContent === '完成调整' &&
          e.closest('#po').classList.contains('farmPlanEditing'),
      );
      await tap('#farmPlanEdit');
    },
    true,
  );
  await group('alarms', async () => {
    await tap('#farmImportAlarms');
    await sample(
      'alarm-setup',
      '#alarmSetupContinue',
      (e) => e.closest('dialog').open,
    );
    await tap('#alarmSetupContinue');
    await sample(
      'alarm-select',
      '#alarmSelectCancel',
      (e) => e.closest('dialog').open,
    );
    const disabled = p.locator(
      '#alarmSelectList input[type=checkbox]:disabled',
    );
    if (await disabled.count())
      await sample(
        'alarm-node-disabled',
        '#alarmSelectList input:disabled',
        (e) => e.disabled,
      );
    await sample(
      'alarm-node-checked',
      '#alarmSelectList input:checked',
      (e) => e.checked,
    );
    if (options.view === 'desktop')
      await sample(
        'alarm-checkbox-hover',
        '#alarmSelectList input[type=checkbox]:enabled',
      );
    await tap('#alarmEditButton');
    await sample('alarm-edit', '#alarmSelectList .editNode');
    await tap('#alarmSelectList .editNode');
    await sample(
      'alarm-node-time',
      '#alarmSelectList .alarmNodePanel input[type=time]',
    );
    await tap('#alarmSelectCancel');
    const toggles = p.locator(
      '#alarmSelectList input[type="checkbox"]:enabled',
    );
    if (await toggles.count()) {
      await toggles.first().click();
      await sample(
        'alarm-selection-toggled',
        '#alarmSelectList input[type="checkbox"]:enabled',
      );
    }
    await tap('#alarmSelectCancel');
  });
  await group('history', async () => {
    await tap('#farmPlanSave');
    await p.waitForFunction(
      () =>
        !document.querySelector('#farmPlanInputs').style.height &&
        !document.documentElement.classList.contains('farmFoldMotion'),
    );
    await drawer();
    await sample('drawer', '#betaNew');
    await sample('history-saved', '#betaHistory .betaRecord button');
    const record = sel('#betaHistory .betaRecord button');
    await record.click();
    await sample('historical-plan-reopened', '#farmPlanEdit');
    await drawer();
    // r9's ellipsis is labelled “删除记录”; it opens a native confirm, not a rename sheet.
    const readHistory=()=>p.evaluate(()=>{
      const records=JSON.parse(localStorage.getItem('farmHistoryV1')||'[]');
      const rows=[...document.querySelectorAll('#betaHistory .betaRecord')];
      return {ids:records.map(x=>x.planId),rowLabels:rows.map(x=>x.querySelector('button')?.textContent.trim())};
    });
    const before=await readHistory(),start=p.__farmObservedDialogs.length;
    const trigger=p.locator('#betaHistory .betaRecord>button[aria-label="删除记录"]').first();
    if(!before.ids.length || !before.rowLabels.length || !await trigger.isVisible())throw Error('Missing real delete control or saved record');
    const [dialog]=await Promise.all([p.waitForEvent('dialog',{timeout:5000}),trigger.click()]);
    const receipt=p.__farmObservedDialogs[start];
    if(dialog.type()!=='confirm'||dialog.message()!=='删除这条规划？系统闹钟不会删除。'||!receipt)throw Error('Wrong native delete confirmation');
    for(let n=0;n<30&&!receipt.dismissed&&!receipt.error;n++)await p.waitForTimeout(30);
    const after=await readHistory();
    if(!receipt.dismissed||receipt.error||p.__farmObservedDialogs.length!==start+1||JSON.stringify(before)!==JSON.stringify(after))throw Error('Cancel did not preserve the actual history record');
    p.__farmHistoryCancellation={nativeType:dialog.type(),message:dialog.message(),nativeDismissed:true,recordPreserved:true,rowsBefore:before.rowLabels.length,rowsAfter:after.rowLabels.length};
    await sample('history-delete-cancelled', '#betaHistory .betaRecord button');
  });
  await group('record-details', async () => {
    const now = await p.evaluate(() => Date.now());
    await p.evaluate((now) => {
      const k = 'farmHistoryV1',
        a = JSON.parse(localStorage.getItem(k) || '[]');
      a.unshift({
        planId: 'qa-legacy-history',
        crop: 16,
        duration: '16 小时',
        harvest: now + 3600000,
        items: [
          { ms: now - 3600000, label: '种植' },
          { ms: now + 3600000, label: '收菜' },
        ],
      });
      localStorage.setItem(k, JSON.stringify(a));
    }, now);
    await drawer();
    await p
      .locator('#betaHistory .betaRecord button')
      .filter({ hasText: '16小时作物' })
      .first()
      .click();
    await sample(
      'legacy-record-details',
      '#planHistory details[open] .historyDelete',
      (e) => e.closest('details').dataset.key === 'qa-legacy-history',
    );
    await tap('#planHistory details[open] summary');
    await sample(
      'legacy-record-folded',
      '#planHistory details[data-key=qa-legacy-history] summary',
      (e) => !e.parentElement.open,
    );
  });
  await group('profile', async () => {
    await drawer();
    // An already presented drawer is a real UI state, not a mid-slide layer cached beneath the modal.
    await sample('profile-entry-ready', '#farmProfileEntry');
    await tap('#farmProfileEntry');
    await sample('profile', '#farmProfileInput');
    await tap('#farmProfileReset');
    await sample('profile-reset', '#farmProfileInput');
    const title = p.locator('#farmTitleChoices button').last();
    await title.click();
    await sample(
      'titles-selected',
      '#farmTitleChoices button[aria-pressed=true]',
    );
    await sample('certification-badge', '#farmProfileCard .farmAvatarV');
    await sample('special-title', '#farmProfileTitlePreview .farmTitleChip');
    await tap('#farmProfileCancel');
  });
  await group('calculator', async () => {
    await drawer();
    await tap(tool('成熟计算器'));
    await sample('calculator', '#closeCalc', (e) => e.closest('dialog').open);
    await sample('calculator-parameters', '#crop');
    await tap('#closeCalc');
  });
  await group('settings', async () => {
    await settings();
    await sample('settings', '#farmThemeUnified');
    await tap('#farmThemeUnified');
    await sample(
      'theme-menu-open',
      '#farmUnifiedMenu [role="option"],#farmUnifiedMenu button',
    );
    await p.keyboard.press('Escape');
    if (
      (await sel('#farmThemeUnified').getAttribute('aria-expanded')) === 'true'
    )
      await p.locator('#farmUnifiedMenu [aria-selected=true]').click();
    await sample(
      'menu-closed',
      '#farmThemeUnified',
      (e) => e.getAttribute('aria-expanded') === 'false',
    );
    if (options.theme === 'minimal') {
      await tap('#farmAccentUnified');
      await sample(
        'minimal-accent-menu',
        '#farmUnifiedMenu [role="option"],#farmUnifiedMenu button',
      );
      await p.keyboard.press('Escape');
      if (
        (await sel('#farmAccentUnified').getAttribute('aria-expanded')) ===
        'true'
      )
        await p.locator('#farmUnifiedMenu [aria-selected=true]').click();
    }
    await tap('#farmHistorySettings summary');
    await sample('history-preferences', '#farmHistoryLimitUnified');
    await tap('#farmHistorySettings summary');
    await sample(
      'developer',
      '#farmDevMode',
      (e) => e.getAttribute('aria-checked') === 'true',
    );
    await sample('developer-deployment', '#farmDeployLink');
    await tap('#farmNoticeManageRow button');
    await sample(
      'notice-manager',
      '#farmNoticeManageDialog .farmNoticeItem',
      (e) => e.closest('dialog').open,
    );
    await p
      .locator('#farmNoticeManageDialog .farmNoticeItem')
      .filter({ hasText: '优化导入闹钟逻辑' })
      .getByRole('button', { name: '查看内容' })
      .click();
    await sample(
      'alarm-announcement-details',
      '#alarmNoticeClose',
      (e) => e.closest('dialog').open,
    );
    await tap('#alarmNoticeClose');
    await tap('#farmNoticeManageRow button');
    await p
      .locator('#farmNoticeManageDialog .farmNoticeItem')
      .filter({ hasText: '2027 元旦活动公告' })
      .getByRole('button', { name: '查看内容' })
      .click();
    await sample(
      'newyear-announcement-details',
      '#farmNYNotice .nyNoticeClose',
      (e) => e.closest('dialog').open,
    );
    await tap('#farmNYNotice .nyNoticeClose');
    await tap('#settingsClose');
    if (options.theme === 'newyear' && (await show('#farmNYNoticeEntry'))) {
      await tap('#farmNYNoticeEntry');
      await sample(
        'newyear-read',
        '#farmNYNotice .nyNoticeClose',
        (e) => e.closest('dialog').open,
      );
      await tap('.nyNoticeClose');
    }
  });
  if (options.theme === 'classic' || options.theme === 'theme-visual-probe')
    await group('theme-switch', async () => {
      await settings();
      const choose = async (field, target, attr) => {
        const select = sel('#' + field);
        const eligible = await select.evaluate((e) =>
          [...e.options]
            .filter((o) => !o.hidden && !o.disabled)
            .map((o) => o.value),
        );
        const i = eligible.indexOf(target);
        if (i < 0) throw Error(field + ': missing menu option ' + target);
        await tap('#' + field + 'Unified');
        const choices = p.locator('#farmUnifiedMenu [role=option]');
        if ((await choices.count()) !== eligible.length)
          throw Error(field + ': menu model mismatch');
        await choices.nth(i).click();
        await p.waitForFunction(
          ([attr, target]) => document.documentElement.dataset[attr] === target,
          [attr, target],
          { timeout: 4000 },
        );
      };
      const opposite = options.mode === 'light' ? 'dark' : 'light';
      await choose('farmTheme', 'garden', 'farmTheme');
      if (
        await p
          .locator('html')
          .evaluate(
            (e) =>
              e.hasAttribute('data-farm-palette') ||
              e.style.getPropertyValue('--theme-primary'),
          )
      )
        throw Error('Custom palette leaked into a legacy theme');
      await choose('farmTheme', options.theme, 'farmTheme');
      await choose('farmDisplayMode', opposite, 'farmMode');
      await choose('farmDisplayMode', options.mode, 'farmMode');
      if (
        options.theme === 'theme-visual-probe' &&
        !(await p
          .locator('html')
          .evaluate(
            (e) =>
              e.getAttribute('data-farm-palette') === 'theme-visual-probe' &&
              e.style.getPropertyValue('--theme-primary'),
          ))
      )
        throw Error(
          'Registered palette did not survive a legacy/mode round trip',
        );
      await sample(
        'settings-switch-roundtrip',
        '#farmThemeUnified',
        (e) => e.getAttribute('aria-expanded') === 'false',
      );
      await tap('#settingsClose');
    });
  if(options.theme==='minimal')await group('accent-selection',async()=>{
    await settings();const ids=Object.keys(accentNames),start=options.accent;
    if(!ids.includes(start))throw Error('Missing initial accent from clean context');
    const alternate=ids[(ids.indexOf(start)+1)%ids.length];
    await pickLiveAccent(p,alternate,options.mode);
    await sample('minimal-accent-switched','#farmAccentUnified');
    await pickLiveAccent(p,start,options.mode);
    await sample('minimal-accent-restored','#farmAccentUnified');
  });
  await group('tutorial', async () => {
    await drawer();
    await observeGuideProtocol(p);
    await tap(tool('使用教程'));
    const frame=await waitForGuidePlanner(p);
    await frame.evaluate(()=>document.fonts.ready);
    await sample('tutorial-dialog', '#guideClose');
    await sample('tutorial-prev-disabled', '#guidePrev', (e) => e.disabled);
    await waitForGuidePlanner(p);
    await capture('tutorial-live-frame', 'iframe.guideNative', {
      frame: 'iframe.guideNative',
      inner: '#pc',
    });
    await tap('#guideNext');
    await sample('tutorial-next', '#guidePrev', (e) => !e.disabled);
    await p.locator('#guideDots button').last().click();
    await frame
      .locator('#betaTools button')
      .last()
      .waitFor({ state: 'attached' });
    await frame
      .locator('#betaTools button')
      .filter({ hasText: '设置' })
      .click();
    await frame.locator('#settingsClose').waitFor({ state: 'visible' });
    await capture('tutorial-embedded-settings', 'iframe.guideNative', {
      frame: 'iframe.guideNative',
      inner: '#settingsClose',
    });
    await tap('#guideClose');
  });
  await group('gestures', async () => {
    await drawer();
    await tap(tool('设置'));
    const close = sel('#settingsClose');
    await close.focus();
    await sample(
      'keyboard-focus',
      '#settingsClose',
      (e) => e === document.activeElement,
    );
    const box = await close.boundingBox();
    if (!box) throw Error('Missing close button');
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await p.mouse.down();
    await sample('pointer-pressed', '#settingsClose', (e) =>
      e.matches(':active'),
    );
    await p.mouse.up();
  });
  await group('motion', async () => {
    const toggle = sel('#farmPlanInputs .farmFoldToggle');
    await toggle.scrollIntoViewIfNeeded();
    const height = () =>
      p
        .locator('#farmPlanInputs')
        .evaluate((e) => e.getBoundingClientRect().height);
    const first = await height();
    await p.evaluate(() => {
      const raf = window.requestAnimationFrame.bind(window),
        caf = window.cancelAnimationFrame.bind(window);
      let q = new Map(),
        n = 0,
        now = performance.now();
      window.requestAnimationFrame = (f) => {
        const i = -++n;
        q.set(i, f);
        return i;
      };
      window.cancelAnimationFrame = (i) => {
        i < 0 ? q.delete(i) : caf(i);
      };
      window.__farmTestRaf = {
        advance: (steps) => {
          for (let i = 0; i < steps; i++) {
            now += 1000 / 60;
            const b = q;
            q = new Map();
            for (const f of b.values()) f(now);
          }
        },
        end: () => {
          window.requestAnimationFrame = raf;
          window.cancelAnimationFrame = caf;
          for (const f of q.values()) raf(f);
          delete window.__farmTestRaf;
        },
      };
    });
    try {
      await toggle.click();
      await p.evaluate(() => window.__farmTestRaf.advance(8));
      const a = await height();
      await capture('fold-motion-early', '#farmPlanInputs .farmFoldToggle');
      await p.evaluate(() => window.__farmTestRaf.advance(12));
      const b = await height();
      await capture('fold-motion-late', '#farmPlanInputs .farmFoldToggle');
      await p.evaluate(() => window.__farmTestRaf.advance(12));
      const end = await height();
      if (!(first > a && a > b && b > end))
        throw Error('Fold failed to interpolate: ' + [first, a, b, end]);
    } finally {
      await p.evaluate(() => window.__farmTestRaf.end());
    }
    await toggle.click();
    await p.waitForFunction(
      () => !document.querySelector('#farmPlanInputs').style.height,
    );
    await p.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    // Scroll input returns before native compositor momentum finishes. Never compare one side's
    // early offset with the other side's endpoint. Observe the browser; do not set its position.
    const atRest = () =>
      p.evaluate(() => new Promise((resolve, reject) => {
        const start = performance.now();
        let y = window.scrollY, lastChange = start, frames = 0;
        const check = () => {
          const now = performance.now();
          if (window.scrollY !== y) {
            y = window.scrollY;
            lastChange = now;
            frames = 0;
          } else frames++;
          if (frames >= 5 && now - lastChange >= 170) return resolve();
          if (now - start > 4000) return reject(Error('Native scrolling did not settle'));
          requestAnimationFrame(check);
        };
        requestAnimationFrame(check);
      }));
    await p.mouse.move(75, 150);
    if (options.browserEngine === 'webkit') await p.keyboard.press('PageDown');
    else await p.mouse.wheel(0, 170);
    await p.waitForFunction(() => scrollY > 0);
    await atRest();
    await capture('page-scrolled', 'body');
    if (options.browserEngine === 'webkit') await p.keyboard.press('Home');
    else await p.mouse.wheel(0, -340);
    await p.waitForFunction(() => scrollY === 0);
    await atRest();
    await capture('page-scroll-returned', '#betaMenu');
  });
  if (options.view !== 'desktop')
    await group('touch', async () => {
      let w = p.viewportSize().width;
      await p.locator('#betaMenu').tap();
      await sample('touch-drawer-open', '#betaNew', (e) =>
        e.ownerDocument.documentElement.classList.contains('betaOpen'),
      );
      const shade = await p.locator('#betaShade').boundingBox(),
        r = await p.locator('#betaDrawer').boundingBox();
      if (!shade || !r) throw Error('Actual touch scrim is unavailable');
      const x = Math.min(
          w - 5,
          Math.max(r.x + r.width + 10, shade.x + shade.width - 12),
        ),
        y = Math.max(shade.y + 5, Math.min(100, shade.y + shade.height - 5));
      const target = await p.evaluate(
        ([x, y]) => document.elementFromPoint(x, y)?.id,
        [x, y],
      );
      if (target !== 'betaShade')
        throw Error('Touch close is occluded: ' + target);
      await p.touchscreen.tap(x, y);
      await p.waitForFunction(
        () => !document.documentElement.classList.contains('betaOpen'),
      );
      await sample('touch-drawer-dismissed', '#betaMenu');
    });
  await group('public-controls', async () => {
    const toggle = sel('#farmPlanInputs .farmFoldToggle');
    if ((await toggle.getAttribute('aria-expanded')) === 'false')
      await toggle.click();
    const busy = sel('#busyOn');
    await busy.check();
    await sample(
      'busy-open',
      '#busyAdd',
      (e) => !e.closest('#busyPanel').hidden,
    );
    const old = await p.locator('#busyRows input[type=time]').count();
    await tap('#busyAdd');
    if ((await p.locator('#busyRows input[type=time]').count()) !== old + 2)
      throw Error('Busy-time row was not added');
    await sample('busy-added', '#busyRows .row:last-child input[type=time]');
    await busy.uncheck();
    if (await p.locator('#busyAdd').isVisible())
      throw Error('Busy list did not fold');
    await sel('#pm').selectOption('custom');
    const day = sel('div.row:has(+ #pt) select'),
      tm = sel('div.row:has(+ #pt) input[type=time]');
    await day.selectOption({ index: 0 });
    await tm.fill('12:01');
    await tm.press('Tab');
    await sample('plan-warning', '#po p:has-text("无法按目标收菜")', (e) =>
      e.textContent.includes('推迟'),
    );
    await sel('#pm').selectOption('regular');
    const shortcut = sel('#alarmSetupCard>summary');
    if (!(await p.locator('#alarmSetupCard').evaluate((e) => e.open)))
      await shortcut.click();
    await sample(
      'shortcut-expanded',
      '#alarmSetupCard>summary',
      (e) => e.parentElement.open,
    );
    await shortcut.click();
    await sample(
      'shortcut-collapsed',
      '#alarmSetupCard>summary',
      (e) => !e.parentElement.open,
    );
    await shortcut.click();
  });
  await group('calc-controls', async () => {
    await drawer();
    await tap(tool('成熟计算器'));
    const maturity = sel('#matureSlider');
    await maturity.focus();
    await maturity.press('Home');
    await maturity.press('ArrowRight');
    await sample(
      'calculator-maturity-slider',
      '#matureSlider',
      (e) => Number(e.value) === 1,
    );
    await tap('#dry');
    await sample(
      'calculator-water-empty',
      '#waterSlider',
      (e) => Number(e.value) === 0,
    );
    await tap('#full');
    await sample(
      'calculator-water-full',
      '#waterSlider',
      (e) => Number(e.value) > 0,
    );
    await sel('#mode').selectOption('date');
    await sample(
      'calculator-date-mode',
      'div.row:has(+ #date) input[type=time]',
    );
    await sel('#mode').selectOption('duration');
    await tap('#closeCalc');
  });
  if (['christmas', 'spring'].includes(options.theme))
    await group('season-art', async () => {
      const layer = options.theme === 'spring' ? '#farmSpringFx' : '#festSnow';
      await p.locator(layer).waitFor({ state: 'visible' });
      await capture('seasonal-motion-a', '#betaMenu', {
        phase: 700,
        decorativeLayer: layer,
      });
      await capture('seasonal-motion-b', '#betaMenu', {
        phase: 1800,
        decorativeLayer: layer,
      });
    });
  await group('lobby', async () => {
    await drawer();
    await sample('arcade-entry-ready', '#farmGamesEntry');
    await tap('#farmGamesEntry');
    await sample('arcade-shell', '#farmGameLayer iframe');
    const fr = p.frameLocator('#farmGameLayer iframe');
    await fr.locator('#hub').waitFor({ state: 'visible' });
    await capture('arcade-independent-art', '#farmGameLayer iframe', {
      frame: '#farmGameLayer iframe',
      inner: '#hub',
    });
    // Scroll in the actual iframe. An element buried below the fold is not visual evidence.
    for (const [name, q] of [
      ['arcade-author-poster', '#teaEntry'],
      ['arcade-public-card', '#cards > .tile:first-child .record'],
    ]) {
      const target = fr.locator(q).first();
      await target.scrollIntoViewIfNeeded();
      if (name === 'arcade-author-poster') await target.locator('img').evaluate(async i => { await i.decode(); if(!i.naturalWidth || !i.getBoundingClientRect().width)throw Error('Featured poster was not painted'); });
      const hit = await target.evaluate(el => {
        const r=el.getBoundingClientRect(), l=Math.max(0,r.left), t=Math.max(0,r.top), right=Math.min(innerWidth,r.right), bottom=Math.min(innerHeight,r.bottom);
        return right>l && bottom>t && el.contains(document.elementFromPoint((l+right)/2,(t+bottom)/2));
      });
      if(!hit) throw Error('Lobby scene not hit-testable: '+q);
      await capture(name, '#farmGameLayer iframe', {frame:'#farmGameLayer iframe', inner:q});
    }
  });
  await group('install', async () => {
    await p.goto(new URL('install.html', p.url()).href, { waitUntil: 'load' });
    await p.evaluate(() => document.fonts.ready);
    const registered = await p
      .locator('html')
      .getAttribute('data-farm-palette');
    if (
      (options.theme === 'theme-visual-probe' ? options.theme : null) !==
      registered
    )
      throw Error('Installation route applied the wrong type of palette');
    await sample('install-overview', '.installChoices .cta');
    await sample('install-features', '.preview .feature');
    await tap('.installChoices .cta');
    await sample(
      'install-safari-guide',
      '#bookmarkGuide h2',
      () => location.hash === '#bookmarkGuide',
    );
    await tap('.installChoices .secondaryInstall');
    // Inspect, but never click, download or install a configuration profile.
    await sample(
      'install-profile-guide',
      '#download',
      () => location.hash === '#profileGuide',
    );
    await tap('header a[href="./"]');
    await sel('#betaMenu').waitFor({ state: 'visible' });
    if (await show('#alarmNoticeDialog[open]')) await tap('#alarmNoticeClose');
    if (await show('#farmNYNotice[open]'))
      await tap('#farmNYNotice .nyNoticeClose');
    await sample(
      'install-return-to-app',
      '#betaMenu',
      () => !location.pathname.endsWith('install.html'),
    );
  });
  if (failed.length) throw Error(failed.join(' | '));
  if (options.isolatedNative && !isolatedDone) throw Error('The explicitly requested native input scene was never captured');
}
