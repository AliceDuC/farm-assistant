// Evidence only: runs immediately after a real UI scenario failed, before the following scenario navigates away.
// The two sides are never compared or retried here. The original error remains a release blocker.
export async function captureFailedScene(page, store, group, error) {
 const selectors=['html','body','iframe.guideNative','#farmGuide','#guideCard','#guideTitle','#guideStep','#farmPlanInputs','#farmPlanInputs .farmFoldToggle',
  '#pc','#betaMenu','#betaDrawer','#betaShade','#farmSettings','#settingsCard','#farmCalculator','#alarmSelectDialog','#farmProfileCard',
  '#farmNYNotice','#farmNoticeManageDialog','dialog[open]'];
 const frames=[];
 for (const frame of page.frames()) {
  try {
   const info=await frame.evaluate(sels=>{
    const label=e=>e.localName+(e.id?'#'+e.id:'')+(e.classList.length?'.'+[...e.classList].slice(0,3).join('.'):'');
    const nodes={};
    for(const q of sels){
     const e=document.querySelector(q);if(!e){nodes[q]=null;continue}
     const chain=[];for(let n=e;n&&chain.length<9;n=n.parentElement){
      const c=getComputedStyle(n),r=n.getBoundingClientRect();
      chain.push({n:label(n),display:c.display,visibility:c.visibility,opacity:c.opacity,contentVisibility:c.contentVisibility,hidden:n.hidden,open:n.hasAttribute('open'),aria:n.getAttribute('aria-expanded'),r:[r.x,r.y,r.width,r.height]});
     }
     nodes[q]={chain,...(['#guideTitle','#guideStep'].includes(q)?{text:e.textContent?.trim()}: {})};
    }
    const ae=document.activeElement;
    return {doc:location.protocol==='http:'||location.protocol==='https:'?location.pathname:location.protocol,ready:document.readyState,scroll:[scrollX,scrollY],active:ae?label(ae):null,
     child:window!==top,theme:document.documentElement.dataset.farmTheme||null,mode:document.documentElement.dataset.farmMode||null,nodes};
   },selectors);
   frames.push(info);
  } catch(e) {frames.push({unavailable:String(e).slice(0,320)});}
 }
 let screenshot=null, imageError=null;
 try {screenshot=store(await page.screenshot({animations:'allow',timeout:7000}),'png')}catch(e){imageError=String(e).slice(0,320);}
 return {group,error:String(error).slice(0,1700),screenshot,imageError,frames,...(error.tutorialStates?{tutorialStates:error.tutorialStates}: {})};
}
