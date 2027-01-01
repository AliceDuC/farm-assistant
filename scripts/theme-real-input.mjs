// Separate diagnostic: real keyboard Tab + real pointer down/up. No CSS pseudo overrides, user data nor remote requests.
// sha/store handled by the calling visual harness; no golden is visible while a build is being captured.
import {capturedPair} from './theme-stable-frame.mjs';
import {documentSelection,neutralPoint,clearPriorGestureUsingRealClick,explicitDateSelection,revealLandscapeProfileName} from './theme-document-selection.mjs';
const interactive='button,a[href],input,select,textarea,summary,[role=button],[role=switch],[role=option],[tabindex="0"]';
function one(el,selector) {
 if(Array.isArray(el)) return el.map(e=>one(e,selector)).filter(e=>e?.hit);
 const css = (e) => e.id?'#'+CSS.escape(e.id):e===document.documentElement?'html':css(e.parentElement)+'>'+e.localName+':nth-child('+([...e.parentElement.children].indexOf(e)+1)+')';
 if(!el||!el.matches(selector))return null;
 const key=css(el),r=el.getBoundingClientRect(), l=Math.max(0,r.left),t=Math.max(0,r.top), w=Math.min(innerWidth,r.right)-l,h=Math.min(innerHeight,r.bottom)-t;
 const hit=(w>1&&h>1)&&[[.5,.5],[.2,.5],[.8,.5],[.5,.2],[.5,.8]].map(([a,b])=>[l+w*a,t+h*b]).find(([x,y])=>{const e=document.elementFromPoint(x,y);return e===el||el.contains(e)});
 const c=getComputedStyle(el);
 const names='color backgroundColor backgroundImage borderColor borderWidth borderRadius boxShadow textShadow outlineColor outlineStyle outlineWidth outlineOffset opacity fontFamily fontSize fontWeight filter transform accentColor appearance display visibility'.split(' ');
 const paint=Object.fromEntries(names.map(n=>[n,c[n]]));
 return {key,tag:el.localName,tabIndex:el.tabIndex,label:el.getAttribute('aria-label')||el.innerText?.trim().slice(0,55)||el.type||el.localName,
   disabled:el.matches(':disabled,[aria-disabled=true]'),checked:el.matches(':checked,[aria-pressed=true],[aria-selected=true],[aria-checked=true]'),
   expanded:el.getAttribute('aria-expanded'),focused:document.activeElement===el,focusVisible:el.matches(':focus-visible'),
   active:el.matches(':active'),hovered:el.matches(':hover'),box:[r.x,r.y,r.width,r.height],scroll:[scrollX,scrollY],hit:hit||null,paint};
}
export async function realInputAudit(p,store,scene,options={}) {
 const readActive = async () => { const active=p.locator(':focus').first(); return (await active.count())?active.evaluate(one,interactive):null; };
 const readOne = (key)=>p.locator(key).first().evaluate(one,interactive);
 const all=()=>p.locator(interactive).evaluateAll(one,interactive);
 const cd=options.touch ? await p.context().newCDPSession(p) : null;
 if(cd && !(await p.evaluate(()=>navigator.maxTouchPoints>0))) throw Error('Real touch hold requested without a touch-capable browser context');
 const guide=scene==='tutorial-dialog';
 let keyboardAnchor=null;
 if(scene==='calculator'){
  // r9 rewrites #now.textContent every 1000ms even if it still prints the same minute.
  // A native drag selection can therefore disappear on one unaligned side. Freeze at a fixed post-tick phase
  // and, in the dedicated proof, explicitly execute the app's next tick under a real selected range.
  await p.clock.pauseAt(new Date('2026-12-25T04:05:00Z'));
  await p.clock.runFor(24);
 }
 if(guide){
  // The real interactive tutorial auto-advances 350ms after sufficient picker activity.
  // Advance all application timers alike instead of letting different screenshot times select the next scroll position.
  await p.clock.pauseAt(new Date('2026-12-25T04:05:00Z'));
  await p.clock.runFor(448);
  const anchor=p.locator('#guideClose');
  await anchor.focus();
  keyboardAnchor=await anchor.evaluate(el=>({key:'#'+el.id,focused:el.ownerDocument.activeElement===el}));
  if(!keyboardAnchor.focused)throw Error('Visible guide starting point did not receive focus');
 }
 const nested=async()=>{
  if(!guide)return null;
  const step=await p.locator('#guideStep').textContent();
  const child=p.frameLocator('iframe.guideNative');
  return {tutorialStep:step,...(await child.locator('html').evaluate(root=>{
   const d=root.ownerDocument,w=d.defaultView,a=d.activeElement;
   return {ready:d.readyState,active:a?.id||a?.localName||null,scroll:[w.scrollX,w.scrollY],firstVisible:d.elementFromPoint(40,25)?.id||null};
  }))};
 };
 const scrollReveal=[],selectionSetup=[], selectionProof=scene==='calculator' && process.env.FARM_REAL_TEXT_SELECTION==='1' ? await explicitDateSelection(p,store) : null;
 const records=[],failures=[], initially=await all(), targets=new Set(initially.map(e=>e.key)), seen=new Set();
 if (!initially.length) throw Error('No genuinely visible controls in the opened scene: '+scene);
 const context={initialVisible:initially.length,initialKeys:initially.map(e=>e.key),initialControls:initially.map(({key,disabled,tabIndex})=>({key,disabled,tabIndex})),touchRequested:!!cd,keyboardSteps:0,...(guide?{keyboardAnchor,clockRule:"2026-12-25 12:05:00 Beijing, then 448ms per trusted Tab; application timers and embedded messages still execute"}:{})};
 const settle=async (key)=>{
   await p.locator(key).first().evaluate(async el=>{await Promise.all(el.getAnimations().filter(a=>Number.isFinite(a.effect?.getComputedTiming().endTime)&&a.playState==='running').map(a=>a.finished.catch(()=>{})))});
 };
 const snap=async(state,key)=>{
   await settle(key);
   const pair=await capturedPair(async()=>{const d=await readOne(key);if(d){d.documentSelection=await p.evaluate(documentSelection);if(guide)d.embedded=await nested();}return d},()=>p.screenshot({animations:'allow',timeout:12000}),n=>p.waitForTimeout(n),scene+'/'+state+'/'+key);
   const d=pair.state;
   if(!d?.documentSelection?.collapsed) throw Error('A selection appeared while sampling this distinct action, not silently removed: '+state+' '+key+' '+JSON.stringify(d?.documentSelection));
   if(!d?.hit || (state==='keyboard-focus'&&(!d.focused||!d.focusVisible)) || (state==='pointer-active'&&!d.active) || (state==='disabled'&&!d.disabled))
     throw Error('Input state was not visibly reached: '+state+' '+key);
   let contact=null;
   if(state==='touch-held'){
     contact=await p.locator(key).evaluate(el=>el.__farmVisualContact||null);
     if(!contact?.trusted || contact.type!=='touch' || !contact.hit) throw Error('No trusted touch contact held on measured control');
   }
   records.push({state,key,png:store(pair.raw,'png'),element:d,...(contact?{contact}:{})});
 };
 // An initially disabled Previous button can become enabled through genuine Tab interaction in the practice iframe.
 // Preserve its original disabled appearance before exercising that user journey, rather than losing it after the transition.
 for(const m of initially.filter(x=>x.disabled)){
  try{await snap('disabled',m.key)}catch(e){failures.push(['disabled-initial',m.key,String(e).slice(0,350)])}
 }
 for(let n=0;n<120;n++){
   await p.keyboard.press('Tab');if(guide)await p.clock.runFor(448);context.keyboardSteps++;
   const a=await readActive();if(!a?.hit)continue;
   if(seen.has(a.key))break;
   seen.add(a.key);targets.add(a.key);
   if(!a.disabled){try{await snap('keyboard-focus',a.key)}catch(e){failures.push(['keyboard-focus',a.key,String(e).slice(0,350)])}}
 }
 for(const key of targets){
   const loc=p.locator(key).first();if(!await loc.count()){failures.push(['control-gone',key]);continue}
   await loc.scrollIntoViewIfNeeded().catch(()=>{});
   if(scene==='profile'&&key==='#farmProfileInput'&&p.viewportSize()?.height<500){
    try{scrollReveal.push(await revealLandscapeProfileName(p,loc,store));}
    catch(e){failures.push(['real-scroll-reveal',key,String(e).slice(0,1700)]);}
   }
   let m=await readOne(key).catch(()=>null);if(!m?.hit){
    const obstruction=await loc.evaluate(el=>{const doc=el.ownerDocument,rect=e=>{const r=e.getBoundingClientRect();return[r.x,r.y,r.width,r.height]},id=e=>e?.id?'#'+e.id:e?.localName||null,b=el.getBoundingClientRect(),x=Math.min(innerWidth-1,Math.max(1,b.x+b.width/2)),y=Math.min(innerHeight-1,Math.max(1,b.y+b.height/2));
     const chain=[];for(let n=el;n;n=n.parentElement){let c=getComputedStyle(n);chain.push({el:id(n),r:rect(n),overflow:[c.overflowX,c.overflowY],hidden:n.hidden,scroll:[n.scrollTop,n.scrollHeight,n.clientHeight]})}
     return {at:[x,y],stack:doc.elementsFromPoint(x,y).slice(0,9).map(n=>({el:id(n),r:rect(n)})),chain,active:id(doc.activeElement)};
    }).catch(e=>({error:String(e)}));
    const image=store(await p.screenshot({animations:'allow'}),'png');failures.push(['genuinely-not-visible-after-scroll',key,{obstruction,image}]);continue;}
   if(m.disabled){if(!records.some(x=>x.state==='disabled'&&x.key===key)){try{await snap('disabled',key)}catch(e){failures.push(['disabled',key,String(e).slice(0,350)])}}continue}
   const prior=await clearPriorGestureUsingRealClick(p,loc,store);if(prior)selectionSetup.push({beforeControl:key,...prior});
   if (cd) {
     try {
       await loc.evaluate(el => {
         el.__farmVisualContact = null;
         el.__farmVisualDown = ev => {el.__farmVisualContact={trusted:ev.isTrusted,type:ev.pointerType,hit:el===ev.target||el.contains(ev.target)};};
         el.addEventListener('pointerdown',el.__farmVisualDown,true);
       });
       await cd.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:m.hit[0],y:m.hit[1],radiusX:3,radiusY:3,force:.5,id:1}]});if(guide)await p.clock.runFor(100);
       await snap('touch-held',key);
     } catch(e) {failures.push(['touch-held',key,String(e).slice(0,350)]);}
     finally {
       await cd.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]}).catch(()=>{});
       await loc.evaluate(el=>{el.removeEventListener('pointerdown',el.__farmVisualDown,true);delete el.__farmVisualDown;delete el.__farmVisualContact;}).catch(()=>{});
     }
   }
   // Use a neutral coordinate outside the measured target. Releasing elsewhere prevents clicking a destructive action.
   const blank=await loc.evaluate(neutralPoint);
   if(!blank){failures.push(['no-neutral-release-coordinate',key]);continue}
   try{
     await p.mouse.move(...m.hit);await p.mouse.down();if(guide)await p.clock.runFor(100);
     await snap('pointer-active',key);
   }catch(e){failures.push(['pointer-active',key,String(e).slice(0,350)])}
   finally{await p.mouse.move(...blank);await p.mouse.up();if(guide)await p.clock.runFor(100)}
 }
 if(cd)await cd.detach();
 return {method:'unforced real keyboard Tab and physical pointer down; full unaltered viewport screenshot; click release outside target',context,records,failures,selectionSetup,selectionProof,scrollReveal};
}
