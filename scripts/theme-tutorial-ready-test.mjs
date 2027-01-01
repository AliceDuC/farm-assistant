import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
import {waitForGuidePlanner} from './theme-tutorial-ready.mjs';
const name=process.env.ENGINE||'chromium',engine={chromium,webkit}[name];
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
 console.log(name+': '+passed+'/4 real nested-document fixtures; parent duplicate, hidden and unmarked cases did not pass; trusted toggle and already visible form passed.');
}finally{await b.close()}
