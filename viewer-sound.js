/* Recorded CC0 effects from the original viewer. See audio/SOURCES.md. */
(() => {
  'use strict';
  if (typeof Audio === 'undefined') return;
  let enabled = true, lastZoom = -Infinity, moveTimer, heartTimer;
  try { enabled = localStorage.getItem('progress-viewer-sound') !== 'off'; } catch (_) {}
  const files = {click:'audio/click.wav', heart:'audio/heartbeat.ogg',
    focus:'audio/camera_focus.ogg', gear:'audio/gear_loop.mp3'};
  const tracks = {};
  const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
  function track(name,loop=false) {
    if (!tracks[name]) {
      const a = new Audio(files[name] || files.gear);
      a.preload = 'auto'; a.loop = loop; tracks[name] = a;
    }
    return tracks[name];
  }
  function play(a) { const p=a.play(); if(p && p.catch)p.catch(()=>{}); }
  function stop(a) { if(a) { a.pause(); try { a.currentTime=0; } catch (_) {} } }
  function cue(name,rate=1,volume=.13) {
    if (!enabled) return;
    const a=track(name); stop(a); a.playbackRate=rate; a.volume=volume; play(a);
  }
  function stopMove() { clearTimeout(moveTimer); stop(tracks.move); }
  function move(speed) {
    if (!enabled || speed<5) { stopMove(); return; }
    const a=track('move',true);
    if (!a.src || !a.src.endsWith('gear_loop.mp3')) a.src=files.gear;
    a.playbackRate=clamp(speed/650,.55,2);
    a.volume=clamp(speed/500,.08,1)*.13;
    if(a.paused) play(a);
    clearTimeout(moveTimer); moveTimer=setTimeout(stopMove,85);
  }
  function zoom(inward) {
    if (!enabled) return;
    const now=performance.now(); if(now-lastZoom<90)return; lastZoom=now;
    cue('focus',inward?1.08:.86,.13);
    const a=track('zoomGear'); if(!a.src || !a.src.endsWith('gear_loop.mp3'))a.src=files.gear;
    a.playbackRate=inward?1.4:.95; a.volume=.045;
    try { a.currentTime=0; } catch (_) {} play(a);
    clearTimeout(heartTimer); heartTimer=setTimeout(()=>stop(a),220);
  }
  let heartbeatTimer;
  function heartbeat() { cue('heart',1,.22); clearTimeout(heartbeatTimer);
    heartbeatTimer=setTimeout(()=>stop(tracks.heart),1000); }
  function halt() { stopMove(); clearTimeout(heartTimer); clearTimeout(heartbeatTimer);
    Object.values(tracks).forEach(stop); }
  function setEnabled(value) {
    enabled=!!value; if(!enabled)halt();
    try { localStorage.setItem('progress-viewer-sound',enabled?'on':'off'); } catch (_) {}
    return enabled;
  }
  window.ViewerSound={get enabled(){return enabled;},setEnabled,click:()=>cue('click'),
    heartbeat,zoom,move,stopMove,halt};
  const toggle=document.querySelector('#sound-toggle');
  function updateToggle(){if(toggle){toggle.textContent=enabled?'Som ligado':'Som desligado';toggle.setAttribute('aria-pressed',String(enabled));}}
  if(toggle)toggle.addEventListener('click',()=>{setEnabled(!enabled);updateToggle();});
  updateToggle();
  document.addEventListener('click',e=>{
    if(e.target.closest('button, a') && !e.target.closest('.node, #sound-toggle'))cue('click');
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden)halt();});
  window.addEventListener('pagehide',halt);
})();
