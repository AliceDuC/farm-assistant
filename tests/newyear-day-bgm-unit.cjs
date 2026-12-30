const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const settle = () => new Promise(resolve => setImmediate(resolve));
function setup(privateBuild=true) {
  const requested=[];
  const env = {
    document:{querySelector:()=>privateBuild?{}:null},
    fetch:async (url, options)=>{
      requested.push({url, options});
      return {ok:true,arrayBuffer:async()=>url.endsWith('/lively-town.m4a')?66:111};
    },
    console
  };
  const script = fs.readFileSync(path.resolve(__dirname,'../assets/newyear/day-bgm.js'),'utf8');
  vm.runInNewContext(script,env);
  const api = env.farmNewYearDayBgm;
  const voices=[];
  const master={};
  const ac={
    state:'running',currentTime:10,
    createBufferSource() {
      const node={ connect(g){this.gain=g;}, disconnect(){}, start(at,offset){Object.assign(this,{at,offset});}, stop(){this.stopped=true;} };
      voices.push(node);
      return node;
    },
    createGain() {
      const ramp=[];
      return {gain:{ramp, setValueAtTime(v,t){ramp.push(['set',v,t]);}, linearRampToValueAtTime(v,t){ramp.push(['ramp',v,t]);}}, connect(target){this.target=target;},disconnect(){}};
    },
    decodeAudioData(value) {return Promise.resolve({duration:value});}
  };
  const d={ eligible:true, authorized:true, requests:0 };
  const app=api.mount({eligible:()=>d.eligible, audio:()=>d.authorized?{ac,master}:null,
    unlock:async()=>{d.requests++;d.authorized=true;}});
  return {api,d,app,ac,voices,master,requested};
}
test('business time is inclusive 07:00 and exclusive 17:00 China Standard Time', () => {
  const { api }=setup();
  const times=['2027-01-01T06:59:59.999+08:00','2027-01-01T07:00:00+08:00','2027-01-01T16:59:59.999+08:00','2027-01-01T17:00:00+08:00','2027-01-02T10:00:00+08:00'];
  assert.deepEqual(times.map(x=>api.inWindow(Date.parse(x))),[false,true,true,false,false]);
});
test('buffers alternate with complementary gain ramps into the existing master', async () => {
  const { app,ac,voices,master,requested }=setup();
  app.sync(); await settle();
  assert.equal(voices[0].buffer.duration,66);
  assert.ok(requested.every(x=>x.options.mode==='same-origin' && x.options.cache==='no-store'));
  assert.equal(voices[0].gain.target,master);
  ac.currentTime=74.5; app.sync();
  assert.equal(voices[1].buffer.duration,111);
  assert.ok(voices[1].at<voices[0].at+66);
  assert.equal(voices[1].gain.gain.ramp[0][2],voices[0].gain.gain.ramp[2][2]);
  assert.equal(voices[1].gain.gain.ramp[1][2],voices[0].gain.gain.ramp[3][2]);
  ac.currentTime=76; app.sync();
  ac.currentTime=184; app.sync();
  assert.equal(voices[2].buffer.duration,66);
});
test('every eligibility loss stops both voices and resume uses the retained offset', async () => {
  const { app,d,ac,voices }=setup();
  app.sync(); await settle();
  ac.currentTime=74.5; app.sync();
  ac.currentTime=75; d.eligible=false; app.sync();
  assert.ok(voices[0].stopped && voices[1].stopped);
  app.sync(); assert.equal(voices.length,2);
  d.eligible=true; ac.currentTime=120; app.sync();
  assert.equal(voices[2].buffer.duration,111);
  assert.ok(Math.abs(voices[2].offset-.2)<1e-10);
  d.eligible=false; app.sync();
  assert.equal(voices[2].stopped,true);
  d.eligible=true; d.authorized=false; app.sync();
  assert.equal(d.requests,1);
  app.sync(); assert.equal(voices.length,4);
  app.mute(); d.authorized=false; app.sync();
  assert.equal(voices.length,4);
  assert.equal(voices[3].stopped,true);
});

test('ordinary build never mounts the playlist nor requests private tracks', () => {
  const { app, requested } = setup(false);
  assert.equal(app,null);
  assert.deepEqual(requested,[]);
});
