// Reopen the real DIRECT /games/index.html as a player would after leaving a standalone game.
// Same r9 bytes, same local assets, deterministic calendar/font/frames. No canvas/graphics masks.
import assert from 'node:assert/strict';import {capturedPair}from './theme-stable-frame.mjs';
import fs from 'node:fs';import path from 'node:path';import {execFileSync}from'node:child_process';import {createHash}from'node:crypto';
import {chromium,firefox}from'playwright';import {PNG}from'pngjs';
const r9='4384ce698b39a03be9e540579737a9d124ddaf5e',origin='http://farm-proof.test',base='/farm-assistant/';
const env=process.env,engine=env.ENGINE||'chromium',out=env.EVIDENCE||'direct-lobby-evidence',views={portrait:[390,844],landscape:[844,390],desktop:[1280,850]};
const themes=['classic','christmas','newyear','garden','minimal','spring'],rows=[],cache=new Map(),errors=[];
const ext={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.json':'application/json'};
const hash=x=>createHash('sha256').update(x).digest('hex');fs.mkdirSync(out,{recursive:true});
function get(side,f){const key=side+':'+f;if(cache.has(key))return cache.get(key);let result=null;try{result=(side==='r9'||env.DIRECT_CONTROL==='r9')?execFileSync('git',['show',r9+':'+f],{maxBuffer:16*1024*1024,stdio:['ignore','pipe','ignore']}):fs.readFileSync(f)}catch{}cache.set(key,result);return result}
const browser=await({chromium,firefox}[engine]).launch({headless:true,...(engine==='chromium'?{args:['--mute-audio','--force-color-profile=srgb'],...(env.USE_FULL_CHROMIUM==='1'?{channel:'chromium'}:{})}:{firefoxUserPrefs:{'media.volume_scale':'0.0'}}),env:{...env,FONTCONFIG_FILE:path.resolve('scripts/test-fonts.conf'),FONTCONFIG_PATH:path.resolve('scripts')}});
async function run(side,theme,mode,view){
 const [width,height]=views[view],context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,locale:'zh-CN',timezoneId:'Asia/Shanghai',serviceWorkers:'block',colorScheme:mode,hasTouch:view!=='desktop',isMobile:engine!=='firefox'&&view!=='desktop'});
 try{
  const events=[],requested=[],blockedMedia=[],missing=[];
  await context.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==origin||!u.pathname.startsWith(base))return r.abort();
   const f=decodeURIComponent(u.pathname).slice(base.length);if(f.includes('..')||/\/audio\/|\.(?:m4a|mp3|wav|ogg|mp4)$/i.test(f)){blockedMedia.push(f);return r.abort()}
   if(!ext[path.extname(f)])return r.abort();requested.push(f);const payload=get(side,f);if(!payload){missing.push(f);return r.fulfill({status:404,body:''})}return r.fulfill({contentType:ext[path.extname(f)],body:payload})});
  await context.addInitScript(({theme,mode})=>{if(window!==top)return;localStorage.setItem('farmDevMode','on');localStorage.setItem('farmDevTheme',theme);localStorage.setItem('farmDisplayMode',mode);let x=1417;Math.random=()=>((x=(Math.imul(x,1664525)+1013904223)>>>0)/4294967296);},{theme,mode});
  const page=await context.newPage();page.on('pageerror',e=>events.push(e.message));await page.clock.setFixedTime(new Date('2026-12-25T04:00:00Z'));
  await page.goto(origin+base+'games/index.html',{waitUntil:'load'});await page.locator('#hub h1').waitFor({state:'visible'});
  await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(x=>x.decode().catch(()=>{})));for(const a of document.getAnimations()){a.pause();a.currentTime=Number.isFinite(a.effect?.getComputedTiming().endTime)?a.effect.getComputedTiming().endTime:400}});
  const prefix=[theme,mode,view].join('-'),states=[];
  for(const [state,selector]of[['entrance','#hub h1'],['cabinet','#cards .tile .record'],['trial','#teaEntry']]){
   const target=page.locator(selector).first();await target.scrollIntoViewIfNeeded();await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))));
   const read=()=>target.evaluate(el=>{const b=el.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2,hit=document.elementFromPoint(x,y),r=document.documentElement,css=getComputedStyle(el),range=document.createRange();if(!((hit&&el.contains(hit))||(hit&&hit.closest('#teaEntry')===el.closest('#teaEntry')&&el.closest('#teaEntry'))))throw Error('Visible test target is occluded: '+el.outerHTML.slice(0,100));range.selectNodeContents(el);return{theme:r.dataset.farmTheme,mode:r.dataset.farmMode,focus:document.activeElement?.id||document.activeElement?.tagName,roles:Object.fromEntries(['bg','card','text','border','muted','control','accent'].map(k=>[k,getComputedStyle(r).getPropertyValue('--hub-'+k).trim()])),textColor:css.color,rootTint:document.querySelector('meta[name="theme-color"]').content,rect:[b.x,b.y,b.width,b.height],scrollY,coverCount:[...document.images].filter(i=>i.complete&&i.naturalWidth>0).length,visibleGlyphWidth:el.matches('h1')?range.getBoundingClientRect().width:null,hit:hit.id||hit.className||hit.tagName,hasRegistry:!!window.FarmThemePalettes}});
   const {raw:png,state:result}=await capturedPair(read,()=>page.screenshot({animations:'allow'}),ms=>page.waitForTimeout(ms),prefix+':'+state);
   assert.equal(result.theme,theme);assert.equal(result.mode,mode);assert.equal(result.hasRegistry,false);if(state==='entrance')assert.ok(result.visibleGlyphWidth>40);
   const p=path.join(out,prefix);fs.mkdirSync(p,{recursive:true});fs.writeFileSync(path.join(p,side+'-'+state+'.png'),png);states.push({state,selector,css:result,sha256:hash(png),png});
  }
  assert.deepEqual(events,[]);assert.deepEqual(blockedMedia,[]);assert.equal(requested.includes('assets/theme/palettes.js'),false);return{states,missing,provenance:side};
 }finally{await context.close()}
}
fs.writeFileSync(path.join(out,'run.json'),JSON.stringify({source:env.GITHUB_SHA||'working-tree',control:env.DIRECT_CONTROL==='r9'?'r9-vs-r9':null,r9,engine,browser:browser.version(),physicalIPhone:false,method:'all pixels; three visible paths in actual standalone lobby; no media; no author catalog fetched by old themes'},null,2));
try{for(const theme of themes)for(const mode of ['light','dark'])for(const view of Object.keys(views)){const cfg=[theme,mode,view].join('-');if(env.CASE&&!new RegExp(env.CASE).test(cfg))continue;
 try{const a=await run('r9',theme,mode,view),b=await run('candidate',theme,mode,view);assert.deepEqual(a.missing,b.missing);for(let i=0;i<a.states.length;i++){const x=a.states[i],y=b.states[i],aa=PNG.sync.read(x.png),bb=PNG.sync.read(y.png);assert.equal(aa.width,bb.width);assert.equal(aa.height,bb.height);let diff=0;for(let j=0;j<aa.data.length;j+=4)if(!aa.data.subarray(j,j+4).equals(bb.data.subarray(j,j+4)))diff++;
 const row={cfg,state:x.state,selector:x.selector,r9:x.sha256,candidate:y.sha256,pixels:diff,styleEqual:JSON.stringify(x.css)===JSON.stringify(y.css),r9Computed:x.css,candidateComputed:y.css,commonMissing:a.missing};rows.push(row);if(diff||!row.styleEqual)errors.push({cfg,state:x.state,diff,fields:Object.keys(x.css).filter(k=>JSON.stringify(x.css[k])!==JSON.stringify(y.css[k]))})}
 console.log(cfg,rows.slice(-3).map(x=>x.state+':'+x.pixels).join(' '))}catch(e){errors.push({cfg,error:e.message});console.error(cfg,e.message)}
 fs.writeFileSync(path.join(out,'matrix.json'),JSON.stringify({source:env.GITHUB_SHA||'working-tree',control:env.DIRECT_CONTROL==='r9'?'r9-vs-r9':null,r9,engine,browser:browser.version(),cases:[...new Set(rows.map(x=>x.cfg))].length,pairedScenes:rows.length,strict:errors.length===0,errors,rows},null,2));
}
}finally{await browser.close()}
if(errors.length){console.error(errors.length+' direct lobby diff/errors; do not release');process.exitCode=1}
