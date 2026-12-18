// Teclado + mouse -> intenções de jogo ({mx, mz, ax, az, b}).
import * as THREE from 'three';
import { BTN } from '../../shared/sim.js';

export class Input {
  constructor(canvas, camera) {
    this.canvas = canvas;
    this.camera = camera;
    this.keys = new Set();
    this.held = 0;
    this.pressed = 0;
    this.mouse = new THREE.Vector2(0, 0);
    this.aim = new THREE.Vector3(0, 0, 0);
    this.enabled = false;
    this.ray = new THREE.Raycaster();
    this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.1);

    const keyBtn = (code) => {
      if (code === 'KeyF') return BTN.guard;
      if (code === 'KeyR') return BTN.ult;
      if (code === 'KeyQ' || code === 'KeyE') return BTN.special;
      if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') return BTN.dash;
      if (code === 'KeyJ') return BTN.basic;
      if (code === 'KeyK') return BTN.heavy;
      return 0;
    };
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (!this.keys.has(e.code)) {
        const b = keyBtn(e.code);
        if (b) {
          this.held |= b;
          this.pressed |= b;
        }
      }
      this.keys.add(e.code);
      if (this.enabled && (e.code === 'Space' || e.code.startsWith('Arrow'))) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      const b = keyBtn(e.code);
      if (b) this.held &= ~b;
    });
    canvas.addEventListener('pointermove', (e) => this.setMouse(e));
    canvas.addEventListener('pointerdown', (e) => {
      this.setMouse(e);
      const b = e.button === 0 ? BTN.basic : e.button === 2 ? BTN.heavy : 0;
      if (b) {
        this.held |= b;
        this.pressed |= b;
      }
    });
    const mouseRelease = (e) => {
      if (e.target !== canvas && e.pointerType === 'touch') return;
      const b = e.button === 0 ? BTN.basic : e.button === 2 ? BTN.heavy : 0;
      if (b) this.held &= ~b;
    };
    window.addEventListener('pointerup', mouseRelease);
    window.addEventListener('pointercancel', mouseRelease);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.touches = new Map();
    this.stick = [0, 0];
    const stick = document.getElementById('stick');
    const move = (e) => {
      if (this.pointer !== e.pointerId) return;
      const r = stick.getBoundingClientRect(),
        dx = e.clientX - r.left - r.width / 2,
        dz = e.clientY - r.top - r.height / 2;
      const d = Math.max(r.width * 0.35, Math.hypot(dx, dz));
      this.stick = [dx / d, dz / d];
      stick.firstElementChild.style.transform = 'translate(' + (dx / d) * 33 + 'px,' + (dz / d) * 33 + 'px)';
    };
    stick.onpointerdown = (e) => {
      this.pointer = e.pointerId;
      stick.setPointerCapture(e.pointerId);
      move(e);
    };
    stick.onpointermove = move;
    for (const el of document.querySelectorAll('[data-btn]')) {
      el.onpointerdown = (e) => {
        e.preventDefault();
        el.setPointerCapture(e.pointerId);
        const b = BTN[el.dataset.btn];
        this.pressed |= b;
        this.touches.set(e.pointerId, b);
      };
    }
    const release = (e) => {
      this.touches.delete(e.pointerId);
      if (this.pointer === e.pointerId) {
        this.pointer = null;
        this.stick = [0, 0];
        stick.firstElementChild.style.transform = '';
      }
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    const reset = (this.reset = () => {
      this.pointer = null;
      this.stick = [0, 0];
      stick.firstElementChild.style.transform = '';
      this.touches.clear();
      this.keys.clear();
      this.held = this.pressed = 0;
    });
    window.addEventListener('blur', reset);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) reset();
    });
  }

  setMouse(e) {
    const r = this.canvas.getBoundingClientRect();
    this.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  updateAim(s, i) {
    this.pad = navigator.getGamepads?.()?.[0];
    if (s && (this.pad || matchMedia('(any-pointer: coarse)').matches || this.touches.size || this.pointer != null)) {
      const p = s.players[i],
        q = s.players[1 - i];
      const [, , x, z] = this.pad?.axes || [];
      if (Math.hypot(x, z) > 0.25) return this.aim.set(p.x + 10 * x, 0, p.z + 10 * z);
      if (document.getElementById('assist').checked) return this.aim.set(q.x, 0, q.z);
    }
    this.ray.setFromCamera(this.mouse, this.camera);
    const hit = this.ray.ray.intersectPlane(this.plane, new THREE.Vector3());
    if (hit) this.aim.set(hit.x, 0, hit.z);
    return this.aim;
  }

  /** Lê o input atual e limpa os cliques registrados desde a última leitura. */
  consume() {
    const k = this.keys;
    let mx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    let mz = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0);
    mx += this.stick[0];
    mz += this.stick[1];
    let buttons = 0;
    for (const b of this.touches.values()) buttons |= b;
    if (this.pad) {
      const [x, z] = this.pad.axes;
      if (Math.hypot(x, z) > 0.18) {
        mx += x;
        mz += z;
      }
      [BTN.dash, BTN.heavy, BTN.basic, BTN.special, BTN.guard, BTN.ult].forEach((b, i) => {
        if (this.pad.buttons[i]?.pressed) buttons |= b;
      });
    }
    const len = Math.hypot(mx, mz);
    if (len > 1) {
      mx /= len;
      mz /= len;
    }
    const b = this.enabled ? buttons | this.held | this.pressed : 0;
    this.pressed = 0;
    if (!this.enabled) return { mx: 0, mz: 0, ax: this.aim.x, az: this.aim.z, b: 0 };
    return { mx, mz, ax: this.aim.x, az: this.aim.z, b };
  }
}
