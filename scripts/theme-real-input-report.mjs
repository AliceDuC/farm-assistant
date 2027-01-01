// Independent exact checks. A missing screenshot, control, side, action, scene, or source file is NOT a pass.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {PNG} from 'pngjs';
const hash = b => createHash('sha256').update(b).digest('hex');
const get = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const allowed = new Set(['keyboard-focus','pointer-active','disabled','touch-held']);
export function compareNativeDirectory(dir) {
  const idx = get(path.join(dir, 'index.json')), requested = idx.nativeInputScenes || [];
  if (!requested.length || !idx.expected || !idx.summary?.length) throw Error('No independently declared native-input scenarios');
  const totals = {cases: idx.summary.length, scenes: 0, compared: 0, identical: 0, unavailable: 0, images: 0};
  const problems = [], rows = [], verified = new Map(), provenances = new Set();
  if (idx.completed !== idx.expected || idx.summary.length !== idx.expected) problems.push('Missing whole test configuration');
  const png = (id,expected) => {
    if (!/^[0-9a-f]{64}$/.test(id)) throw Error('Missing image digest');
    if (!verified.has(id)) {
      const bytes = fs.readFileSync(path.join(dir,'objects',id+'.png'));
      if (bytes.subarray(0,8).toString('hex') !== '89504e470d0a1a0a' || hash(bytes)!==id)
        throw Error('Missing or altered unmodified PNG: '+id);
      const parsed=PNG.sync.read(bytes);
      if(!parsed.width||!parsed.height)throw Error('Invalid image dimensions');
      verified.set(id,[parsed.width,parsed.height]);
    }
    if(expected&&JSON.stringify(expected)!==JSON.stringify(verified.get(id)))throw Error('Original screenshot dimensions do not match the viewport: '+id);
  };
  for (const summary of idx.summary) {
    const c = get(path.join(dir, summary.id + '.json'));
    const v={portrait:[390,844],landscape:[844,390],desktop:[1280,850]}[c.view];
    const expected=v?.map(i=>i*(c.nativePixelRatio||1));
    if(c.candidate)provenances.add(c.candidate);
    if (c.baseline!=='4384ce698b39a03be9e540579737a9d124ddaf5e' || c.baselineControl) problems.push(summary.id+': not independent r9 vs candidate');
    if (!summary.pass) problems.push(summary.id+': separate whole-screen scene comparison did not pass');
    for (const scene of requested) {
      const record = {id: summary.id, scene, states:[], unavailable:[]}; rows.push(record);
      try {
        const contexts=[];
        const maps = ['r9','candidate'].map(side => {
          const j = get(path.join(dir,'native-input',summary.id+'--'+side+'--'+scene+'.json'));
          if(!j.context?.initialVisible || !j.context?.initialKeys?.length || j.context.initialKeys.length!==j.context.initialVisible ||
            !Array.isArray(j.context.initialControls) || JSON.stringify(j.context.initialControls.map(e=>e.key))!==JSON.stringify(j.context.initialKeys) ||
            typeof j.context.touchRequested!=='boolean') throw Error('No verified initial control inventory on '+side);
          contexts.push(j.context);
          const map = new Map();
          for (const fail of j.failures || []) {record.unavailable.push({side, detail:fail}); totals.unavailable++;}
          if (!j.records?.length) throw Error('No real states on '+side);
          for (const z of j.records) {
            const k = z.state+'\n'+z.key;
            if (!allowed.has(z.state) || !z.key || map.has(k)) throw Error('Unknown or duplicate state '+k);
            if (!z.element?.hit || (z.state==='pointer-active'&&!z.element.active) ||
                (z.state==='keyboard-focus'&&(!z.element.focused||!z.element.focusVisible)) ||
                (z.state==='touch-held'&&(!z.contact?.trusted||z.contact.type!=='touch'||!z.contact.hit)) ||
                (z.state==='disabled'&&!z.element.disabled)) throw Error('Native state proof absent: '+k);
            png(z.png,expected);map.set(k,z);
          }
          for(const k of j.context.initialControls) {
            const possible=[k.disabled?'disabled':'pointer-active'];
            if(!k.disabled && j.context.touchRequested) possible.push('touch-held');
            // Div-based wheel choices deliberately have no tab stop. Disabled controls do not accept focus.
            if(!k.disabled && k.tabIndex>=0) possible.push('keyboard-focus');
            for(const state of possible) if(!map.has(state+'\n'+k.key)) throw Error('Reachable initial state missing from '+side+': '+state+' '+k.key);
          }
          return map;
        });
        totals.scenes++;
        if (JSON.stringify(contexts[0])!==JSON.stringify(contexts[1])) problems.push(summary.id+'/'+scene+': different reached control inventory/tab cycle');
        if (record.unavailable.length) problems.push(summary.id+'/'+scene+': unreached real controls');
        for (const k of new Set([...maps[0].keys(),...maps[1].keys()])) {
          const a=maps[0].get(k), b=maps[1].get(k);
          const both=!!a&&!!b, samePaint=both&&a.png===b.png;
          const sameState=both&&JSON.stringify(a.element)===JSON.stringify(b.element)&&JSON.stringify(a.contact)===JSON.stringify(b.contact);
          const ok=both&&samePaint&&sameState;
          record.states.push({key:(a||b).key,state:(a||b).state,r9:a?.png||null,candidate:b?.png||null,samePaint,sameState});
          if (both) totals.compared++;
          if (ok) totals.identical++; else problems.push(summary.id+'/'+scene+': differing or missing '+k.replace('\n',' '));
        }
      } catch (e) {problems.push(summary.id+'/'+scene+': '+e.message);}
    }
  }
  totals.images=verified.size;
  if(provenances.size>1)problems.push('Mixed candidate revisions');
  const report={pass:!problems.length&&totals.compared>0, totals, source:idx.baseline, candidate:[...provenances][0]||null, actualHardware:false,
    rule:'Preserve each initially visible control. Require trusted touch contact when requested, real pointer-down, applicable keyboard Tab focus, and genuine disabled nodes. Identical original viewport PNG and measured state; no forced pseudo classes, masks or fuzzy comparison.',problems,rows};
  fs.writeFileSync(path.join(dir,'native-input-report.json'),JSON.stringify(report,null,2));
  return report;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const r=compareNativeDirectory(path.resolve(process.argv[2]||'theme-input-evidence'));
 console.log(JSON.stringify(r.totals)); if(!r.pass)process.exitCode=1;
}
