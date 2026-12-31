// Use only controls in the product. No showModal(), toggling hidden, forced clicks or synthetic class changes.
export async function tour(p, capture, options={}){
 const sel=q=>p.locator(q).first(),show=async q=>await sel(q).isVisible(),tap=async q=>{await sel(q).click({timeout:4000});};
 const tool=t=>'#betaTools button:has-text("'+t+'")';
 const drawer=async()=>{if(!await p.locator('html').evaluate(e=>e.classList.contains('betaOpen')))await tap('#betaMenu');};
 const settings=async()=>{await drawer();await tap(tool('设置'));};
 const sample=async(name,q,assert)=>{await sel(q).waitFor({state:'visible',timeout:4000});await sel(q).scrollIntoViewIfNeeded();if(assert){let success=false;for(let n=0;n<25;n++){if(await sel(q).evaluate(assert)){success=true;break}await p.waitForTimeout(60)}if(!success)throw Error('Wrong state: '+name+' '+q);}await capture(name,q);};
 if(await show('#alarmNoticeDialog[open]')){await sample('alarm-announcement','#alarmNoticeClose');await tap('#alarmNoticeClose')}
 if(await show('#farmNYNotice[open]')){await sample('newyear-auto-announcement','#farmNYNotice .nyNoticeClose');await tap('#farmNYNotice .nyNoticeClose')}
 await sample('home','#betaMenu');await sample('planner-inputs','#pc');
 await tap('#farmPlanInputs .farmFoldToggle');await sample('planner-folded','#farmPlanInputs .farmFoldToggle',e=>e.closest('#farmPlanInputs').classList.contains('farmModuleFolded'));
 await tap('#farmPlanInputs .farmFoldToggle');await sample('planner-expanded','#ps + *,#pc');
 await sample('planner-results','#farmPlanEdit');await tap('#farmPlanEdit');await sample('planner-editing','#farmPlanEdit');await tap('#farmPlanEdit');
 await tap('#farmImportAlarms');await sample('alarm-setup','#alarmSetupContinue',e=>e.closest('dialog').open);
 await tap('#alarmSetupContinue');await sample('alarm-select','#alarmSelectCancel',e=>e.closest('dialog').open);
 await tap('#alarmEditButton');await sample('alarm-edit','#alarmEditButton');
 const toggles=p.locator('#alarmSelectList input[type="checkbox"]:enabled');if(await toggles.count()){await toggles.first().click();await sample('alarm-selection-toggled','#alarmSelectList input[type="checkbox"]:enabled');}
 await tap('#alarmSelectCancel');await tap('#farmPlanSave');await drawer();await sample('drawer','#betaNew');
 await sample('history-saved','#betaHistory .betaRecord button');
 await tap('#farmProfileEntry');await sample('profile','#farmProfileInput');
 await tap('#farmProfileReset');await sample('profile-reset','#farmProfileInput');
 const title=p.locator('#farmTitleChoices button').last();await title.click();await sample('titles-selected','#farmTitleChoices button[aria-pressed=true]');
 await tap('#farmProfileCancel');await tap(tool('成熟计算器'));await sample('calculator','#closeCalc',e=>e.closest('dialog').open);
 await sample('calculator-parameters','#crop');await tap('#closeCalc');
 await settings();await sample('settings','#farmThemeUnified');
 await tap('#farmThemeUnified');await sample('theme-menu-open','#farmUnifiedMenu [role="option"],#farmUnifiedMenu button');
 await p.keyboard.press('Escape');if(await show('#farmUnifiedMenu')) await tap('#farmThemeUnified');
 await sample('menu-closed','#farmThemeUnified',e=>e.getAttribute('aria-expanded')==='false');
 if(options.theme==='minimal'){await tap('#farmAccentUnified');await sample('minimal-accent-menu','#farmUnifiedMenu [role="option"],#farmUnifiedMenu button');await p.keyboard.press('Escape');if(await show('#farmUnifiedMenu'))await tap('#farmAccentUnified')}
 await tap('#farmHistorySettings summary');await sample('history-preferences','#farmHistoryLimitUnified');await tap('#farmHistorySettings summary');
 await sample('developer','#farmDevMode',e=>e.getAttribute('aria-checked')==='true');
 await sample('developer-deployment','#farmDeployLink');await tap('#farmNoticeManageRow button');
 await sample('notice-manager','#farmNoticeManageDialog .farmNoticeItem',e=>e.closest('dialog').open);
 await tap('#farmNoticeManageDialog .farmNoticeHeading button');await tap('#settingsClose');
 if(options.theme==='newyear'&&await show('#farmNYNoticeEntry')){await tap('#farmNYNoticeEntry');await sample('newyear-read','#farmNYNotice .nyNoticeClose',e=>e.closest('dialog').open);await tap('.nyNoticeClose')}
 await drawer();await tap(tool('使用教程'));await sample('tutorial-dialog','#guideClose');await sample('tutorial-prev-disabled','#guidePrev',e=>e.disabled);
 const frame=p.frameLocator('iframe.guideNative');await frame.locator('#pc').waitFor({state:'visible',timeout:4500});await capture('tutorial-live-frame','iframe.guideNative',{frame:'iframe.guideNative',inner:'#pc'});
 await tap('#guideNext');await sample('tutorial-next','#guidePrev',e=>!e.disabled);
 await tap('#guideClose');await drawer();await tap(tool('设置'));const close=sel('#settingsClose');await close.focus();await sample('keyboard-focus','#settingsClose',e=>e===document.activeElement);const box=await close.boundingBox();if(!box)throw Error('Missing close button');await p.mouse.move(box.x+box.width/2,box.y+box.height/2);await p.mouse.down();await sample('pointer-pressed','#settingsClose',e=>e.matches(':active'));await p.mouse.up();
}
