// Personagens low poly montados por código, com articulações para animação procedural.
import * as THREE from 'three';
import { flat, glow, jitter } from './kit.js';
import { NATIONS } from '../../../shared/nations.js';

// Visual de cada nação. Paleta dessaturada, formas geométricas, como as referências.
const LOOKS = {
  brasa: {
    skin: '#d39a7b', top: '#8a3a35', topDark: '#6a2a28', pants: '#3e3540', boots: '#2a2226',
    accent: '#c9a14a', hair: '#231b1f', glow: '#ff8a3c', eye: '#241c22', width: 1,
  },
  mare: {
    skin: '#e6b89e', top: '#3d5f88', topDark: '#30507a', pants: '#4a5468', boots: '#5a4436',
    accent: '#e6e1d8', hair: '#3a2a26', glow: '#5cc8ff', eye: '#1f2430', width: 1,
  },
  rocha: {
    skin: '#ad785a', top: '#5d6a43', topDark: '#7a5b3c', pants: '#594a3c', boots: '#382d26',
    accent: '#b39a62', hair: '#2a2220', glow: '#ffc35a', eye: '#221c1a', width: 1.12,
  },
  vento: {
    skin: '#efc5a6', top: '#d8cbae', topDark: '#c4b596', pants: '#6a6687', boots: '#463e56',
    accent: '#4f9a90', hair: '#d6cca6', glow: '#c8fff2', eye: '#22202c', width: 0.94,
  },
};

function limb(rTop, rBot, len, seg = 10) {
  const g = new THREE.CylinderGeometry(rTop, rBot, len, seg);
  g.translate(0, -len / 2, 0);
  return g;
}

