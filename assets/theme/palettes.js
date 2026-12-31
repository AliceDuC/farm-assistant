// Shared, synchronous, same-origin palette catalog and typed registry for both app and installation guide.
(function prepareThemeRegistry(keys,templates){
 const core=['bg','surface','text','muted','border','control','primary','on-primary','accent'];
 const inherits={raised:'surface',inset:'control',divider:'border',selected:'control','selected-text':'accent',output:'accent',link:'accent',focus:'accent','control-track':'border','control-thumb':'surface','chart-warm':'primary','chart-cool':'accent','edit-surface':'control','edit-text':'text','edit-border':'border','tutorial-mark':'accent'};
 const constants={'bg-image':'none','surface-image':'none','primary-image':'none',overlay:'rgba(0,0,0,.5)','shadow-color':'rgba(0,0,0,.18)',radius:'20px','radius-scale':'1',shadow:'0 8px 40px var(--theme-shadow-color)','disabled-opacity':'.45'};
 const reserved=new Set(['classic','christmas','newyear','garden','minimal','spring']);
 const data=new Map();let active=null;
 function palette(raw){
  if(!raw||core.some(k=>!Object.hasOwn(raw,k)))throw Error('Theme is missing required semantic roles: '+core.filter(k=>!(raw&&Object.hasOwn(raw,k))).join(', '));
  if(Object.keys(raw).some(k=>!keys.includes(k)))throw Error('Unrecognized theme role');
  const out=Object.create(null),expanded=Object.create(null);
  function valid(k,v){return k.endsWith('-image')?(v==='none'||/^(?:repeating-)?(?:linear|radial|conic)-gradient\(/i.test(v)&&!/(?:url|image-set|cross-fade|paint|element|image)\(/i.test(v)&&CSS.supports('background-image',v)):k==='radius'?CSS.supports('border-radius',v):k==='shadow'?CSS.supports('box-shadow',v):['radius-scale','disabled-opacity'].includes(k)?/^\d*(?:\.\d+)?$/.test(v)&&v!==''&&Number(v)>=0&&(k!=='disabled-opacity'||Number(v)<=1):CSS.supports('color',v)}
  for(const k of keys){const v=raw[k]??raw[inherits[k]]??constants[k];
   if(typeof v!=='string'||!v.trim()||/[;{}<>]/.test(v)||!v.toLowerCase().includes('var(')&&!valid(k,v))throw Error('Invalid CSS value for '+k);out[k]=v;
  }
  // CSS.supports(var(...)) alone cannot tell a real color from a reference to a gradient.
  // Resolve known semantic references (including nested functional fallbacks), reject
  // cycles, then type-check the complete value. No DOM or remote resource is instantiated.
  // The CSS dependency graph also includes references occurring inside an unused fallback.
  const complete=new Set(),path=new Set();function checkAllEdges(k){if(complete.has(k))return;if(path.has(k))throw Error('Circular palette reference (including fallback): '+k);path.add(k);
   for(const m of out[k].matchAll(/var\(\s*(--[\w-]+)/gi)){const dst=m[1].startsWith('--theme-')?m[1].slice(8):'';if(!Object.hasOwn(out,dst))throw Error('Unknown palette reference '+m[1]);checkAllEdges(dst)}path.delete(k);complete.add(k)}
  keys.forEach(checkAllEdges);const pending=new Set();function resolve(k){
   if(Object.hasOwn(expanded,k))return expanded[k];if(pending.has(k))throw Error('Circular palette role: '+k);pending.add(k);
   let value=out[k],result='',pos=0;for(;;){const start=value.toLowerCase().indexOf('var(',pos);if(start<0){result+=value.slice(pos);break}
    result+=value.slice(pos,start);let depth=1,end=start+4;for(;end<value.length&&depth;end++){if(value[end]==='(')depth++;else if(value[end]===')')depth--}
    if(depth)throw Error('Unclosed palette reference '+k);const inside=value.slice(start+4,end-1),name=/^\s*(--[\w-]+)\s*(?:,|$)/.exec(inside)?.[1],dest=name?.startsWith('--theme-')?name.slice(8):'';
    if(!Object.hasOwn(out,dest))throw Error('Unknown palette reference '+(name||inside));result+=resolve(dest);pos=end;
   }pending.delete(k);if(!valid(k,result))throw Error('Incompatible resolved CSS type for '+k);expanded[k]=result;return result;
  }
  keys.forEach(resolve);return Object.freeze(out);
 }
 function register(id,definition){
  if(!/^[a-z][a-z0-9-]{0,48}$/.test(id)||reserved.has(id)||data.has(id)||!definition||typeof definition.label!=='string')throw Error('Invalid/duplicate theme registration');
  data.set(id,Object.freeze({label:definition.label,light:palette(definition.light),dark:palette(definition.dark)}));
  document.dispatchEvent(new CustomEvent('farmPaletteRegistered',{detail:id}));return id;
 }
 function apply(id,mode){
  const root=document.documentElement,found=data.get(id),state=found?id+'-'+mode:null;
  if(state===active)return !!found;
  if(!found){for(const k of keys)root.style.removeProperty('--theme-'+k);root.removeAttribute('data-farm-palette')}
  else {for(const [k,v]of Object.entries(found[mode]))root.style.setProperty('--theme-'+k,v);root.setAttribute('data-farm-palette',id)}
  active=state;return !!found;
 }
 Object.defineProperty(window,'FarmThemePalettes',{value:Object.freeze({register,apply,has:id=>data.has(id),list:()=>[...data].map(([id,x])=>({id,label:x.label})),snapshot:id=>data.get(id)||null,forTutorial:()=>'('+prepareThemeRegistry.toString()+')('+JSON.stringify(keys)+',{});'})});
 for(const [id,definition]of Object.entries(templates))register(id,definition);
})(["bg","surface","raised","inset","control","text","muted","border","divider","accent","primary","on-primary","selected","selected-text","output","link","focus","overlay","shadow-color","control-track","control-thumb","chart-warm","chart-cool","edit-surface","edit-text","edit-border","tutorial-mark","radius","radius-scale","shadow","disabled-opacity","bg-image","surface-image","primary-image"],Object.freeze(/* farm-palette-catalog */{}));
