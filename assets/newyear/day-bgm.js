// Private developer audition. Only a private preview build enables these same-origin sources.
(() => {
  const start = Date.UTC(2026, 11, 31, 23);
  const end = Date.UTC(2027, 0, 1, 9);
  const crossfade = 1.2;
  const level = 0.30;
  const inWindow = time => time >= start && time < end;

  function mount({ eligible, audio, unlock }) {
    if (document.querySelector('meta[name="farm-ny-day-bgm-private"][content="on"]') === null) return null;
    const files = ['lively-town.m4a', 'theme-of-love.m4a'];
    let buffers = [], current = null, next = null;
    let index = 0, offset = 0, armed = false, retry = true, attemptedContext = null;
    function release(voice) {
      if (!voice) return;
      try { voice.node.stop(); } catch {}
      voice.node.disconnect();
      voice.gain.disconnect();
    }
    function pause() {
      if (!current) return;
      const now = current.ac.currentTime;
      const voice = next && now >= next.at ? next : current;
      const pos = voice.offset + Math.max(0, now - voice.at);
      index = pos < buffers[voice.index].duration ? voice.index : 1 - voice.index;
      offset = index === voice.index ? pos : 0;
      release(current);
      release(next);
      current = next = null;
    }
    function load(session) {
      attemptedContext = session.ac;
      void Promise.all(files.map(async name => {
        const response = await fetch('./assets/newyear/audio/' + name, {
          mode: 'same-origin', cache: 'no-store', redirect: 'error'
        });
        if (!response.ok) throw new Error('Local preview audio is unavailable');
        return session.ac.decodeAudioData(await response.arrayBuffer());
      })).then(decoded => {
        if (attemptedContext !== session.ac) return;
        if (!decoded.every(buffer => buffer.duration >= 2)) throw new Error('Invalid audio duration');
        buffers = decoded;
        sync();
      }).catch(error => console.warn('[FarmNYDayBgm]', error));
    }
    function play({ ac, master }, track, at, from, fade) {
      const node = ac.createBufferSource();
      const gain = ac.createGain();
      const buffer = buffers[track];
      const duration = buffer.duration - from;
      const finish = at + duration;
      const fadeOut = Math.min(crossfade, duration / 3);
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(level, at + Math.min(fade, duration / 3));
      gain.gain.setValueAtTime(level, finish - fadeOut);
      gain.gain.linearRampToValueAtTime(0, finish);
      node.buffer = buffer;
      node.connect(gain);
      gain.connect(master);
      node.start(at, from);
      return { ac, node, gain, at, index: track, offset: from, finish, fadeOut };
    }
    function sync() {
      const session = audio();
      if (!eligible()) {
        pause();
        retry = true;
        return;
      }
      if (!session || session.ac.state !== 'running') {
        pause();
        if (armed && retry) {
          retry = false;
          void unlock();
        }
        return;
      }
      armed = true;
      retry = true;
      if (buffers.length !== 2) {
        if (attemptedContext !== session.ac) load(session);
        return;
      }
      if (current && current.ac !== session.ac) pause();
      const now = session.ac.currentTime;
      if (next && now >= current.finish) {
        release(current);
        current = next;
        next = null;
      }
      if (current && now >= current.finish) {
        index = 1 - current.index;
        offset = 0;
        release(current);
        current = null;
      }
      if (!current) current = play(session, index, now, offset, 0.45);
      const switchAt = current.finish - current.fadeOut;
      if (!next && switchAt <= now + 1) {
        const at = Math.max(now, switchAt);
        next = play(session, 1 - current.index, at, 0, Math.max(.08, current.finish - at));
      }
    }
    return { sync, pause, mute: () => { pause(); armed = false; } };
  }
  globalThis.farmNewYearDayBgm = { inWindow, mount };
})();