export function buildCharacter(nationId,style=0) {
  const L = {...LOOKS[nationId]};
  if(style===1)Object.assign(L,{top:'#674698',topDark:'#372659',accent:'#ffd58d'});
  const mats = [];
  const M = (color, opts = {}) => {
    const m = flat(color, { ...opts, unique: true });
    m.emissive = new THREE.Color(0, 0, 0);
    mats.push(m);
    return m;
  };
  const skin = M(L.skin);
  const top = M(L.top);
  const topDark = M(L.topDark);
  const pants = M(L.pants);
  const boots = M(L.boots);
  const accent = M(L.accent);
  const hair = M(L.hair);
  const eye = M(L.eye);
  const wide = L.width;

  const root = new THREE.Group();
  const rig = new THREE.Group();
  root.add(rig);

  const add = (parent, geo, mat, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };

  // Quadril e pernas
  const hips = new THREE.Group();
  hips.position.y = 0.98;
  rig.add(hips);
  add(hips, new THREE.CylinderGeometry(0.17 * wide, 0.15 * wide, 0.16, 6), pants, 0, -0.02, 0);
  const legs = [];
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.105 * wide, -0.06, 0);
    hips.add(leg);
    add(leg, limb(0.085, 0.065, 0.46), pants);
    const knee = new THREE.Group();
    knee.position.y = -0.46;
    leg.add(knee);
    add(knee, limb(0.065, 0.055, 0.42), pants);
    const boot = add(knee, new THREE.BoxGeometry(0.13, 0.12, 0.24), boots, 0, -0.44, 0.04);
    boot.geometry.translate(0, 0, 0);
    // cano da bota
    add(knee, limb(0.075, 0.07, 0.14), boots, 0, -0.3, 0);
    legs.push({ leg, knee });
  }

  // Tronco
  const torso = new THREE.Group();
  torso.position.y = 0.02;
  hips.add(torso);
  const chest = add(torso, new THREE.CylinderGeometry(0.25 * wide, 0.19 * wide, 0.6, 12), top, 0, 0.3, 0);
  chest.scale.z = 0.78;
  add(torso, new THREE.CylinderGeometry(0.2 * wide, 0.2 * wide, 0.08, 6), accent, 0, 0.04, 0).scale.z = 0.8;

  // Cabeça
  const neck = new THREE.Group();
  neck.position.y = 0.6;
  torso.add(neck);
  add(neck, limb(0.05, 0.055, 0.08), skin, 0, 0.06, 0);
  const head = new THREE.Group();
  head.position.y = 0.17;
  neck.add(head);
  const headGeo = new THREE.BoxGeometry(0.21, 0.27, 0.21, 1, 2, 1);
  {
    const p = headGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      const k = y > 0 ? 0.9 : y < -0.1 ? 0.86 : 1;
      p.setX(i, p.getX(i) * k);
      p.setZ(i, p.getZ(i) * k);
    }
    headGeo.computeVertexNormals();
  }
  add(head, headGeo, skin);
  for(const side of [-1,1]){
    add(head,new THREE.SphereGeometry(.029,8,6),skin,side*.104,-.015,0).scale.y=1.38;
    add(head,new THREE.BoxGeometry(.054,.009,.013),hair,.05*side,.054,.104).rotation.z=side*.21;
    add(head,new THREE.SphereGeometry(.008,6,5),M('#fff7de'),.048*side,.023,.115);
    add(head,new THREE.ConeGeometry(.036,.13,7),hair,side*.097,.06,.063).rotation.z=Math.PI+side*.24;
  }
  add(head,new THREE.BoxGeometry(.05,.008,.01),M('#8f5147'),0,-.078,.102);
  add(torso,new THREE.CylinderGeometry(.225,.255,.085,12),accent,0,.558,0).scale.z=.8;
  add(torso,new THREE.OctahedronGeometry(.052),M(L.glow),0,.505,.197);
  head.scale.setScalar(1.12);
  for (const side of [-1, 1]) add(head, new THREE.BoxGeometry(0.035, 0.05, 0.02), eye, side * 0.048, 0.015, 0.104);
  add(head, new THREE.BoxGeometry(0.03, 0.05, 0.04), skin, 0, -0.03, 0.11);

  // Braços
  const arms = [];
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.27 * wide, 0.52, 0);
    torso.add(shoulder);
    add(shoulder, limb(0.065, 0.055, 0.36), top);
    const elbow = new THREE.Group();
    elbow.position.y = -0.36;
    shoulder.add(elbow);
    add(elbow, limb(0.055, 0.045, 0.32), skin);
    const hand = new THREE.Group();
    hand.position.y = -0.34;
    elbow.add(hand);
    add(hand, new THREE.BoxGeometry(0.08, 0.1, 0.07), skin);
    add(shoulder,new THREE.SphereGeometry(.091,10,7),topDark,0,-.016,0);
    add(elbow,limb(.068,.058,.14,10),topDark,0,-.155,0);
    add(elbow,limb(.061,.061,.033),accent,0,-.269,0);
    add(hand,new THREE.SphereGeometry(.028,7,5),skin,-side*.036,.013,.025);
    arms.push({ shoulder, elbow, hand, side });
  }

  // Brilho elemental nas mãos (aparece ao conjurar)
  const handGlows = arms.map((a) => {
    const g = new THREE.Mesh(new THREE.IcosahedronGeometry(0.12, 0), glow(L.glow, 3, { additive: true }));
    g.castShadow = false;
    g.scale.setScalar(0.001);
    a.hand.add(g);
    return g;
  });

  // Peças de roupa que balançam
  const cloth = [];
  const costume = { hips, torso, head, neck, arms, legs, add, M, cloth, L, wide, accent, hair, top, topDark };
  COSTUMES[nationId](costume);
  if(style===2){
    for(const item of cloth)if(item.kind==='hat')item.obj.visible=false;
    add(head,new THREE.CylinderGeometry(.33,.34,.035,20),accent,0,.19,0);
    add(head,new THREE.ConeGeometry(.34,.29,20),M('#263953'),0,.345,0);
    add(head,new THREE.OctahedronGeometry(.05),accent,0,.5,0);
  }

  // Sombra de contato
  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(0.55, 12).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }),
  );
  blob.position.y = 0.02;
  root.add(blob);

  rig.traverse((o) => { if (o.isMesh) o.castShadow = o.castShadow !== false; });

  return new CharacterRig({ root, rig, hips, torso, neck, head, arms, legs, handGlows, cloth, mats, nationId, blob });
}

