import fs from 'node:fs';
const html=fs.readFileSync('index.html','utf8');
const block=html.match(/<style id="farmThemeComponentCoverage">([\s\S]*?)<\/style>/)?.[1]||'';
const required='bg surface text muted border control primary on-primary accent selected disabled-opacity radius shadow'.split(' ');
for(const k of required)if(!block.includes('--theme-'+k+':'))throw Error('Missing token '+k);
for(const m of html.matchAll(/<style[^>]*data-theme-component[^>]*>([\s\S]*?)<\/style>/g)){const css=m[1].replace(/\/\*[\s\S]*?\*\//g,'');if(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?)\(/i.test(css))throw Error('Hardcoded component color');}
console.log('Theme contract OK; visual checks and legacy migration still required');
