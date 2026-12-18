// Sons sintetizados com Web Audio: nenhum arquivo, nenhum custo.
let ctx = null;
let master = null;
let noiseBuf = null;
let muted = false;
let seed = 7;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.45;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp).connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume();
}

export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.45; }
export function isMuted() { return muted; }

function env(g, t, a, peak, dur) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}

function noise({ dur = 0.3, vol = 0.5, type = 'bandpass', f0 = 1000, f1 = f0, q = 1, attack = 0.005, delay = 0 }) {
  const t = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.playbackRate.value = 0.9 + rnd() * 0.2;
  const filt = ctx.createBiquadFilter();
  filt.type = type;
  filt.Q.value = q;
  filt.frequency.setValueAtTime(f0, t);
  filt.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ctx.createGain();
  env(g, t, attack, vol, dur);
  src.connect(filt).connect(g).connect(master);
  src.start(t, rnd() * 0.5);
  src.stop(t + dur + 0.05);
}

function tone({ dur = 0.2, vol = 0.3, type = 'sine', f0 = 440, f1 = f0, attack = 0.005, delay = 0 }) {
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  o.type = type;
  const pv = 1 + (rnd() - 0.5) * 0.08; // variação de tom para não repetir igual
  o.frequency.setValueAtTime(f0 * pv, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1 * pv), t + dur);
  const g = ctx.createGain();
  env(g, t, attack, vol, dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.05);
}

const SFX = {
  fireball: () => { noise({ dur: 0.25, vol: 0.35, f0: 1400, f1: 500, q: 0.8 }); tone({ dur: 0.12, vol: 0.12, type: 'triangle', f0: 220, f1: 90 }); },
  flamecone: () => { noise({ dur: 0.55, vol: 0.5, type: 'lowpass', f0: 3000, f1: 400, q: 0.5, attack: 0.02 }); },
  firenova: () => { noise({ dur: 0.9, vol: 0.7, type: 'lowpass', f0: 2500, f1: 120, q: 0.7 }); tone({ dur: 0.6, vol: 0.4, f0: 120, f1: 40 }); },
  waterbolt: () => { noise({ dur: 0.18, vol: 0.25, f0: 2400, f1: 700, q: 2 }); tone({ dur: 0.1, vol: 0.12, f0: 900, f1: 1500 }); },
  iceshard: () => { tone({ dur: 0.15, vol: 0.14, type: 'triangle', f0: 2200, f1: 1400 }); tone({ dur: 0.2, vol: 0.08, f0: 3300, f1: 2600, delay: 0.03 }); },
  tidalwave: () => { noise({ dur: 1.1, vol: 0.55, type: 'lowpass', f0: 600, f1: 2200, q: 0.6, attack: 0.15 }); },
  rock: () => { tone({ dur: 0.18, vol: 0.3, type: 'triangle', f0: 140, f1: 60 }); noise({ dur: 0.12, vol: 0.2, type: 'lowpass', f0: 900, f1: 200 }); },
  stonewall: () => { noise({ dur: 0.6, vol: 0.55, type: 'lowpass', f0: 500, f1: 80, q: 0.8 }); tone({ dur: 0.4, vol: 0.35, f0: 90, f1: 40 }); },
  quake: () => { noise({ dur: 1.2, vol: 0.8, type: 'lowpass', f0: 300, f1: 50, q: 1, attack: 0.02 }); tone({ dur: 0.9, vol: 0.5, f0: 70, f1: 30 }); },
  airblade: () => { noise({ dur: 0.16, vol: 0.3, f0: 4000, f1: 1500, q: 3 }); },
  gust: () => { noise({ dur: 0.5, vol: 0.5, f0: 2500, f1: 500, q: 1.2, attack: 0.03 }); },
  tornado: () => { noise({ dur: 1.0, vol: 0.4, f0: 600, f1: 1800, q: 4, attack: 0.1 }); },
  cast: () => { tone({ dur: 0.3, vol: 0.08, type: 'sine', f0: 300, f1: 700, attack: 0.05 }); },
  hit: () => { tone({ dur: 0.12, vol: 0.4, type: 'triangle', f0: 180, f1: 60 }); noise({ dur: 0.08, vol: 0.35, type: 'highpass', f0: 2500, f1: 1500 }); },
  heavyhit: () => { tone({ dur: 0.25, vol: 0.6, type: 'triangle', f0: 140, f1: 35 }); noise({ dur: 0.2, vol: 0.5, type: 'lowpass', f0: 2000, f1: 200 }); },
  dash: () => { noise({ dur: 0.2, vol: 0.3, f0: 800, f1: 3000, q: 2 }); },
  dodge: () => { tone({ dur: 0.12, vol: 0.12, f0: 1200, f1: 1800 }); },
  clash: () => { noise({ dur: 0.15, vol: 0.3, type: 'highpass', f0: 3000, f1: 2000 }); tone({ dur: 0.1, vol: 0.15, type: 'square', f0: 600, f1: 300 }); },
  heal: () => { [523, 659, 784].forEach((f, i) => tone({ dur: 0.25, vol: 0.12, f0: f, delay: i * 0.07 })); },
  ko: () => { tone({ dur: 1.2, vol: 0.6, f0: 160, f1: 30 }); noise({ dur: 1.2, vol: 0.6, type: 'lowpass', f0: 3000, f1: 60 }); },
  count: () => { tone({ dur: 0.15, vol: 0.2, type: 'square', f0: 660 }); },
  fight: () => { [392, 523, 784].forEach((f, i) => tone({ dur: 0.9, vol: 0.18, type: 'triangle', f0: f, delay: i * 0.04 })); },
  win: () => { [523, 659, 784, 1046].forEach((f, i) => tone({ dur: 0.5, vol: 0.18, type: 'triangle', f0: f, delay: i * 0.12 })); },
  lose: () => { [392, 330, 262].forEach((f, i) => tone({ dur: 0.6, vol: 0.18, type: 'triangle', f0: f, delay: i * 0.18 })); },
  ui: () => { tone({ dur: 0.06, vol: 0.1, type: 'square', f0: 880, f1: 990 }); },
  wallBreak: () => { noise({ dur: 0.5, vol: 0.35, type: 'lowpass', f0: 800, f1: 100 }); },
};

export function sfx(name) {
  if (!ctx || muted || !SFX[name]) return;
  try { SFX[name](); } catch { /* ignora */ }
}

let tune, beat=0, song=-1;
const scales=[[0,3,7,10,12,10,7,3],[0,1,7,3,0,8,7,1],[0,7,14,10,3,12,10,7],[0,4,7,11,14,11,7,4]];
export function music(arena){
  if(arena===song)return;
  clearInterval(tune);song=arena;beat=0;
  if(arena<0)return;
  tune=setInterval(()=>{
    if(!ctx||muted||document.hidden)return;
    const bass=[110,82.41,130.81,146.83][arena]*[1,.75,.89,.667][Math.floor(beat/8)%4];
    const f=bass*2*2**(scales[arena][beat%8]/12);
    if(beat%4===0)tone({f0:bass,dur:1.55,vol:.18,attack:.09,type:'triangle'});
    if(beat%8!==5)tone({f0:f,vol:.095,dur:.78,attack:.018});
    if(beat%4===2)noise({f0:3200,vol:.032,dur:.14});
    if(beat%2===0)tone({f0:125,f1:48,vol:.15,dur:.21});
    beat++;
  },[310,235,380,280][arena]);
}
