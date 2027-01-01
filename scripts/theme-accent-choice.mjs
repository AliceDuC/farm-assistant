// A preseeded palette proves appearance, not that a user can actually switch to it. Go to a
// different known colour, then explicitly return via the *painted* native-style menu choice.
export const accentNames = {
  blue: '蓝色',
  cyan: '青色',
  green: '绿色',
  lime: '青柠绿',
  yellow: '黄色',
  orange: '橙色',
  pink: '粉色',
  magenta: '洋红色',
  purple: '紫色',
  neutral: null,
};
export async function pickLiveAccent(page, id, mode) {
  if (!Object.hasOwn(accentNames, id) || !['light', 'dark'].includes(mode))
    throw Error('Unknown accent or mode');
  const expected =
    accentNames[id] ?? (mode === 'dark' ? '白色（默认）' : '黑色（默认）');
  const trigger = page.locator('#farmAccentUnified');
  await trigger.click();
  const option = page
    .locator('#farmUnifiedMenu [role=option]')
    .filter({ has: page.getByText(expected, { exact: true }) });
  if (
    (await option.count()) !== 1 ||
    !(await option.isVisible()) ||
    (await option.getAttribute('aria-selected')) === 'true'
  )
    throw Error('Choice not uniquely visible or not a real change: ' + id);
  await option.evaluate((e) => {
    e.addEventListener(
      'click',
      (ev) => {
        window.__farmLiveAccentInteraction = {
          trusted: ev.isTrusted,
          kind: ev.type,
          selectedBefore: e.getAttribute('aria-selected'),
          label: e.textContent.trim(),
        };
      },
      { once: true, capture: true },
    );
  });
  await option.click();
  await page.waitForFunction(
    ({ id, expected }) => {
      const t = document.querySelector('#farmAccentUnified'),
        e = document.querySelector('#farmAccent'),
        event = window.__farmLiveAccentInteraction;
      return (
        event?.trusted === true &&
        event.kind === 'click' &&
        event.selectedBefore === 'false' &&
        event.label === expected &&
        document.documentElement.dataset.farmTheme === 'minimal' &&
        document.documentElement.dataset.farmAccent === id &&
        e?.value === id &&
        localStorage.getItem('farmMinimalAccent') === id &&
        t?.getAttribute('aria-expanded') === 'false' &&
        t.textContent.trim() === expected
      );
    },
    { id, expected },
    { timeout: 4500 },
  );
  return { id, expected };
}