const COSTUMES = {
  brasa(c) {
    const { torso, head, hips, add, M, arms, L } = c;
    // Coque no alto da cabeça
    add(head, new THREE.BoxGeometry(0.225, 0.08, 0.225), c.hair, 0, 0.12, -0.005);
    add(head, new THREE.BoxGeometry(0.225, 0.16, 0.05), c.hair, 0, 0.04, -0.09);
    add(head, new THREE.CylinderGeometry(0.045, 0.055, 0.1, 5), c.hair, 0, 0.2, -0.02);
    add(head, new THREE.IcosahedronGeometry(0.055, 0), c.hair, 0, 0.27, -0.02);
    // Ombreiras
    for (const a of arms) add(a.shoulder, new THREE.BoxGeometry(0.17, 0.07, 0.2), c.topDark, a.side * 0.02, 0.04, 0).rotation.z = a.side * -0.25;
    // Saiote da túnica
    const skirt = new THREE.Group();
    skirt.position.y = 0.02;
    hips.add(skirt);
    add(skirt, new THREE.CylinderGeometry(0.2, 0.29, 0.34, 6, 1, true), M(L.top, { side: THREE.DoubleSide }), 0, -0.17, 0);
    c.cloth.push({ obj: skirt, kind: 'skirt' });
    // Faixas nos punhos
    for (const a of arms) add(a.elbow, limb(0.06, 0.055, 0.1), M('#e0d4c0'), 0, -0.2, 0);
    // Faixa dourada diagonal
    const sash = add(torso, new THREE.BoxGeometry(0.06, 0.62, 0.02), c.accent, 0.02, 0.32, 0.165);
    sash.rotation.z = 0.5;
  },
  mare(c) {
    const { torso, head, neck, hips, add, M, L } = c;
    add(head, new THREE.BoxGeometry(0.225, 0.09, 0.225), c.hair, 0, 0.11, -0.005);
    add(head, new THREE.BoxGeometry(0.225, 0.2, 0.06), c.hair, 0, 0.0, -0.085);
    // Trança
    const braid = new THREE.Group();
    braid.position.set(0, -0.06, -0.12);
    head.add(braid);
    for (let i = 0; i < 3; i++) add(braid, new THREE.IcosahedronGeometry(0.045, 0), c.hair, 0, -i * 0.075, -i * 0.01);
    c.cloth.push({ obj: braid, kind: 'tail' });
    // Gola de pelo
    const collar = add(neck, new THREE.TorusGeometry(0.15, 0.06, 4, 8), M(L.accent), 0, 0.02, 0);
    collar.rotation.x = Math.PI / 2;
    // Capuz caído nas costas
    const hood = add(torso, new THREE.ConeGeometry(0.17, 0.26, 6), c.topDark, 0, 0.52, -0.17);
    hood.rotation.x = -2.2;
    // Casaco longo com barra de pelo
    const coat = new THREE.Group();
    coat.position.y = 0.04;
    hips.add(coat);
    add(coat, new THREE.CylinderGeometry(0.22, 0.34, 0.48, 6, 1, true), M(L.top, { side: THREE.DoubleSide }), 0, -0.24, 0);
    const hem = add(coat, new THREE.TorusGeometry(0.33, 0.04, 3, 6), M(L.accent), 0, -0.48, 0);
    hem.rotation.x = Math.PI / 2;
    c.cloth.push({ obj: coat, kind: 'skirt' });
    // Botas com pelo
    for (const l of c.legs) add(l.knee, new THREE.CylinderGeometry(0.085, 0.08, 0.06, 6), M(L.accent), 0, -0.24, 0);
  },
  rocha(c) {
    const { torso, head, hips, add, M, L } = c;
    add(head, new THREE.BoxGeometry(0.225, 0.07, 0.225), c.hair, 0, 0.12, 0);
    // Chapéu cônico de aba larga
    const hat = new THREE.Group();
    hat.position.y = 0.21;
    hat.rotation.x = -0.15;
    head.add(hat);
    const cone = new THREE.ConeGeometry(0.5, 0.24, 16);
    jitter(cone, 0.015, 5);
    add(hat, cone, M(L.accent), 0, 0.06, 0);
    add(hat, new THREE.CylinderGeometry(0.15, 0.16, 0.05, 8), M('#6b4f33'), 0, 0.02, 0);
    c.cloth.push({ obj: hat, kind: 'hat' });
    // Poncho sobre os ombros
    const poncho = new THREE.Group();
    poncho.position.y = 0.6;
    torso.add(poncho);
    const pg = new THREE.CylinderGeometry(0.16, 0.5 * c.wide, 0.46, 6, 1, true);
    jitter(pg, 0.02, 9);
    add(poncho, pg, M(L.topDark, { side: THREE.DoubleSide }), 0, -0.22, 0).scale.z = 0.85;
    c.cloth.push({ obj: poncho, kind: 'poncho' });
    // Bolsa a tiracolo
    add(hips, new THREE.BoxGeometry(0.16, 0.18, 0.08), M('#6b4f33'), 0.24, -0.05, 0.08);
    // Luvas grossas
    for (const a of c.arms) add(a.hand, new THREE.BoxGeometry(0.1, 0.11, 0.09), M('#4a3a30'), 0, 0.01, 0);
  },
  vento(c) {
    const { torso, head, neck, add, M, L } = c;
    add(head, new THREE.BoxGeometry(0.225, 0.07, 0.225), c.hair, 0, 0.12, 0);
    add(head, new THREE.BoxGeometry(0.225, 0.06, 0.04), c.hair, 0, 0.08, 0.1);
    // Capuz pontudo
    const hood = add(head, new THREE.ConeGeometry(0.17, 0.42, 6), c.topDark, 0, 0.2, -0.06);
    hood.rotation.x = -0.55;
    add(head, new THREE.CylinderGeometry(0.14, 0.14, 0.2, 6, 1, true), M(L.topDark, { side: THREE.DoubleSide }), 0, 0.03, -0.03).scale.z = 1.15;
    // Cachecol com pontas ao vento
    const scarf = add(neck, new THREE.TorusGeometry(0.12, 0.05, 4, 8), M(L.accent), 0, 0.03, 0);
    scarf.rotation.x = Math.PI / 2;
    const tails = new THREE.Group();
    tails.position.set(0.04, 0.02, -0.1);
    neck.add(tails);
    for (let i = 0; i < 4; i++) add(tails, new THREE.BoxGeometry(0.09, 0.025, 0.14), M(L.accent), (i % 2) * 0.03, 0, -0.07 - i * 0.13);
    c.cloth.push({ obj: tails, kind: 'scarf' });
    // Capa aberta nas costas
    const cape = new THREE.Group();
    cape.position.set(0, 0.56, -0.08);
    torso.add(cape);
    const cg = new THREE.CylinderGeometry(0.22, 0.42, 0.9, 6, 1, true, Math.PI * 0.5, Math.PI);
    add(cape, cg, M(L.topDark, { side: THREE.DoubleSide }), 0, -0.45, 0);
    c.cloth.push({ obj: cape, kind: 'cape' });
    // Faixas nas canelas
    for (const l of c.legs) add(l.knee, limb(0.07, 0.065, 0.12), M(L.accent), 0, -0.08, 0);
  },
};

