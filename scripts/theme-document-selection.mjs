import {capturedPair} from './theme-stable-frame.mjs';
// Diagnostic setup only. Never loaded by the application and never changes the reference DOM/CSS.
export function documentSelection() {
 const s=window.getSelection(); if(!s||s.isCollapsed||!s.rangeCount)return {collapsed:true,text:''};
 const r=s.getRangeAt(0),id=n=>n?.parentElement?.id||n?.parentElement?.localName||null;
 return {collapsed:false,text:String(s),anchor:id(s.anchorNode),focus:id(s.focusNode),startOffset:r.startOffset,endOffset:r.endOffset,
   rectangles:[...r.getClientRects()].map(b=>[b.x,b.y,b.width,b.height])};
}
// Return a real point on existing non-actionable whitespace; not a transparent test overlay.
// Refuse hits on actual glyph ranges: a prior drag-release on the date could select its text.
export function neutralPoint(el) {
 const controls='button,a[href],input,select,textarea,label,summary,[contenteditable=true],[role=button],[role=switch],[role=option],[onclick],[tabindex="0"]';
 const surf=el.closest('#settingsCard,#farmProfileCard,#farmNoticeManageDialog .card,#guideCard,#alarmSelectCard,#calcCard,dialog,[role=dialog],#betaDrawer')||document.body;
 const q=surf.getBoundingClientRect(),b=el.getBoundingClientRect(),l=Math.max(0,q.left),t=Math.max(0,q.top),w=Math.min(innerWidth,q.right)-l,h=Math.min(innerHeight,q.bottom)-t;
 const containsGlyph=(x,y)=>{
   let node,off; if(document.caretPositionFromPoint){const pos=document.caretPositionFromPoint(x,y);node=pos?.offsetNode;off=pos?.offset;}
   if(!node){const r=document.caretRangeFromPoint?.(x,y);node=r?.startContainer;off=r?.startOffset;}
   if(node?.nodeType!==Node.TEXT_NODE)return false;
   for(let at=Math.max(0,off-1);at<Math.min(node.length,off+1);at++){
    const r=document.createRange();r.setStart(node,at);r.setEnd(node,at+1);
    if([...r.getClientRects()].some(v=>v.height>0&&v.width>0&&x>=v.left-1&&x<=v.right+1&&y>=v.top-1&&y<=v.bottom+1))return true;
   }
   return false;
 };
 const test=(x,y)=>{
  if(x<1||y<1||x>innerWidth-2||y>innerHeight-2||(x>=b.left&&x<=b.right&&y>=b.top&&y<=b.bottom))return false;
  const n=document.elementFromPoint(x,y);
  return n&&surf.contains(n)&&!['DIALOG','BODY','HTML','IFRAME'].includes(n.tagName)&&!n.closest(controls)&&!containsGlyph(x,y);
 };
 for(const [fx,fy] of [[.5,.1],[.35,.15],[.2,.25],[.5,.4],[.35,.68],[.1,.8]]){const x=l+w*fx,y=t+h*fy;if(test(x,y))return[x,y]}
 for(let y=t+3;y<t+h-1;y+=Math.max(7,Math.floor(h/28)))for(let x=l+3;x<l+w-1;x+=Math.max(7,Math.floor(w/28)))if(test(x,y))return[x,y];
 return null;
}
export async function clearPriorGestureUsingRealClick(page,loc,store) {
 const prior=await page.evaluate(documentSelection);
 if(prior.collapsed)return null;
 const beforePNG=store(await page.screenshot({animations:'allow'}),'png');
 const point=await loc.evaluate(neutralPoint);if(!point)throw Error('Prior gesture selected text; no safe visible whitespace exists for a real deselect click');
 await page.mouse.click(...point);
 const after=await page.evaluate(documentSelection);if(!after.collapsed)throw Error('Native whitespace click did not deselect the prior gesture');
 const afterPNG=store(await page.screenshot({animations:'allow'}),'png');return {before:prior,point,after,beforePNG,afterPNG};
}
export async function explicitDateSelection(page,store) {
 const loc=page.locator('#now');await loc.waitFor({state:'visible'});await loc.scrollIntoViewIfNeeded();
 const wanted=await loc.evaluate(el=>{const n=[...el.childNodes].find(x=>x.nodeType===Node.TEXT_NODE&&x.length>=5);if(!n)throw Error('Missing rendered date');
  const position=i=>{const r=document.createRange();r.setStart(n,i);r.setEnd(n,i+1);const c=r.getBoundingClientRect();return [c.left+Math.min(.5,c.width/5),c.top+c.height/2]};
  return {a:position(0),b:position(n.length-1),label:n.textContent};});
 if(!(await page.evaluate(documentSelection)).collapsed)throw Error('Selection fixture did not start neutral');
 const shot=async(label)=>{const x=await capturedPair(()=>page.evaluate(documentSelection),()=>page.screenshot({animations:'allow'}),ms=>page.waitForTimeout(ms),'calculator/text-'+label);return {label,selection:x.state,sha256:store(x.raw,'png')};};
 const drag=async()=>{await page.mouse.move(...wanted.a);await page.mouse.down();await page.mouse.move(...wanted.b,{steps:20});await page.mouse.up();};
 const rows=[await shot('neutral')];await drag();rows.push(await shot('real-drag'));
 if(rows[1].selection.collapsed||!rows[1].selection.text.includes('北京时间')||rows[1].selection.text.length<10)throw Error('Real date drag did not visibly select its text');
 await loc.evaluate(el=>{window.__farmDateTickCount=0;window.__farmDateTickObs=new MutationObserver(xs=>{window.__farmDateTickCount+=xs.filter(x=>x.type==='childList').length;});window.__farmDateTickObs.observe(el,{childList:true})});
 await page.clock.runFor(1000);const tickCount=await loc.evaluate(()=>{window.__farmDateTickObs.disconnect();return window.__farmDateTickCount});
 rows.push(await shot('app-one-second-update'));
 if(!tickCount||!rows[2].selection.collapsed)throw Error('Real application clock did not replace the date text and clear its previous range');
 await drag();rows.push(await shot('second-real-drag'));const event=await clearPriorGestureUsingRealClick(page,loc,store);rows.push(await shot('after-real-click'));
 if(!event||!rows[4].selection.collapsed||rows[0].sha256===rows[1].sha256||rows[1].sha256===rows[2].sha256||rows[3].selection.collapsed||rows[3].sha256===rows[4].sha256)throw Error('No measured visible selection/deselection transition: '+JSON.stringify({rows,event}));
 return {label:wanted.label,gesture:[wanted.a,wanted.b],verifiedActualAppTicks:tickCount,clear:event,rows};
}

