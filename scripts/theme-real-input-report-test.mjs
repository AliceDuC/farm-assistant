// Negative controls for the reporter only; real user-input/browser proofs are generated separately.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {PNG} from 'pngjs';
import {compareNativeDirectory} from './theme-real-input-report.mjs';
const root=fs.mkdtempSync(path.join(os.tmpdir(),'farm-input-reporter-'));
const id='fixture',scene='one',base='4384ce698b39a03be9e540579737a9d124ddaf5e';
const put=(f,d)=>fs.writeFileSync(path.join(root,f),JSON.stringify(d));
try {
 for(const dir of ['native-input','objects'])fs.mkdirSync(path.join(root,dir));
 const image = n => {const p=new PNG({width:4,height:4});p.data.fill(255);p.data[0]=n;
   const v=PNG.sync.write(p),h=createHash('sha256').update(v).digest('hex');
   fs.writeFileSync(path.join(root,'objects',h+'.png'),v);return h;};
 const a=image(25),b=image(26);
 put('index.json',{baseline:base,expected:1,completed:1,summary:[{id,pass:true}],nativeInputScenes:[scene]});
 put(id+'.json',{baseline:base,baselineControl:false});
 const row=(png=a)=>({key:'#action',state:'pointer-active',png,element:{documentSelection:{collapsed:true,text:''},hit:[7,11],active:true,paint:{color:'rgb(1, 2, 3)'}}});
 const side=(label,records,failures=[])=>put('native-input/'+id+'--'+label+'--'+scene+'.json',{records,failures,selectionSetup:[],context:{initialVisible:1,initialKeys:['#action'],initialControls:[{key:'#action',disabled:false,tabIndex:-1}],touchRequested:false,keyboardSteps:3}});
 side('r9',[row()]);side('candidate',[row()]);
 assert.equal(compareNativeDirectory(root).pass,true);
 side('candidate',[row(b)]);assert.equal(compareNativeDirectory(root).pass,false); // actual 1-channel difference
 const sel=row();sel.element.documentSelection={collapsed:false,text:'synthetic fixture text'};side('candidate',[sel]);assert.equal(compareNativeDirectory(root).pass,false);
 const missing=row();delete missing.element.documentSelection;side('candidate',[missing]);assert.equal(compareNativeDirectory(root).pass,false);
 const m=row();m.element.paint.color='rgb(1, 2, 4)';side('candidate',[m]);assert.equal(compareNativeDirectory(root).pass,false);
 const n=row();n.element.active=false;side('candidate',[n]);assert.equal(compareNativeDirectory(root).pass,false);
 side('candidate',[]);assert.equal(compareNativeDirectory(root).pass,false);
 side('candidate',[row()],[['unreachable','#other']]);assert.equal(compareNativeDirectory(root).pass,false);
 side('candidate',[row()]);put('index.json',{expected:2,completed:1,summary:[{id,pass:true}],nativeInputScenes:[scene,'other']});
 assert.equal(compareNativeDirectory(root).pass,false);
 put('index.json',{expected:1,completed:1,summary:[{id,pass:true}],nativeInputScenes:[scene]});
 for(const mode of ['focus','touch','disabled','missing-both-sides']) {
  for(const label of ['r9','candidate']){
   const controls=mode==='missing-both-sides'?[{key:'#action',tabIndex:-1,disabled:false},{key:'#uncaptured',tabIndex:-1,disabled:false}]:
    [{key:'#action',tabIndex:mode==='focus'?0:-1,disabled:mode==='disabled'}];
   put('native-input/'+id+'--'+label+'--'+scene+'.json',{records:[row()],failures:[],selectionSetup:[],context:{initialVisible:controls.length,initialKeys:controls.map(x=>x.key),initialControls:controls,touchRequested:mode==='touch',keyboardSteps:3}});
  }
  assert.equal(compareNativeDirectory(root).pass,false);
 }
 side('r9',[row()]);side('candidate',[row()]);
 put(id+'.json',{baseline:base,baselineControl:false,view:'desktop',nativePixelRatio:1});
 assert.equal(compareNativeDirectory(root).pass,false); // valid but not a full viewport
 put(id+'.json',{baseline:base,baselineControl:false});
 const broken=Buffer.from('89504e470d0a1a0a1234567890abcdef','hex'),badDigest=createHash('sha256').update(broken).digest('hex');
 fs.writeFileSync(path.join(root,'objects',badDigest+'.png'),broken);side('candidate',[row(badDigest)]);
 assert.equal(compareNativeDirectory(root).pass,false); // header alone is not a decodable original screenshot
 // A separate authored-gesture fixture must include the native highlight, the real one-second
 // application refresh, reselect and click-off states, and two independent exact original image sets.
 put('index.json',{baseline:base,expected:1,completed:1,summary:[{id,pass:true}],nativeInputScenes:['calculator'],requireDateSelection:true});
 const neutral={collapsed:true,text:''}, selected={collapsed:false,text:'当前北京时间 12:05',rectangles:[[5,6,19,10]]};
 const drag={label:'当前北京时间 12:05',gesture:[[2,3],[4,5]],verifiedActualAppTicks:1,clear:{before:selected,after:neutral,point:[6,4],beforePNG:b,afterPNG:a},rows:[
  ['neutral',neutral,a],['real-drag',selected,b],['app-one-second-update',neutral,a],['second-real-drag',selected,b],['after-real-click',neutral,a]
 ].map(([label,selection,sha256])=>({label,selection,sha256}))};
 const mk=(side,pr,log=[])=>put('native-input/'+id+'--'+side+'--calculator.json',{context:{initialVisible:1,initialKeys:['#action'],initialControls:[{key:'#action',disabled:false,tabIndex:-1}],touchRequested:false},records:[row()],failures:[],selectionSetup:log,selectionProof:pr});
 mk('r9',drag);mk('candidate',drag);assert.equal(compareNativeDirectory(root).pass,true);
 for(const mut of [p=>{p.verifiedActualAppTicks=0;},p=>{p.rows.pop();},p=>{p.rows[1].selection=neutral;},p=>{p.rows[1].sha256=a;},p=>{delete p.clear.afterPNG;},p=>{p.gesture[0]=[8,2]}]){
  const altered=structuredClone(drag);mut(altered);mk('candidate',altered);assert.equal(compareNativeDirectory(root).pass,false);
 }
 for(const mut of [p=>{delete p.verifiedActualAppTicks},p=>{p.verifiedActualAppTicks='1'},p=>{p.clear.point=[NaN,1]},p=>{p.gesture=[]},p=>{p.clear.before=neutral}]){const altered=structuredClone(drag);mut(altered);mk('r9',altered);mk('candidate',altered);assert.equal(compareNativeDirectory(root).pass,false);}
 mk('r9',drag);mk('candidate',null);assert.equal(compareNativeDirectory(root).pass,false);
 mk('candidate',drag,[{beforeControl:'#action',before:selected,after:neutral,point:[1,1],beforePNG:b,afterPNG:a}]);assert.equal(compareNativeDirectory(root).pass,false);
 // Landscape: reject a missing field on BOTH sources as well as an artificial scroll that never moved.
 put('index.json',{baseline:base,expected:1,completed:1,summary:[{id,pass:true}],nativeInputScenes:['profile']});
 put(id+'.json',{baseline:base,baselineControl:false,view:'landscape',nativePixelRatio:1});
 const targetPng=new PNG({width:844,height:390});targetPng.data.fill(250);const bytes=PNG.sync.write(targetPng),full=createHash('sha256').update(bytes).digest('hex');fs.writeFileSync(path.join(root,'objects',full+'.png'),bytes);
 const reveal={key:'#farmProfileInput',method:'real Playwright mouse wheel in the visible scrollable profile card',before:{centerHit:false,pointInsideCard:true,png:full},after:{centerHit:true,delta:0,png:full},wheels:[{at:[422,195],old:16,new:179,delta:163}]};
 const sc=(label,proof,include=true)=>{const k=include?'#farmProfileInput':'#unrelated',rr=row(full);rr.key=k;put('native-input/'+id+'--'+label+'--profile.json',{context:{initialVisible:1,initialKeys:[k],initialControls:[{key:k,disabled:false,tabIndex:-1}],touchRequested:false},records:[rr],failures:[],selectionSetup:[],scrollReveal:proof?[proof]:[]});};
 sc('r9',reveal);sc('candidate',reveal);assert.equal(compareNativeDirectory(root).pass,true);
 for(const mutate of [x=>{x.wheels=[]},x=>{x.wheels[0].new=x.wheels[0].old},x=>{x.wheels[0].delta=-163},x=>{x.wheels[0].at=[]},x=>{delete x.after.delta},x=>{x.before.png='invalid'},x=>{x.after.centerHit=false},x=>{x.method='pretended'}]){
  const v=structuredClone(reveal);mutate(v);sc('candidate',v);assert.equal(compareNativeDirectory(root).pass,false);
 }
 sc('r9',null);sc('candidate',null);assert.equal(compareNativeDirectory(root).pass,false);
 sc('r9',reveal,false);sc('candidate',reveal,false);assert.equal(compareNativeDirectory(root).pass,false);
 // Self measurements retain BOTH original records but cannot pass the release gate. The exact
 // source, sweep ordinal and revision must match the independently declared tuple.
 put('index.json',{baseline:base,expected:1,completed:1,summary:[{id,pass:true}],nativeInputScenes:[scene]});
 const writeSource=(label,source,captureOrdinal,sourceRevision)=>{side(label,[row()]);const f=path.join(root,'native-input',id+'--'+label+'--'+scene+'.json');const v=JSON.parse(fs.readFileSync(f));v.provenance={source,captureOrdinal,sourceRevision};fs.writeFileSync(f,JSON.stringify(v));};
 put(id+'.json',{baseline:base,candidate:'test',nativeSourceSchema:1,baselineControl:false,sideOrder:['r9','candidate']});writeSource('r9','r9',1,base);writeSource('candidate','candidate',2,'test');assert.equal(compareNativeDirectory(root).pass,true);
 for(const bad of [['r9',2,base],['candidate',1,'test'],['candidate',2,base]]){writeSource('candidate',...bad);assert.equal(compareNativeDirectory(root).pass,false);}
 put(id+'.json',{baseline:base,candidate:'test',nativeSourceSchema:1,baselineControl:true,sideOrder:['r9','r9']});writeSource('r9-self-1','r9',1,base);writeSource('r9-self-2','r9',2,base);const self=compareNativeDirectory(root);assert.equal(self.totals.compared,1);assert.equal(self.pass,false);assert(self.problems.some(x=>x.includes('not independent')));
 fs.unlinkSync(path.join(root,'native-input',id+'--r9-self-2--'+scene+'.json'));assert.equal(compareNativeDirectory(root).totals.compared,0);
 console.log('Native-input reporter: rejects unequal or missing raw screenshots, unnoticed text selections, missing genuine clock tick, incomplete deliberate gestures, and differing cleanup.');
} finally {fs.rmSync(root,{recursive:true,force:true});}
