// Two independent, identically configured harness invocations: A/A and B/B. Strictly compare BOTH
// corresponding ordinals; never select a closer screenshot. Intra-source instability is reported,
// even when both cross-source ordinals are identical. This supplement cannot override a red gate.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import zlib from 'node:zlib';import {PNG} from 'pngjs';
import {fileURLToPath}from'node:url';
const base='4384ce698b39a03be9e540579737a9d124ddaf5e', json=f=>JSON.parse(fs.readFileSync(f)),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b), digest=v=>crypto.createHash('sha256').update(v).digest('hex');
export function checkOrdinals(aDir,bDir){
 const ai=json(path.join(aDir,'index.json')),bi=json(path.join(bDir,'index.json')),ids=x=>x.summary.map(q=>q.id).sort();
 if(!ai.expected||ai.expected!==bi.expected||ai.completed!==ai.expected||bi.completed!==bi.expected||!same(ids(ai),ids(bi)))throw Error('Source sweeps do not have identical declared coverage');
 const rows=[],issues=[],raws=new Map();
 const object=(dir,h,ext)=>{const key=dir+'/'+h+ext;if(!raws.has(key)){if(!/^[0-9a-f]{64}$/.test(h))throw Error('Missing source evidence digest');const buf=fs.readFileSync(path.join(dir,'objects',h+ext));if(digest(buf)!==h)throw Error('Unverifiable source object '+key);raws.set(key,ext==='.png'?PNG.sync.read(buf):JSON.parse(zlib.gunzipSync(buf)));}return raws.get(key)};
 const pixels=(dir,l,other,r)=>{const x=object(dir,l,'.png'),y=object(other,r,'.png');if(x.width!==y.width||x.height!==y.height)throw Error('Different image dimensions');let changed=0,peak=0;for(let i=0;i<x.data.length;i+=4){let d=0;for(let k=0;k<4;k++)d=Math.max(d,Math.abs(x.data[i+k]-y.data[i+k]));if(d)changed++;peak=Math.max(peak,d)}return {changed,maxChannelDelta:peak}};
 for(const id of ids(ai)){
  const a=json(path.join(aDir,id+'.json')),b=json(path.join(bDir,id+'.json'));
  if(a.baseline!==base||b.baseline!==base||!a.candidate||a.candidate!==b.candidate||!a.baselineControl||!b.baselineControl||!same(a.sideOrder,['r9','r9'])||!same(b.sideOrder,['candidate','candidate']))throw Error('A two-source rather than a true paired self sweep was provided');
  for(const k of ['theme','mode','view','accent','scope','browser','nativePixelRatio','renderer','independentRenderer','actualHardware','fontProof'])if(!same(a[k],b[k]))throw Error('Unmatched test condition '+k);
  const pairs=[a.r9,a.candidateResult,b.r9,b.candidateResult];
  if(pairs.some(q=>q.error||q.events?.length||q.failures?.length||!q.samples?.length))issues.push(id+': failed to reach a required source scene');
  const groups=String(a.scope).replace(/^DEBUG-/,'').split(',').sort().join(',');
  if(groups!=='alarms,profile')throw Error('No independently declared public scene inventory for this ordinal diagnostic');
  const declared=['alarm-setup','alarm-select','alarm-node-disabled','alarm-node-checked',...(a.view==='desktop'?['alarm-checkbox-hover']:[]),'alarm-edit','alarm-node-time','alarm-selection-toggled','profile-entry-ready','profile','profile-reset','titles-selected','certification-badge','special-title'];
  const lists=pairs.map(q=>q.samples.map(s=>s.name));if(!lists.every(l=>same(l,declared)))throw Error('One or more independently required opened alarm/profile scenes is absent');
  if(!lists.every(l=>same(l,lists[0]))||new Set(lists[0]).size!==lists[0].length)throw Error('Missing or duplicate ordinal scene');
  for(let i=0;i<lists[0].length;i++){
   const [a1,a2,b1,b2]=pairs.map(q=>q.samples[i]);for(const x of [a1,a2,b1,b2])if(!x.reached?.visible||!x.reached?.inViewport||!x.reached?.hit)issues.push(id+'/'+x.name+': unproven visible hit');
   const cm=(dir,x,rd,y)=>{const xx=object(dir,x.computed,'.json.gz'),yy=object(rd,y.computed,'.json.gz');return Object.keys({...xx,...yy}).filter(k=>!same(xx[k],yy[k]))};
   const sameOrd1=pixels(aDir,a1.screenshot,bDir,b1.screenshot),sameOrd2=pixels(aDir,a2.screenshot,bDir,b2.screenshot);
   const css1=cm(aDir,a1,bDir,b1),css2=cm(aDir,a2,bDir,b2);
   const intraA=pixels(aDir,a1.screenshot,aDir,a2.screenshot),intraB=pixels(bDir,b1.screenshot,bDir,b2.screenshot);
   const pass=!sameOrd1.changed&&!sameOrd2.changed&&!css1.length&&!css2.length;
   rows.push({id,scene:a1.name,pass,sameOrd1,sameOrd2,css1,css2,intraA,intraB,originals:[a1.screenshot,a2.screenshot,b1.screenshot,b2.screenshot]});
   if(!pass)issues.push(id+'/'+a1.name+': original pixels or full recorded state differ at a matched capture ordinal');
  }
 }
 return {rule:'Strict independent A/A and B/B sweeps. All two cross-source comparisons required. Intra-source deviations retained. Supplemental evidence only.',pass:!issues.length&&rows.length>0,comparisonCount:rows.length*2,intraSourceVariation:rows.filter(q=>q.intraA.changed||q.intraB.changed).length,issues,rows};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [aa,bb,out]=process.argv.slice(2);const r=checkOrdinals(aa,bb);fs.writeFileSync(out,JSON.stringify(r,null,2));console.log('Strict matched captures:',r.comparisonCount,'intra-source variable scenes:',r.intraSourceVariation,'unresolved:',r.issues);if(!r.pass)process.exitCode=1;
}
