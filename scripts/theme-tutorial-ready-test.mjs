import assert from 'node:assert/strict';
import {chromium,firefox,webkit} from 'playwright';
import {waitForGuidePlanner,observeGuideProtocol} from './theme-tutorial-ready.mjs';
const name=process.env.ENGINE||'chromium',engine={chromium,firefox,webkit}[name];
if(!engine)throw Error('Unsupported tutorial readiness test engine');
const b=await engine.launch({headless:true,...(process.env.BROWSER_BIN?{executablePath:process.env.BROWSER_BIN}:{}),...(name==='chromium'&&process.env.USE_FULL_CHROMIUM==='1'?{channel:'chromium'}:{})});
let passed=0;
try{
 const page=await b.newPage({viewport:{width:500,height:700}});
 const boot=async html=>{
  await page.setContent('<html data-farm-tutorial="on"><body><select id="pc"><option>Parent must never count</option></select><iframe sandbox="allow-scripts" class="guideNative" style="width:390px;height:420px"></iframe></body></html>');
  await page.locator('iframe').evaluate((f,src)=>{f.srcdoc=src},html);
 };
 await boot('<html data-farm-tutorial="on"><body><select id="pc" hidden><option>hidden</option></select></body></html>');
 await assert.rejects(waitForGuidePlanner(page,{timeout:550}),/No rendered/);passed++;
 await boot('<html><body><select id="pc"><option>wrong document</option></select></body></html>');
 await assert.rejects(waitForGuidePlanner(page,{timeout:550}),/No rendered/);passed++;
 await boot('<html data-farm-tutorial="on"><body><section id="farmPlanInputs"><button class="farmFoldToggle" aria-expanded="false" onclick="document.body.dataset.trusted=event.isTrusted;this.setAttribute(\'aria-expanded\',\'true\');document.getElementById(\'pc\').hidden=false">展开</button><select id="pc" hidden><option>作物</option></select></section></body></html>');
 const f=await waitForGuidePlanner(page,{timeout:4000});assert.notEqual(f,page.mainFrame());assert.equal(await f.evaluate(()=>document.body.dataset.trusted),'true');assert.equal(await f.locator('#pc').isVisible(),true);passed++;
 await boot('<html data-farm-tutorial="on"><body><section id="farmPlanInputs"><select id="pc"><option>shown</option></select></section></body></html>');
 const open=await waitForGuidePlanner(page,{timeout:4000});assert.notEqual(open,page.mainFrame());assert.equal(await open.locator('#pc').isVisible(),true);passed++;
 // An independently visible sibling with the same marking and picker is not the current guide.
 await boot('<html data-farm-tutorial="on"><body><select id="pc" hidden></select></body></html>');
 await page.locator('body').evaluate(el=>{const other=document.createElement('iframe');other.className='wrong-Practice';other.srcdoc='<html data-farm-tutorial="on"><body><select id="pc"><option>decoy</option></select></body></html>';el.append(other)});
 await assert.rejects(waitForGuidePlanner(page,{timeout:750}),/No rendered/);passed++;
 // A current sandbox can be replaced while the tutorial is opening. Accept only the new displayed
 // frame (same CSS selector), and require its actual picker text to identify its document.
 await boot('<html data-farm-tutorial="on"><body><select id="pc" hidden><option>old</option></select></body></html>');
 await page.locator('iframe.guideNative').evaluate(el=>{setTimeout(()=>{const f=document.createElement('iframe');f.className='guideNative';f.setAttribute('sandbox','allow-scripts');f.style.cssText=el.style.cssText;f.srcdoc='<html data-farm-tutorial="on"><body><select id="pc"><option>replacement</option></select></body></html>';el.replaceWith(f)},110)});
 const replacement=await waitForGuidePlanner(page,{timeout:4000});assert.equal(await replacement.locator('#pc option').textContent(),'replacement');passed++;
 // A marked, visible child is insufficient when its actual owner element is hidden.
 await boot('<html data-farm-tutorial="on"><body><select id="pc"><option>not painted</option></select></body></html>');
 await page.locator('iframe.guideNative').evaluate(f=>f.hidden=true);await assert.rejects(waitForGuidePlanner(page,{timeout:550}),/No rendered/);passed++;
 await boot('<html data-farm-tutorial="on"><body><select id="pc"><option>parsed, not ready</option></select></body></html>');
 await observeGuideProtocol(page);await page.evaluate(()=>window.postMessage({ready:true,token:'decoy'},'*'));await assert.rejects(waitForGuidePlanner(page,{timeout:550}),/No rendered/);passed++;
 const guide=page.frames().find(f=>f!==page.mainFrame());await guide.evaluate(()=>parent.postMessage({ready:true,token:'fixture'},'*'));
 const reported=await waitForGuidePlanner(page,{timeout:2000});assert.equal(reported,guide);passed++;
 // Same iframe re-navigation must not reuse the certificate of its previous document, even when
 // its persistent WindowProxy and the parent's selector have not changed.
 await page.locator('iframe.guideNative').evaluate(el=>{el.srcdoc='<html data-farm-tutorial="on"><body><select id="pc"><option>different unready source</option></select></body></html>'});
 await assert.rejects(waitForGuidePlanner(page,{timeout:600}),/No rendered/);passed++;
 // Native boot styling can finish only when the application does so: a permanently hidden,
 // ready-signalled body must remain a failure after the bounded boot phase expires.
 await boot('<html class="farmBooting" data-farm-tutorial="on"><style>body{visibility:hidden}</style><body><select id="pc"><option>hidden after ready</option></select></body></html>');
 await observeGuideProtocol(page);const stalled=page.frames().find(f=>f!==page.mainFrame());await stalled.evaluate(()=>parent.postMessage({ready:true,token:'fixture'},'*'));await assert.rejects(waitForGuidePlanner(page,{timeout:450}),/No rendered/);passed++;
 console.log(name+': '+passed+'/11 real nested-document fixtures; parent duplicate, hidden and unmarked cases did not pass; trusted toggle and already visible form passed.');
}finally{await b.close()}
