// Wait on the sandboxed iframe actually owned by the visible guide. In WPE, selector polling against
// the initial about:blank realm could time out even while the current srcdoc showed a populated form.
// No DOM/style changes: if collapsed, the same real toggle a reader can click is used; the tour
// still captures the original full-screen screenshot and verifies the target is painted and hittable.
// Subscribe before the actual tutorial button is clicked. Only the current sandbox's own native
// ready postMessage counts, never an unrelated window, a parent turn, or a CSS/DOM marker alone.
export async function observeGuideProtocol(page){
 await page.evaluate(()=>{
  if(window.__farmObserveGuideReady)return;
  const ready=new WeakMap();
  window.__farmObserveGuideReady=(el)=>!!el&&ready.has(el.contentWindow)&&ready.get(el.contentWindow)===el.srcdoc;
  window.addEventListener('message',ev=>{const el=document.querySelector('iframe.guideNative');
   if(el?.isConnected&&ev.source===el.contentWindow&&ev.data?.ready===true&&typeof ev.data.token==='string'&&ev.data.token.length)ready.set(ev.source,el.srcdoc);
  },true);
 });
}
export async function waitForGuidePlanner(page,{timeout=12000}={}) {
 const start=Date.now();let last=null,child=null,clicked=false,paintPhase=false,limit=start+timeout;const stages=[];
 const note=o=>{const value=JSON.stringify(o);if(stages.at(-1)?.value!==value)stages.push({t:Date.now()-start,value});};
 // Some Gecko/WPE runs timed out in parent locator.elementHandle() while its active srcdoc and
 // the correct real, expanded picker remained visibly painted. Resolve live *child frames* first.
 // A second frame with an identical picker or a previously detached sandbox must never qualify.
 const belongs=el=>{
  const d=el.ownerDocument,w=d.defaultView,guide=d.getElementById('farmGuide');
  if(!el.isConnected||el!==d.querySelector('iframe.guideNative')||(guide&&!guide.contains(el)))return false;
  for(let n=el;n;n=n.parentElement){const s=w.getComputedStyle(n);if(n.hidden||s.display==='none'||s.visibility==='hidden'||s.visibility==='collapse'||Number(s.opacity)===0||s.contentVisibility==='hidden')return false;}
  const b=el.getBoundingClientRect();return b.width>1&&b.height>1;
 };
 while(Date.now()<limit){
  try {
   let next=null;
   for(const f of page.frames()){
    if(f===page.mainFrame()||f.parentFrame()!==page.mainFrame()||f.isDetached())continue;
    let owner;
    try{owner=await f.frameElement();if(await owner.evaluate(belongs)){next=f;break;}}
    catch{}finally{if(owner)await owner.dispose().catch(()=>{});}
   }
   // The initial blank realm may not yet be announced by the frame protocol. Resolve the one
   // live DOM node without locator re-polling or an unrelated CSS match in a child realm.
   if(!next){
    const h=await page.evaluateHandle(()=>document.querySelector('iframe.guideNative'));
    try{const el=h.asElement();if(el&&await el.evaluate(belongs))next=await el.contentFrame();}finally{await h.dispose();}
   }
   if(!next)note({waiting:'no visible owned tutorial frame'});
   if(next&&next!==page.mainFrame()&&!next.isDetached()){
     if(next!==child){child=next;clicked=false;}
     last=await child.evaluate(()=>{
      function draw(e){
       if(!e)return {ok:false,reason:'missing'};
       const r=e.getBoundingClientRect();if(r.width<1||r.height<1)return {ok:false,reason:'empty box',size:[r.width,r.height]};
       for(let n=e;n;n=n.parentElement){
        const s=getComputedStyle(n),why=n.hidden?'hidden':s.display==='none'?'display':s.visibility==='hidden'||s.visibility==='collapse'?'visibility':Number(s.opacity)===0?'opacity':s.contentVisibility==='hidden'?'contentVisibility':null;
        if(why)return {ok:false,reason:why,tag:n.tagName,id:n.id,cls:n.className,v:why==='hidden'?String(n.hidden):s[why]};
       }
       return {ok:true};
      }
      const pc=document.getElementById('pc'),button=document.querySelector('#farmPlanInputs .farmFoldToggle'),a=draw(pc),b=draw(button),expanded=button?.getAttribute('aria-expanded');
      return {real:document.documentElement?.dataset.farmTutorial==='on',ready:document.readyState,pc:a.ok,fold:b.ok&&expanded==='false',diagnosis:{pc:a,fold:b,expanded,doc:location.href.slice(0,32),scripts:document.scripts.length,body:document.body?.childElementCount,theme:document.documentElement.dataset.farmTheme,booting:document.documentElement.classList.contains('farmBooting'),bodyVisibility:document.body?getComputedStyle(document.body).visibility:null}};
     });
     // A parsed #pc alone can belong to a document whose planner has not run yet. In the full
     // product tour the native isolated tutorial explicitly reports completion of its own boot.
     const protocol=await page.evaluate(()=>window.__farmObserveGuideReady?window.__farmObserveGuideReady(document.querySelector('iframe.guideNative')):null);
     last.protocol=protocol;
     note(last);
     // Existing releases deliberately hide the WHOLE child body with farmBooting until their own
     // DOMContentLoaded + two animation frames (or their own 5s fallback). A slow source load is
     // not a painted planner. Give only this positively identified native lifecycle phase its
     // own bounded budget; no retries, synthetic boot calls, CSS changes or relaxed hit-test.
     if(!paintPhase&&last.real&&last.ready==='complete'&&last.diagnosis.booting&&last.diagnosis.bodyVisibility==='hidden'){
      const seenAt=Date.now(),windowMs=Math.min(timeout,6000),navBudget=timeout===12000?30000:timeout;
      if(seenAt-start<=navBudget){paintPhase=true;limit=Math.max(limit,seenAt+windowMs);}
     }
     if(last.real&&last.ready==='complete'&&last.pc&&protocol!==false){
       (page.__farmTutorialReport??=[]).push({outcome:'rendered',wallMs:Date.now()-start,observedNativeBootPhase:paintPhase,states:stages.length<=12?stages:stages.slice(0,6).concat(stages.slice(-6))});
       return child;
     }
     if(last.real&&last.fold&&!clicked){
      await child.locator('#farmPlanInputs .farmFoldToggle').click({timeout:Math.max(500,Math.min(3000,timeout-Date.now()+start))});
      clicked=true;
     }
    }
  } catch(e){last={error:String(e).slice(0,250)};note(last);}
  await page.waitForTimeout(55);
 }
 const e=Error('No rendered, opened tutorial planner in the current sandbox; last real state='+JSON.stringify(last));e.tutorialStates=stages.length<=12?stages:stages.slice(0,6).concat(stages.slice(-6));throw e;
}
