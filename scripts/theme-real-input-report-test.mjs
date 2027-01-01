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
 const row=(png=a)=>({key:'#action',state:'pointer-active',png,element:{hit:[7,11],active:true,paint:{color:'rgb(1, 2, 3)'}}});
 const side=(label,records,failures=[])=>put('native-input/'+id+'--'+label+'--'+scene+'.json',{records,failures,context:{initialVisible:1,initialKeys:['#action'],initialControls:[{key:'#action',disabled:false,tabIndex:-1}],touchRequested:false,keyboardSteps:3}});
 side('r9',[row()]);side('candidate',[row()]);
 assert.equal(compareNativeDirectory(root).pass,true);
 side('candidate',[row(b)]);assert.equal(compareNativeDirectory(root).pass,false); // actual 1-channel difference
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
   put('native-input/'+id+'--'+label+'--'+scene+'.json',{records:[row()],failures:[],context:{initialVisible:controls.length,initialKeys:controls.map(x=>x.key),initialControls:controls,touchRequested:mode==='touch',keyboardSteps:3}});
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
 console.log('Native-input reporter: exact positive and 12 fail-closed negative cases.');
} finally {fs.rmSync(root,{recursive:true,force:true});}
