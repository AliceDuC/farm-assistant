// One clean r9 and candidate browser context per target. Testing focus/press must not perturb later panels.
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
const panels={calculator:'calculator',settings:'settings',profile:'profile','alarm-select':'alarms','notice-manager':'settings','tutorial-dialog':'tutorial'};
const env=process.env, root=path.resolve(env.EVIDENCE||'theme-native-evidence');
const todo=(env.FARM_NATIVE_PANELS||Object.keys(panels).join(',')).split(',').filter(Boolean);
if(!todo.length||new Set(todo).size!==todo.length||todo.some(p=>!Object.hasOwn(panels,p)))throw Error('Missing, repeated or unknown native input panel');
fs.mkdirSync(root,{recursive:true});
const outcomes=[];
for(const panel of todo) {
 const dir=path.join(root,panel);
 const exit=await new Promise((resolve,reject)=>{
   const child=spawn(process.execPath,['scripts/theme-visual-check.mjs'],{stdio:'inherit',
     env:{...env,FARM_NATIVE_INPUT:'1',FARM_NATIVE_SCENES:panel,STAGES:panels[panel],EVIDENCE:dir}});
   child.once('error',reject);child.once('exit',(status,signal)=>resolve(signal?128:status));
 });
 const report=path.join(dir,'native-input-report.json');
 const item=fs.existsSync(report)?JSON.parse(fs.readFileSync(report,'utf8')):null;
 outcomes.push({panel,exit,pass:exit===0&&item?.pass===true,totals:item?.totals||null,problems:item?.problems||['Missing native-input report']});
 fs.writeFileSync(path.join(root,'progress.json'),JSON.stringify({requested:todo,outcomes},null,2));
}
if(outcomes.length!==todo.length||outcomes.some(p=>!p.pass))process.exitCode=1;