const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

export class CharacterRig {
  constructor(parts) {
    Object.assign(this, parts);
    this.phase = 0;
    this.t = 0;
    this.pose = {};
    this.fireT = 0;
    this.fireK = null;
    this.hitT = 0;
    this.koT = 0;
    this.squash = 0;
    this.glowColor = new THREE.Color(LOOKS[parts.nationId].glow);
  }

  trigger(kind, k, v) {
    if (kind === 'fire') { this.fireT = 0.32; this.fireK = k; this.lastV = v;this.squash = Math.max(this.squash, k === 'special' ? 0.14 : 0.06); }
    if (kind === 'hit') { this.hitT = 0.28; this.squash = Math.max(this.squash, 0.1); }
  }

  dispose() {
    this.root.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); } });
    for (const m of this.mats) m.dispose();
    this.root.removeFromParent();
  }

  /**
   * @param a estado visual: { speed, moveLocal, castK, castP, castV, dashing, stun, alive, victory, flash, iframes, slow }
   */
  update(a, dt) {
    this.t += dt;
    const t = this.t;
    this.fireT = Math.max(0, this.fireT - dt);
    this.hitT = Math.max(0, this.hitT - dt);
    this.squash = Math.max(0, this.squash - dt * 0.6);
    if (!a.alive) this.koT = Math.min(1, this.koT + dt * 2.2); else this.koT = Math.max(0, this.koT - dt * 4);

    const speed = Math.min(1.2, a.speed);
    const moving = speed > 0.08;
    // Direção do passo relativa ao corpo (andar de lado/de costas)
    let legYaw = 0;
    let dir = 1;
    if (moving) {
      let ang = a.moveLocal;
      if (Math.abs(ang) > Math.PI * 0.6) { ang = ang > 0 ? ang - Math.PI : ang + Math.PI; dir = -1; }
      legYaw = Math.max(-0.8, Math.min(0.8, ang));
    }
    this.phase += dt * (moving ? 5 + speed * 6.5 : 0) * dir;
    const ph = this.phase;
    const amp = moving ? Math.min(1, speed) : 0;

    // Valores-alvo de pose
    const P = {
      hipsY: 0.98 + (moving ? Math.abs(Math.sin(ph)) * 0.06 * amp : Math.sin(t * 2.2) * 0.008),
      hipsYaw: legYaw * 0.6,
      torsoX: 0.1 * amp + 0.02,
      torsoY: -legYaw * 0.5,
      torsoZ: 0,
      headX: 0,
      lLeg: -Math.sin(ph) * 0.8 * amp,
      rLeg: Math.sin(ph) * 0.8 * amp,
      lKnee: (0.15 + Math.max(0, Math.sin(ph + 1.2)) * 1.1) * amp,
      rKnee: (0.15 + Math.max(0, -Math.sin(ph + 1.2)) * 1.1) * amp,
      lSh: Math.sin(ph) * 0.65 * amp + 0.05,
      rSh: -Math.sin(ph) * 0.65 * amp + 0.05,
      lShZ: -0.12 - Math.sin(t * 2.2) * 0.02,
      rShZ: 0.12 + Math.sin(t * 2.2) * 0.02,
      lEl: -0.35 - 0.3 * amp,
      rEl: -0.35 - 0.3 * amp,
      glowL: 0,
      glowR: 0,
    };

    // Conjurando (antecipação)
    if (a.castK) {
      const p = Math.min(1, a.castP);
      if (a.castK === 'special') {
        if (a.castV === 'firenova' || a.castV === 'quake') {
          P.lSh = P.rSh = -2.7 * p; P.lShZ = -0.35; P.rShZ = 0.35; P.lEl = P.rEl = -0.2;
          P.torsoX = -0.2 * p; P.headX = -0.3 * p;
        } else {
          P.lSh = P.rSh = 0.9 * p; P.lEl = P.rEl = -1.2 * p; P.torsoY = 0.5 * p; P.torsoX = -0.1;
        }
        P.glowL = P.glowR = p;
      } else {
        P.rSh = 0.9 * p; P.rEl = -1.4 * p; P.torsoY = 0.45 * p;
        P.lSh = -0.6 * p;
        P.glowR = p;
        if (a.castV === 'stonewall') { P.lSh = P.rSh = 0.6 * p; P.torsoX = 0.3 * p; P.glowL = p; }
      }
    }
    // Disparo (golpe)
    if (this.fireT > 0) {
      const f = this.fireT / 0.32;
      const k = this.fireK;
      if (k === 'special' && (this.lastV === 'firenova' || this.lastV === 'quake')) {
        P.lSh = P.rSh = -0.6 * f; P.lShZ = -0.9 * f; P.rShZ = 0.9 * f; P.torsoX = 0.45 * f; P.hipsY -= 0.18 * f;
        P.lKnee += 0.9 * f; P.rKnee += 0.9 * f; P.lLeg -= 0.5 * f; P.rLeg -= 0.5 * f;
      } else if (k === 'special' || k === 'heavy') {
        P.lSh = P.rSh = -1.5 * f; P.lEl = P.rEl = -0.1; P.torsoY = -0.2 * f; P.torsoX = 0.2 * f;
        P.lShZ = -0.2; P.rShZ = 0.2;
      } else {
        P.rSh = -1.55 * f; P.rEl = -0.05; P.torsoY = -0.4 * f; P.lSh = 0.3 * f;
      }
      P.glowR = Math.max(P.glowR, f);
      if (k !== 'basic') P.glowL = Math.max(P.glowL, f);
    }
    // Esquiva
    if (a.dashing) {
      P.torsoX = 0.55; P.lSh = P.rSh = 0.9; P.lEl = P.rEl = -0.3; P.lLeg = -0.6; P.rLeg = 0.5; P.lKnee = 1.1; P.rKnee = 0.6;
    }
    // Atingido
    if (this.hitT > 0) {
      const h = this.hitT / 0.28;
      P.torsoX = -0.45 * h; P.headX = -0.35 * h; P.lSh -= 0.5 * h; P.rSh -= 0.5 * h; P.lShZ -= 0.4 * h; P.rShZ += 0.4 * h;
    }
    // Atordoado
    if (a.stun > 0) {
      P.torsoZ = Math.sin(t * 7) * 0.16; P.headX = 0.3 + Math.sin(t * 9) * 0.1; P.lSh = P.rSh = 0.2; P.lEl = P.rEl = -0.2;
      P.lShZ = -0.3; P.rShZ = 0.3;
    }
    // Vitória
    if(a.guard){P.lSh=P.rSh=-.95;P.lEl=P.rEl=-1.55;P.torsoX=.18;P.glowR=P.glowL=.7}
    if (a.victory) {
      const b = Math.sin(t * 5);
      P.rSh = -2.8; P.rEl = -0.2; P.rShZ = 0.3 + b * 0.1; P.lSh = 0.2; P.lShZ = -0.25; P.hipsY += Math.abs(b) * 0.05; P.glowR = 0.8;
      if(this.nationId==='mare'){P.rSh=-1.4+b*.45;P.lSh=-1.4-b*.45;P.lShZ=-1;P.rShZ=1;P.glowL=1}
      if(this.nationId==='rocha'){P.lSh=P.rSh=-.85;P.lEl=P.rEl=-1.9;P.hipsY-=.1;P.lKnee=P.rKnee=.5}
      if(this.nationId==='vento'){P.lSh=P.rSh=0;P.lShZ=-1.55;P.rShZ=1.55;P.hipsY+=.24+.1*b;P.lLeg=-.9;P.lKnee=1.6}
    }

    // Aplica com suavização
    const pose = this.pose;
    const rate = this.fireT > 0.2 || this.hitT > 0.2 ? 40 : 16;
    for (const k in P) pose[k] = pose[k] === undefined ? P[k] : damp(pose[k], P[k], rate, dt);

    this.hips.position.y = pose.hipsY;
    this.hips.rotation.y = pose.hipsYaw;
    this.torso.rotation.set(pose.torsoX, pose.torsoY - pose.hipsYaw, pose.torsoZ);
    this.neck.rotation.x = pose.headX;
    const [l, r] = this.legs;
    l.leg.rotation.x = pose.lLeg; r.leg.rotation.x = pose.rLeg;
    l.knee.rotation.x = pose.lKnee; r.knee.rotation.x = pose.rKnee;
    const [la, ra] = this.arms;
    la.shoulder.rotation.set(pose.lSh, 0, pose.lShZ);
    ra.shoulder.rotation.set(pose.rSh, 0, pose.rShZ);
    la.elbow.rotation.x = pose.lEl; ra.elbow.rotation.x = pose.rEl;

    const pulse = 1 + Math.sin(t * 30) * 0.15;
    this.handGlows[0].scale.setScalar(0.001 + pose.glowL * 1.1 * pulse);
    this.handGlows[1].scale.setScalar(0.001 + pose.glowR * 1.1 * pulse);

    // Tecidos balançando com o movimento
    for (const c of this.cloth) {
      const sway = Math.sin(t * 3 + c.obj.id) * 0.05;
      if (c.kind === 'skirt') c.obj.rotation.x = -0.12 * amp + sway * 0.5;
      else if (c.kind === 'cape') c.obj.rotation.x = 0.15 + 0.55 * amp + (a.dashing ? 0.6 : 0) + sway;
      else if (c.kind === 'poncho') c.obj.rotation.x = 0.05 * amp + sway * 0.3;
      else if (c.kind === 'scarf') { c.obj.rotation.x = -0.6 + 0.5 * amp + Math.sin(t * 6) * 0.15; c.obj.rotation.y = Math.sin(t * 4) * 0.25; }
      else if (c.kind === 'tail') c.obj.rotation.x = 0.2 + 0.4 * amp;
      else if (c.kind === 'hat') c.obj.rotation.z = Math.sin(t * 1.5) * 0.03;
    }

    // Squash & stretch preservando volume
    const sq = this.squash;
    const sy = 1 - sq;
    const sxz = 1 / Math.sqrt(sy);
    this.rig.scale.set(sxz, sy, sxz);

    // Nocaute: cai para trás
    const ko = this.koT;
    const e = ko * ko * (3 - 2 * ko);
    this.rig.rotation.x = -e * 1.45;
    this.rig.position.y = e * 0.15;
    this.rig.position.z = -e * 0.2;
    this.blob.material.opacity = 0.28 * (1 - e * 0.5);

    // Flash de dano / brilho de invencibilidade
    const fl = Math.min(1, (a.flash || 0) / 0.18);
    for (const m of this.mats) {
      if (fl > 0) m.emissive.setRGB(fl * 1.4, fl * 1.3, fl * 1.2);
      else if (a.iframes > 0) m.emissive.setRGB(0.15, 0.35, 0.4);
      else if (a.stun > 0) m.emissive.setRGB(0.25 + Math.sin(t * 20) * 0.1, 0.2, 0.02);
      else if (a.slow > 0) m.emissive.setRGB(0.05, 0.18, 0.3);
      else m.emissive.setRGB(0, 0, 0);
    }
  }
}

export function nationGlowColor(id) {
  return LOOKS[id].glow;
}

export function nationColor(id) {
  return NATIONS[id].color;
}
