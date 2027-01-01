// Only the test harness imports this file. Never shipped as a normal theme option.
export const id = 'theme-visual-probe';
export const palette = {
  label: '验收·配色探针',
  light: {
    divider: '#587d73',
    link: 'var(--theme-accent)',
    radius: '10px',
    'radius-scale': '1',
    shadow: '2px 4px 10px #573650',
    'disabled-opacity': '.62',
    bg: '#d9eee9',
    surface: '#e6def6',
    control: '#c5dbea',
    text: '#172345',
    muted: '#49405d',
    border: '#675a71',
    primary: '#803957',
    'primary-image': 'linear-gradient(110deg, #803957, #684064)',
    'on-primary': '#fff4dd',
    accent: '#235c60',
    selected: '#9db9dc',
    'selected-text': '#39265e',
    raised: '#dce1f4',
    inset: '#ccdee1',
    'tutorial-mark': '#8c244f',
  },
  dark: {
    divider: '#aac3ad',
    link: 'var(--theme-accent)',
    radius: '20px',
    'radius-scale': '1.5',
    shadow: '1px 5px 12px #363048',
    'disabled-opacity': '.62',
    bg: '#122627',
    surface: '#283148',
    control: '#394359',
    text: '#eceaf8',
    muted: '#c8c3df',
    border: '#938bb2',
    primary: '#e0a1bd',
    'primary-image': 'linear-gradient(110deg, #e0a1bd, #c89cb8)',
    'on-primary': '#211021',
    accent: '#94d9d6',
    selected: '#354964',
    'selected-text': '#f4ddb8',
    raised: '#3b3346',
    inset: '#303944',
    'tutorial-mark': '#ffc398',
  },
};
export async function selectTestTheme(page, mode) {
  await page.evaluate(
    ({ id, palette }) => {
      {
        const tests = [
          ['missing', { ...palette.light, bg: undefined }],
          ['unknownref', { ...palette.light, text: 'var(--theme-bogus)' }],
          [
            'wrongink',
            { ...palette.light, text: 'var(--theme-primary-image)' },
          ],
          [
            'wrongimage',
            { ...palette.light, 'surface-image': 'var(--theme-text)' },
          ],
          ['wrongshape', { ...palette.light, radius: 'var(--theme-text)' }],
          [
            'dormantcycle',
            { ...palette.light, text: 'var(--theme-muted, var(--theme-text))' },
          ],
          [
            'dormantunknown',
            {
              ...palette.light,
              text: 'var(--theme-muted,var(--theme-undefined))',
            },
          ],
          [
            'cycle',
            {
              ...palette.light,
              text: 'var(--theme-muted)',
              muted: 'var(--theme-text)',
            },
          ],
        ];
        for (const [key, light] of tests) {
          let rejected = false;
          try {
            window.FarmThemePalettes.register('qa-broken-' + key, {
              ...palette,
              light,
            });
          } catch {
            rejected = true;
          }
          if (!rejected) throw Error('Bad palette was registered: ' + key);
        }
        if (!window.FarmThemePalettes.has(id))
          window.FarmThemePalettes.register(id, palette);
      }
    },
    { id, palette },
  );
  const root = page.locator('html');
  if ((await root.getAttribute('data-farm-theme')) === id) return;
  await page.locator('#betaMenu').click();
  await page.locator('#betaTools button').filter({ hasText: '设置' }).click();
  await page.locator('#farmThemeUnified').click();
  await page
    .locator('#farmUnifiedMenu [role=option]')
    .filter({ hasText: palette.label })
    .click();
  await page.locator('#settingsClose').click();
  await page.waitForFunction(
    ({ id, mode }) =>
      document.documentElement.dataset.farmTheme === id &&
      document.documentElement.dataset.farmMode === mode,
    { id, mode },
  );
}
export async function assertTestPalette(page, scene, mode, state) {
  const checks = {
    'install-overview': [
      ['body', 'backgroundColor', 'bg'],
      ['.installChoices .cta', 'backgroundColor', 'primary'],
      ['.installChoices .cta', 'color', 'on-primary'],
    ],
    'install-features': [['.preview .feature', 'backgroundColor', 'surface']],
    'install-safari-guide': [
      ['#bookmarkGuide .steps', 'backgroundColor', 'surface'],
    ],
    'install-profile-guide': [['#download', 'backgroundColor', 'primary']],
    'history-saved': [['#drawerContent hr', 'borderTopColor', 'divider']],
    home: [['body', 'backgroundColor', 'bg']],
    'planner-inputs': [
      ['#pc', 'backgroundColor', 'control'],
      ['#pc', 'color', 'text'],
    ],
    profile: [
      ['#farmProfileCard', 'backgroundColor', 'surface'],
      ['#farmProfileSave', 'backgroundColor', 'primary'],
      ['#farmProfileSave', 'backgroundImage', 'primary-image'],
    ],
    'notice-manager': [
      ['#farmNoticeManageDialog', 'backgroundColor', 'surface'],
    ],
    settings: [['#farmDevMode', 'backgroundColor', 'primary']],
    'tutorial-live-frame': [['#pc', 'backgroundColor', 'control']],
    'planner-editing': [
      ['#farmPlanEdit', 'backgroundColor', 'primary'],
      ['#farmPlanEdit', 'color', 'on-primary'],
    ],
    'alarm-select': [
      ['#alarmSelectCancel', 'backgroundColor', 'control'],
      ['#alarmSelectConfirm', 'backgroundColor', 'primary'],
    ],
    'calculator-parameters': [['#crop', 'backgroundColor', 'control']],
    'titles-selected': [
      ['#farmProfileSave', 'color', 'on-primary'],
      ['#farmTitleChoices button[aria-pressed=true]', 'color', 'selected-text'],
      [
        '#farmTitleChoices button[aria-pressed=true]',
        'backgroundColor',
        'selected',
      ],
    ],
    'developer-deployment': [['#farmDeployLink', 'color', 'link']],
  };
  if (scene === 'arcade-independent-art' || scene === 'arcade-public-card') {
    // Contract expectations come from the selected host registered palette, not from the hub.
    // Check applied paint on genuinely visible chrome, not just the presence of data-farm-theme.
    const elements = scene === 'arcade-independent-art'
      ? [['body','backgroundColor','bg'], ['#hub h1','color','text'], ['#hub .sound','backgroundColor','control'], ['#hub .sound','borderTopColor','border']]
      : [['#cards .tile','backgroundColor','surface'], ['#cards .tile .record','color','muted'], ['#cards .tile .record svg','color','accent']];
    const expected=await page.evaluate(roles=>{
      const p=document.createElement('span');document.body.append(p);const out={};
      for(const role of roles){p.style.color='var(--theme-'+role+')';out[role]=getComputedStyle(p).color;}p.remove();return out;
    }, elements.map(e=>e[2]));
    const f=await page.locator('#farmGameLayer > iframe').elementHandle().then(e=>e.contentFrame());
    const rows=[];
    for(const [q,prop,role] of elements) {
      const item=await f.locator(q).first().evaluate((el,prop)=>{
        const r=el.getBoundingClientRect(), l=Math.max(0,r.left), t=Math.max(0,r.top), right=Math.min(innerWidth,r.right), bottom=Math.min(innerHeight,r.bottom);
        const hit=right>l && bottom>t && [0.1,0.5,0.9].some(x=>[0.1,0.5,0.9].some(y=>el.contains(document.elementFromPoint(l+(right-l)*x,t+(bottom-t)*y))));
        return {hit,actual:getComputedStyle(el)[prop]};
      },prop);
      rows.push({q,prop,role,wanted:expected[role],...item});
      if(!item.hit || item.actual!==expected[role])throw Error('Lobby palette mismatch '+JSON.stringify(rows[rows.length-1]));
    }
    return rows;
  }
  let rows = [];
  let doc =
    scene === 'tutorial-live-frame' || scene === 'tutorial-embedded-settings'
      ? await page
          .locator('iframe.guideNative')
          .elementHandle()
          .then((x) => x.contentFrame())
      : page;
  if (
    (scene === 'tutorial-live-frame' ||
      scene === 'tutorial-embedded-settings') &&
    (await doc.locator('html').getAttribute('data-farm-theme')) !== id
  )
    throw Error('Native tutorial did not inherit registered palette: '+JSON.stringify(await doc.locator('html').evaluate(el=>({theme:el.dataset.farmTheme,mode:el.dataset.farmMode,palette:el.dataset.farmPalette,registered:window.FarmThemePalettes?.list(),tutorial:el.dataset.farmTutorial,hostSelection:window.farmTutorialPalette,selection:document.getElementById('farmTheme')?.value,locked:el.hasAttribute('data-farm-ny-lock'),childUTC:new Date(Date.now()).toISOString(),registrySource:document.getElementById('farmPaletteRegistry')?.getAttribute('src')}))));
  for (const [q, prop, key] of checks[scene] || []) {
    const expected = key === 'link' ? palette[mode].accent : palette[mode][key];
    const rendered = await doc.locator(q).all();
    if (!rendered.length) throw Error('Missing probe control ' + q);
    for (const control of rendered) {
      const observed = await control.evaluate(
        (el, { prop, expected }) => {
          const p = el.ownerDocument.createElement('span');
          const target =
            prop === 'backgroundImage' ? 'backgroundImage' : 'color';
          p.style[target] = expected;
          el.ownerDocument.body.append(p);
          const color = getComputedStyle(p)[target];
          p.remove();
          return { wanted: color, actual: getComputedStyle(el)[prop] };
        },
        { prop, expected },
      );
      rows.push({ q, prop, role: key, ...observed });
      if (observed.actual !== observed.wanted)
        throw Error(
          'Palette role mismatch ' +
            [scene, q, prop, key, observed.actual, observed.wanted].join(' '),
        );
    }
  }
  const shape = {
    settings: [
      [
        '#settingsCard',
        'borderTopLeftRadius',
        mode === 'light' ? '11px' : '33px',
      ],
      ['#settingsCard', 'boxShadow', palette[mode].shadow],
    ],
    profile: [
      [
        '#farmProfileCard',
        'borderTopLeftRadius',
        mode === 'light' ? '11px' : '33px',
      ],
    ],
    'theme-menu-open': [['#farmUnifiedMenu', 'borderTopLeftRadius', '13px']],
    'tutorial-prev-disabled': [
      ['#guidePrev', 'opacity', palette[mode]['disabled-opacity']],
    ],
    'special-title': [
      ['#farmProfileTitlePreview .farmTitleChip', 'borderTopLeftRadius', '6px'],
    ],
  };
  for (const [q, prop, value] of shape[scene] || []) {
    const target = doc.locator(q).first();
    const computed = await target.evaluate(
      (el, { prop, value }) => {
        const ruler = el.ownerDocument.createElement('span');
        ruler.style[prop] = value;
        el.ownerDocument.body.append(ruler);
        const wanted = getComputedStyle(ruler)[prop];
        ruler.remove();
        return { wanted, actual: getComputedStyle(el)[prop] };
      },
      { prop, value },
    );
    rows.push({
      q,
      prop,
      role: 'shape/opacity/shadow or protected geometry',
      ...computed,
    });
    if (computed.actual !== computed.wanted)
      throw Error(
        'Geometry role mismatch ' +
          [scene, q, prop, computed.actual, computed.wanted].join(' '),
      );
  }
  return rows;
}
