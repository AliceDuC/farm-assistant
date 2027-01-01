import fs from'node:fs';import os from'node:os';import path from'node:path';import zlib from'node:zlib';import crypto from'node:crypto';import assert from'node:assert/strict';import{PNG}from'pngjs';import{checkOrdinals}from'./theme-ordinal-proof.mjs';
const root=fs.mkdtempSync(path.join(os.tmpdir(),'farm-ordinal-negative-')),a=path.join(root,'a'),b=path.join(root,'b');const base='4384ce698b39a03be9e540579737a9d124ddaf5e';
const put=(dir,name,j)=>fs.writeFileSync(path.join(dir,name),JSON.stringify(j));
try{
 for(const d of[a,b]){fs.mkdirSync(path.join(d,'objects'),{recursive:true});put(d,'index.json',{expected:1,completed:1,summary:[{id:'test'}]})}
 function obj(buf,ext){const h=crypto.createHash('sha256').update(buf).digest('hex');for(const d of[a,b])fs.writeFileSync(path.join(d,'objects',h+ext),buf);return h}
 const pics=[39,40,41].map(n=>{const x=new PNG({width:3,height:3});x.data.fill(255);x.data[1]=n;return obj(PNG.sync.write(x),'.png')});
 const styles=[3,4].map(k=>obj(zlib.gzipSync(Buffer.from(JSON.stringify({nodes:[{key:'#label',b:[0,0,k,4]}]}))),'.json.gz'));
 const row=(pix=pics[0],sty=styles[0])=>({name:'opened-real-dialog',reached:{visible:true,inViewport:true,hit:true},screenshot:pix,computed:sty});
 const names=['alarm-setup','alarm-select','alarm-node-disabled','alarm-node-checked','alarm-edit','alarm-node-time','alarm-selection-toggled','profile-entry-ready','profile','profile-reset','titles-selected','certification-badge','special-title'];
 const samples=r=>names.map((name,i)=>({...i===0?r:row(),name}));
 const doc=(src,one,two)=>({theme:'garden',mode:'dark',view:'landscape',accent:'default',scope:'DEBUG-alarms,profile',browser:'chromium known',nativePixelRatio:1,renderer:'headless',independentRenderer:true,actualHardware:false,fontProof:{family:'stub'},baseline:base,candidate:'example-candidate-sha',baselineControl:true,sideOrder:[src,src],r9:{samples:samples(one),events:[],failures:[]},candidateResult:{samples:samples(two),events:[],failures:[]}});
 const write=(x,y)=>{put(a,'test.json',x);put(b,'test.json',y)};
 let aa=doc('r9',row(pics[0]),row(pics[1])),bb=doc('candidate',row(pics[0]),row(pics[1]));write(aa,bb);const positive=checkOrdinals(a,b);assert(positive.pass);assert.equal(positive.comparisonCount,26);assert.equal(positive.intraSourceVariation,1);
 for(const mut of [x=>x.r9.samples[0].screenshot=pics[2],x=>x.candidateResult.samples[0].screenshot=pics[2],x=>x.r9.samples[0].computed=styles[1],x=>x.candidateResult.samples[0].reached.hit=false,x=>x.r9.failures.push('no actual access')]){
  const c=structuredClone(bb);mut(c);write(aa,c);assert.equal(checkOrdinals(a,b).pass,false);
 }
 for(const mut of[x=>x.sideOrder=['r9','candidate'],x=>x.r9.samples.pop(),x=>x.fontProof.family='different',x=>x.r9.samples[0].screenshot='fake']){
  const c=structuredClone(bb);mut(c);write(aa,c);assert.throws(()=>checkOrdinals(a,b));
 }
 const ax=structuredClone(aa),bx=structuredClone(bb);for(const f of[ax,bx])for(const k of['r9','candidateResult'])f[k].samples.pop();write(ax,bx);assert.throws(()=>checkOrdinals(a,b));
 console.log('Ordinal source calibration: original 1-channel changes at either ordinal, different complete state, hidden/missing scenes, bad provenance and font mismatch are rejected; within-source drift stays visible.');
}finally{fs.rmSync(root,{recursive:true,force:true})}
