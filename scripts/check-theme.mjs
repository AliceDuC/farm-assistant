import fs from 'node:fs';import {createHash} from 'node:crypto';import postcss from 'postcss';import vp from 'postcss-value-parser';import {parse} from 'acorn';import {fileURLToPath} from 'node:url';
const base=new URL('../',import.meta.url),load=p=>fs.readFileSync(new URL(p,base),'utf8');
const src=load('index.html'),schema=JSON.parse(load('scripts/theme-contract.json')),definitions=new Set(),refs=[],errors=[],fixed=[],names=new Set();
const color=/^(?:#(?:[a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})|white|black|red|blue|green|yellow|gold|gray|grey|orange|silver|rebeccapurple)$/i;
const lit=/#(?:[a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})(?![\w-])|\b(?:rgba?|hsla?|oklch|hwb)\(/i;
const defs=[...src.matchAll(/<style\b([^>]*)>([\s\S]*?)<\/style>/g)];
let n=0;for(const [full,attrs,css]of defs){n++;const sheet=postcss.parse(css);const isPalette=attrs.includes('id="farmSemanticPalette"');
 sheet.walkDecls(d=>{if(d.prop.startsWith('--'))definitions.add(d.prop);
 vp(d.value).walk(k=>{if(k.type==='function'&&k.value==='url')return false;
 if(k.type==='function'&&k.value==='var'){let key=k.nodes.find(x=>x.type==='word')?.value; if(key)refs.push([key,d.parent.selector||d.prop]);}
 if(!isPalette&&(k.type==='word'&&color.test(k.value)||k.type==='function'&&/^(rgba?|hsla?|hwb|lab|oklab|lch|oklch)$/i.test(k.value)&&!vp.stringify(k).includes('var(')))errors.push('Unregistered paint in CSS: '+d.prop+' '+(d.parent.selector||'')+' '+vp.stringify(k));});
 if(isPalette&&d.parent.selector===':root'&&d.prop.startsWith('--theme-'))names.add(d.prop.substring(8));
 });}
for(const k of schema.roles)if(!names.has(k))errors.push('Missing role '+k);
const palette=postcss.parse(defs.find(d=>d[1].includes('farmSemanticPalette'))[2]);let adapter=palette.nodes.find(x=>x.selector==='html[data-farm-palette]');for(const p of schema.paints){if(!definitions.has(p.name))errors.push('Undefined paint '+p.name);if(!p.role.startsWith('!')&&!adapter.nodes.some(n=>n.prop===p.name&&n.value===(p.alphaPercent===undefined?'var(--theme-'+p.role+')':'color-mix(in srgb, var(--theme-'+p.role+') '+p.alphaPercent+'%, transparent)')))errors.push('Missing semantic route '+p.name)}
let scripts=0;for(const [_,attrs,js] of src.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)){if(/application\/json/.test(attrs)||!js.trim())continue;scripts++;
 const ast=parse(js,{ecmaVersion:'latest'}),values=[];const visit=o=>{if(!o||typeof o!=='object')return;if(o.type==='Literal'&&typeof o.value==='string')values.push(o.value);if(o.type==='TemplateElement')values.push(o.value.cooked||'');for(const k in o)if(k!=='start'&&k!=='end')Array.isArray(o[k])?o[k].forEach(visit):visit(o[k])};visit(ast);
 for(const v of values){if(/^--[a-z0-9-]+$/i.test(v))definitions.add(v);if(!lit.test(v))continue;const digest=createHash('sha256').update(v).digest('hex');fixed.push(digest);}
}
for(const m of src.matchAll(/\bstyle="([^"]+)"/g)){if(lit.test(m[1]))errors.push('Unregistered inline paint '+m[1].slice(0,65));}
const allowed=JSON.parse(load('scripts/theme-color-exceptions.json'));const freq=(xs)=>xs.reduce((a,k)=>(a[k]=(a[k]||0)+1,a),{});const observed=freq(fixed);
for(const [hash,count]of Object.entries(observed))if(!allowed.scriptPaints[hash]||allowed.scriptPaints[hash].count!==count)errors.push('Unreviewed changed script/SVG paint '+hash.slice(0,12));
for(const [hash,row]of Object.entries(allowed.scriptPaints))if(!observed[hash]||!row.reason)errors.push('Stale/undocumented paint exemption '+hash.slice(0,12));
for(const [key,selector]of refs)if(!definitions.has(key)&&!Object.hasOwn(allowed.dynamicVariables,key))errors.push('Undefined variable '+key+' in '+selector);
const paletteCount=defs.filter(d=>d[1].includes('farmSemanticPalette')).length;if(paletteCount!==1)errors.push('Expected a single semantic palette');
if(src.includes('theme-visual-probe'))errors.push('Test fixture in production HTML');
if(errors.length){console.error([...new Set(errors)].join('\n'));process.exitCode=1;}else console.log('PASS theme contract: '+schema.roles.length+' public roles; '+schema.paints.length+' distinct painted roles; '+n+' style blocks; '+scripts+' parsed scripts. This is not a browser verdict.');
