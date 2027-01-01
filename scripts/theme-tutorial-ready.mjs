// Wait on the sandboxed iframe actually owned by the visible guide. In WPE, selector polling against
// the initial about:blank realm could time out even while the current srcdoc showed a populated form.
// No DOM/style changes: if collapsed, the same real toggle a reader can click is used; the tour
// still captures the original full-screen screenshot and verifies the target is painted and hittable.
export async function waitForGuidePlanner(page,{timeout=12000}={}) {
 const start=Date.now();let last=null,child=null,clicked=false;
 while(Date.now()-start<timeout){
  try{
   const owner=page.locator('iframe.guideNative').first();
   if(await owner.count()){
    const handle=await owner.elementHandle({timeout:1000});
    let next;
    try{next=await handle.contentFrame();}finally{await handle.dispose();}
    if(next && next!==page.mainFrame()&&!next.isDetached()){
     if(next!==child){child=next;clicked=false;}
     last=await child.evaluate(()=>{
      function drawn(e){
       if(!e)return false;
       const r=e.getBoundingClientRect();if(r.width<1||r.height<1)return false;
       for(let n=e;n;n=n.parentElement){
        const s=getComputedStyle(n);
        if(n.hidden||s.display==='none'||s.visibility==='hidden'||s.visibility==='collapse'||Number(s.opacity)===0||s.contentVisibility==='hidden')return false;
       }
       return true;
      }
      const pc=document.getElementById('pc'),button=document.querySelector('#farmPlanInputs .farmFoldToggle');
      return {real:document.documentElement?.dataset.farmTutorial==='on',ready:document.readyState,pc:drawn(pc),fold:drawn(button)&&button.getAttribute('aria-expanded')==='false'};
     });
     if(last.real&&last.pc)return child;
     if(last.real&&last.fold&&!clicked){
      await child.locator('#farmPlanInputs .farmFoldToggle').click({timeout:Math.max(500,Math.min(3000,timeout-Date.now()+start))});
      clicked=true;
     }
    }
   }
  } catch(e){last={error:String(e).slice(0,250)};}
  await page.waitForTimeout(55);
 }
 throw Error('No rendered, opened tutorial planner in the current sandbox; last real state='+JSON.stringify(last));
}
