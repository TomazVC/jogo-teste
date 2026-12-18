// HUD em DOM: vida, rounds, tempo, recarga das habilidades, faixas e números de dano.
import * as THREE from 'three';
import { NATIONS,ability } from '../../shared/nations.js';

const ICONS = {
  basic: '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="6" fill="currentColor"/><circle cx="16" cy="16" r="11" fill="none" stroke="currentColor" stroke-width="2" opacity=".5"/></svg>',
  heavy: '<svg viewBox="0 0 32 32"><path d="M16 3l3 9 9-3-6 7 6 7-9-3-3 9-3-9-9 3 6-7-6-7 9 3z" fill="currentColor"/></svg>',
  special: '<svg viewBox="0 0 32 32"><path d="M16 2l4 10h10l-8 6 3 11-9-7-9 7 3-11-8-6h10z" fill="currentColor"/></svg>',
  dash: '<svg viewBox="0 0 32 32"><path d="M5 8l9 8-9 8M15 8l9 8-9 8" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round"/></svg>',
};
const KEYS = { basic: 'Esq.', heavy: 'Dir.', special: 'Q', dash: 'Espaço' };

export class Hud {
  constructor(camera) {
    this.camera = camera;
    this.f = [0, 1].map((i) => {
      const el = document.getElementById(`f${i}`);
      return {
        el, gauge:el.querySelector(".power"),
        name: el.querySelector('.f-name strong'),
        nation: el.querySelector('.f-nation'),
        fill: el.querySelector('.hp-fill'),
        ghost: el.querySelector('.hp-ghost'),
        pips: [...el.querySelectorAll('.pips i')],
        ghostV: 1,
        lastHp: 1,
        holdT: 0,
      };
    });
    this.timer = document.getElementById('timer');
    this.roundLabel = document.getElementById('round-label');
    this.banner = document.getElementById('banner');
    this.abil = document.getElementById('abilities');
    this.floatLayer = document.getElementById('floaters');
    this.netBadge = document.getElementById('net-badge');
    this.floaters = [];
    this.slots = {};
    this._v = new THREE.Vector3();
  }

  setup(players, localSlot) {
    players.forEach((p, i) => {
      const f = this.f[i];
      const nat = NATIONS[p.nation];
      f.el.style.setProperty('--c', nat.color);
      f.name.textContent = p.name;
      f.nation.textContent = nat.element;
      f.ghostV = 1;
      f.lastHp = 1;
    });
    const mine = NATIONS[players[localSlot].nation];
    this.abil.innerHTML = '';
    this.slots = {};
    for (const k of ['basic', 'heavy', 'special', 'dash']) {
      const d = document.createElement('div');
      d.className = 'ab-slot';
      d.style.setProperty('--c', mine.color);
      d.title = k === 'dash' ? 'Esquiva' : ability(players[localSlot],k).name;
      d.innerHTML = `<div class="ab-icon">${ICONS[k]}</div><span class="ab-key">${KEYS[k]}</span><div class="ab-cd"></div><span class="ab-num"></span>`;
      this.abil.appendChild(d);
      this.slots[k] = { el: d, cd: d.querySelector('.ab-cd'), num: d.querySelector('.ab-num'), ready: true };
    }
    this.localSlot = localSlot;
    this.banner.style.opacity = 0;
  }

  update(s, dt) {
    s.players.forEach((p, i) => {
      const f = this.f[i];
      f.gauge.style.setProperty('--power',p.power+'%');
      f.gauge.textContent=(p.power>=100?'R · DOMÍNIO PRONTO':'Domínio '+Math.floor(p.power)+'%')+(p.shield?' · Escudo':p.haste?' · Pressa':p.guard?' · Guarda':'');
      f.gauge.classList.toggle('charged',p.power>=100);
      const v = Math.max(0, p.hp / p.maxHp);
      f.fill.style.transform = `scaleX(${v})`;
      if (v < f.lastHp) f.holdT = 0.45;
      f.lastHp = v;
      f.holdT -= dt;
      if (f.holdT <= 0) f.ghostV += (v - f.ghostV) * Math.min(1, dt * 4);
      if (f.ghostV < v) f.ghostV = v;
      f.ghost.style.transform = `scaleX(${f.ghostV})`;
      f.el.classList.toggle('low', v < 0.25 && v > 0);
      f.pips.forEach((pip, k) => pip.classList.toggle('won', p.wins > k));
    });
    const tsec = Math.ceil(Math.max(0, s.timer));
    this.timer.textContent = String(tsec);
    this.timer.classList.toggle('urgent', tsec <= 10 && s.phase === 'fight');
    this.roundLabel.textContent = `Round ${s.round}`;

    const me = s.players[this.localSlot];
    if (me) {
      const nat = NATIONS[me.nation];
      for (const k in this.slots) {
        const sl = this.slots[k];
        const total = k === 'dash' ? nat.dashCd : ability(me,k).cd;
        const left = me.cd[k];
        const p = Math.max(0, Math.min(1, left / total));
        sl.cd.style.setProperty('--p', `${p * 100}%`);
        sl.num.textContent = left > 0.5 ? Math.ceil(left) : '';
        const ready = left <= 0;
        if (ready && !sl.ready) { sl.el.classList.remove('pop'); void sl.el.offsetWidth; sl.el.classList.add('pop'); }
        sl.ready = ready;
        sl.el.classList.toggle('ready', ready);
      }
    }
    this.updateFloaters(dt);
  }

  showBanner(text, sub = '', color = '#eef2f4', dur = 1100) {
    const b = this.banner;
    b.textContent=text;
    if(sub)b.appendChild(document.createElement('small')).textContent=sub;
    b.style.color = color;
    b.getAnimations().forEach((a) => a.cancel());
    b.animate([
      { opacity: 0, transform: 'scale(1.6)' },
      { opacity: 1, transform: 'scale(1)', offset: 0.12 },
      { opacity: 1, transform: 'scale(1)', offset: 0.8 },
      { opacity: 0, transform: 'scale(0.95)' },
    ], { duration: dur, easing: 'ease-out', fill: 'forwards' });
  }

  floater(text, pos, color = '#fff', size = 22, life = 0.9) {
    const el = document.createElement('div');
    el.className = 'floater';
    el.textContent = text;
    el.style.color = color;
    el.style.fontSize = `${size}px`;
    this.floatLayer.appendChild(el);
    this.floaters.push({ el, pos: pos.clone(), t: 0, life, dx: (Math.random() - 0.5) * 30 });
  }

  updateFloaters(dt) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.t += dt;
      const k = f.t / f.life;
      if (k >= 1) { f.el.remove(); this.floaters.splice(i, 1); continue; }
      this._v.copy(f.pos).project(this.camera);
      const x = (this._v.x * 0.5 + 0.5) * w + f.dx * k;
      const y = (-this._v.y * 0.5 + 0.5) * h - k * 50;
      const sc = k < 0.15 ? 1.4 - k * 2.6 : 1;
      f.el.style.transform = `translate(-50%, -50%) translate(${x}px, ${y}px) scale(${sc})`;
      f.el.style.left = '0';
      f.el.style.top = '0';
      f.el.style.opacity = String(k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1);
    }
  }

  clearFloaters() {
    for (const f of this.floaters) f.el.remove();
    this.floaters.length = 0;
  }

  setNet(text) {
    if (!text) { this.netBadge.hidden = true; return; }
    this.netBadge.hidden = false;
    this.netBadge.textContent = text;
  }
}