// The real sticky action footer can cover the name input in a narrow landscape card even though
// IntersectionObserver reports the input as fully in view. A real wheel through the visible panel
// reproduces a reader's reveal gesture; no scrollTop assignment, CSS override, or forced click.
export async function revealLandscapeProfileName(page,loc,store){
 const read=()=>loc.evaluate(el=>{const card=el.closest('#farmProfileCard');if(!card)return null;
  const r=el.getBoundingClientRect(),c=card.getBoundingClientRect(),x=(r.left+r.right)/2,y=(r.top+r.bottom)/2;
  const v=[Math.max(0,c.left),Math.max(0,c.top),Math.min(innerWidth,c.right),Math.min(innerHeight,c.bottom)],ideal=(v[1]+v[3])/2;
  const role=n=>n?.id?'#'+n.id:n?.className?String(n.className):n?.localName||null;
  const cover=document.elementFromPoint(x,y),delta=Math.max(0,Math.min(card.scrollHeight-card.clientHeight,Math.round(card.scrollTop+y-ideal)))-card.scrollTop;
  const wheel=[(v[0]+v[2])/2,ideal],over=document.elementFromPoint(...wheel);
  return {key:'#farmProfileInput',viewport:[innerWidth,innerHeight],scroll:[card.scrollTop,card.scrollHeight,card.clientHeight],
   rect:[r.x,r.y,r.width,r.height],card:[c.x,c.y,c.width,c.height],centerHit:cover===el||el.contains(cover),occluder:role(cover),
   sticky:cover?getComputedStyle(cover).position:null,wheelPoint:wheel,pointInsideCard:card.contains(over),delta};});
 const sample=async suffix=>{const q=await capturedPair(read,()=>page.screenshot({animations:'allow'}),ms=>page.waitForTimeout(ms),'profile/physical-name-reveal-'+suffix);return {...q.state,png:store(q.raw,'png')};};
 const before=await sample('before');if(!before||!before.pointInsideCard||before.viewport[1]>=500||before.scroll[1]<=before.scroll[2])throw Error('Not a rendered landscape profile scroller');
 const wheels=[];let now=before;
 for(let i=0;i<3&&Math.abs(now.delta)>1;i++){
  const y=now.scroll[0],delta=now.delta,pt=now.wheelPoint;
  await page.mouse.move(...pt);await page.mouse.wheel(0,delta);
  await page.waitForFunction(({y,dir})=>{const e=document.querySelector('#farmProfileCard');return e&&dir*(e.scrollTop-y)>0;},{y,dir:Math.sign(delta)},{timeout:2500});
  await page.waitForTimeout(160);now=await read();wheels.push({at:pt,delta,old:y,new:now.scroll[0]});
 }
 const after=await sample('after');if(!after.centerHit||Math.abs(after.delta)>1||(!before.centerHit&&!wheels.length))throw Error('Real wheel failed to expose the name field: '+JSON.stringify({before,after,wheels}));
 return {key:'#farmProfileInput',method:'real Playwright mouse wheel in the visible scrollable profile card',before,after,wheels};
}
