(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const grid = $('matrix'), logo = $('logo'), play = $('play');
  let ink = Islands.opening, cursor = 12, muted = false;
  let session, sound, mixer, drag, brush, touch;
  // Keep a drawing through a trip to the guide, only in this browser tab.
  const bookmark = 'the-islands-you-missed:map';
  document.querySelector('.help').addEventListener('click', () => {
    try { sessionStorage.setItem(bookmark, JSON.stringify([ink, cursor, muted])); }
    catch { /* Storage can be unavailable for a local file. */ }
  });
  const cells = Array.from({length:25}, (_, i) => {
    const cell = document.createElement('button');
    cell.className = 'pixel';
    cell.innerHTML = '<span class="led"></span>';
    cell.setAttribute('aria-label', 'Row ' + (1 + Math.floor(i/5)) + ', column ' + (1 + i%5));
    cell.addEventListener('click', e => {
      if (e.detail === 0) { setMap(ink ^ (1 << i), i); cell.focus(); }
    });
    grid.append(cell);
    return cell;
  });

  function totals() {
    const song = Islands.score(ink, cursor);
    const count = song.reduce((n, part) => n + part.length, 0);
    $('islands').textContent = song.length + (song.length === 1 ? ' island' : ' islands');
    $('notes').textContent = count + (count === 1 ? ' note' : ' notes');
  }
  function draw(dim = ink, front = 0, crest = -1, idle = true, glow = false) {
    cells.forEach((cell, i) => {
      const bit = 1 << i;
      const light = (front & bit) ? (crest === i ? 'crest' : 'wave') :
        (dim & bit) ? (glow ? 'glow' : 'channel') : '';
      cell.className = 'pixel ' + light + (idle && i === cursor ? ' cursor' : '');
      cell.setAttribute('aria-pressed', Boolean(ink & bit));
      cell.tabIndex = i === cursor ? 0 : -1;
    });
  }
  function setMap(map, point = cursor) {
    stop();
    $('notice').hidden = true;
    ink = map;
    cursor = point;
    draw();
    totals();
  }
  function invert() { setMap(ink ^ Islands.all); }
  function reset() { setMap(Islands.opening, 12); }
  function showMessage(text) {
    $('notice').textContent = text;
    $('notice').hidden = false;
  }
  function toggleMute() {
    muted = !muted;
    $('volume').classList.toggle('muted', muted);
    const label = muted ? 'Unmute sound' : 'Mute sound';
    $('volume').setAttribute('aria-label', label);
    $('volume').title = label + ' (M)';
    if (mixer) mixer.gain.setTargetAtTime(muted ? 0 : 0.24, sound.currentTime, .005);
  }

  // Schedule the entire score against the audio clock to avoid timer drift.
  function pluck(t, hz, ms, first, bus) {
    const wave = sound.createOscillator(), env = sound.createGain();
    const end = t + (ms - 24) / 1000;
    wave.type = 'triangle';
    wave.frequency.setValueAtTime(hz + Math.floor(hz/64), t);
    wave.frequency.linearRampToValueAtTime(hz, end);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime((first ? 240 : 185)/255, t+.003);
    env.gain.linearRampToValueAtTime(0, end);
    wave.connect(env).connect(bus);
    wave.start(t);
    wave.stop(end);
  }
  function stop() {
    if (!session) return;
    cancelAnimationFrame(session.frame);
    if (session.bus) session.bus.disconnect();
    session = null;
    play.classList.remove('playing');
    play.querySelector('span').textContent = 'Play';
    draw();
    totals();
  }
  async function listen() {
    if (session) { stop(); return; }
    if (touch) return;
    endBrush();
    $('notice').hidden = true;
    const song = Islands.score(ink, cursor);
    const run = session = {};
    play.classList.add('playing');
    play.querySelector('span').textContent = 'Stop';
    if (song.length) {
      try {
        if (!sound) {
          sound = new (window.AudioContext || window.webkitAudioContext)();
          mixer = sound.createGain();
          mixer.gain.value = muted ? 0 : .24;
          mixer.connect(sound.destination);
        }
        if (sound.state !== 'running') await sound.resume();
        if (session !== run) return;
        run.bus = sound.createGain();
        run.bus.connect(mixer);
      } catch {
        if (session !== run) return;
        showMessage('Sound is unavailable in this browser. You can still watch the ripples.');
      }
    }
    const clock = run.bus ? () => sound.currentTime * 1000 : () => performance.now();
    const start = clock() + 25;
    let at = 0, index = 0;
    const events = [];
    song.forEach((phrase, part) => {
      let trail = 0;
      phrase.forEach(([wave, crest, hz, span], beat) => {
        events.push({at, trail, wave, crest, part, beat});
        if (run.bus) pluck((start+at)/1000, hz, span, beat===0, run.bus);
        trail |= wave;
        at += span;
      });
      events.push({at, trail, wave:0, crest:-1, part});
      at += 255;
    });
    if (!song.length) {
      draw(ink, 0, -1, false, true);
      at = 260;
      showMessage('All water. Erase a light to give an island a voice.');
    }
    function advance() {
      if (session !== run) return;
      const time = clock() - start;
      while (index < events.length && time >= events[index].at) {
        const f = events[index++];
        draw(f.trail, f.wave, f.crest, false, !!f.wave);
        if (f.wave) {
          $('islands').textContent = 'Island ' + (f.part + 1) + ' of ' + song.length;
          $('notes').textContent = 'Note ' + (f.beat + 1) + ' of ' + song[f.part].length;
        }
      }
      if (time >= at) stop();
      else run.frame = requestAnimationFrame(advance);
    }
    advance();
  }
  function paint(i, add) {
    setMap(add ? ink | (1 << i) : ink & ~(1 << i), i);
  }
  function beginBrush() {
    if (brush || touch || drag) return;
    brush = {add: !(ink & (1 << cursor))};
    $('a').classList.add('pressed');
    paint(cursor, brush.add);
  }
  function endBrush() {
    brush = null;
    $('a').classList.remove('pressed');
  }
  function move(key) {
    if (drag || session || touch) return;
    const x = cursor%5, y = Math.floor(cursor/5);
    const dx = (key === 'ArrowRight' && x<4) - (key === 'ArrowLeft' && x>0);
    const dy = (key === 'ArrowDown' && y<4) - (key === 'ArrowUp' && y>0);
    const next = cursor + dx + 5*dy;
    if (brush) paint(next, brush.add);
    else setMap(ink, next);
    if (grid.contains(document.activeElement)) cells[next].focus({preventScroll:true});
  }
  function position(e) {
    const r = grid.getBoundingClientRect();
    const x = Math.floor((e.clientX-r.left)*5/r.width);
    const y = Math.floor((e.clientY-r.top)*5/r.height);
    return x>=0 && x<5 && y>=0 && y<5 ? y*5+x : -1;
  }
  grid.addEventListener('pointerdown', e => {
    if (drag || touch || e.button !== 0) return;
    e.preventDefault();
    const i = position(e);
    if (i<0) return;
    grid.setPointerCapture(e.pointerId);
    drag = {id:e.pointerId, add: brush ? brush.add : !(ink & (1 << i))};
    paint(i, drag.add);
    if (grid.contains(document.activeElement)) cells[i].focus({preventScroll:true});
  });
  grid.addEventListener('pointermove', e => {
    if (drag?.id !== e.pointerId) return;
    const target = position(e);
    if (target<0 || target===cursor) return;
    // Bridge skipped cells on fast strokes one orthogonal step at a time.
    while (cursor !== target) {
      const dx = target%5 - cursor%5, dy = Math.floor(target/5) - Math.floor(cursor/5);
      const step = Math.abs(dx)>=Math.abs(dy) ? Math.sign(dx) : 5*Math.sign(dy);
      paint(cursor + step, drag.add);
    }
  });
  function endDrag(e) { if (drag?.id===e.pointerId) drag = null; }
  for (const event of ['pointerup','pointercancel','lostpointercapture']) grid.addEventListener(event, endDrag);

  function startLogo() {
    if (touch || drag) return;
    endBrush();
    stop();
    touch = {start: performance.now()};
    logo.classList.add('pressed');
    function tide() {
      if (!touch) return;
      const elapsed = performance.now()-touch.start;
      if (elapsed >= 1100) { setMap(0); touch.clear = true; return; }
      if (elapsed >= 300) {
        const rows = 1+Math.floor((elapsed-300)/160);
        draw(ink, Islands.all ^ ((1 << (25-5*rows))-1), -1, false, true);
      }
      touch.frame = requestAnimationFrame(tide);
    }
    tide();
  }
  function endLogo(cancel) {
    if (!touch) return;
    cancelAnimationFrame(touch.frame);
    if (cancel) draw();
    else if (touch.clear || performance.now()-touch.start>=1100) setMap(0);
    else invert();
    logo.classList.remove('pressed');
    touch = null;
  }
  logo.addEventListener('pointerdown', e => {
    if (e.button || touch) return;
    logo.setPointerCapture(e.pointerId);
    startLogo();
  });
  logo.addEventListener('pointerup', () => endLogo(false));
  logo.addEventListener('pointercancel', () => endLogo(true));
  logo.addEventListener('click', e => { if (!e.detail) invert(); });
  $('a').addEventListener('pointerdown', e => {
    if (e.button) return;
    $('a').setPointerCapture(e.pointerId);
    beginBrush();
  });
  $('a').addEventListener('lostpointercapture', endBrush);
  $('a').addEventListener('click', e => { if (!e.detail) { beginBrush(); endBrush(); } });
  for (const el of [grid, logo, $('a')]) el.addEventListener('contextmenu', e => e.preventDefault());
  $('b').addEventListener('click', listen);
  play.addEventListener('click', listen);
  $('volume').addEventListener('click', toggleMute);
  $('reset').addEventListener('click', reset);
  $('invert').addEventListener('click', invert);
  document.addEventListener('installer-open', () => {
    endBrush();
    endLogo(true);
    drag = null;
    stop();
  });
  document.addEventListener('keydown', e => {
    if (document.querySelector('dialog[open]')) return;
    if (e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented) return;
    if (e.key.startsWith('Arrow')) { e.preventDefault(); move(e.key); return; }
    if (e.key === ' ' && e.target.closest('button,a') && !grid.contains(e.target) && e.target.matches(':focus-visible')) return;
    const action = {a:beginBrush, b:listen, ' ':listen, i:invert, r:reset,
      c:() => setMap(0), m:toggleMute, escape:stop}[e.key.toLowerCase()];
    if (!action) return;
    e.preventDefault();
    if (!e.repeat && !touch) action();
  });
  document.addEventListener('keyup', e => { if (e.key.toLowerCase()==='a') endBrush(); });
  window.addEventListener('blur', () => { endBrush(); endLogo(true); drag = null; });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  if (location.hash === '#resume') {
    try {
      const [oldMap, oldCursor, wasMuted] = JSON.parse(sessionStorage.getItem(bookmark) || '[]');
      if (Number.isInteger(oldMap) && oldMap>=0 && oldMap<=Islands.all &&
          Number.isInteger(oldCursor) && oldCursor>=0 && oldCursor<25) {
        ink = oldMap;
        cursor = oldCursor;
        if (wasMuted) toggleMute();
      }
      sessionStorage.removeItem(bookmark);
    } catch { /* Use the opening map. */ }
  }
  draw();
  totals();
})();
