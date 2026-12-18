// Definição das quatro nações (originais) e seus golpes.
// Valores de jogo usados igualmente pelo servidor e pelo modo treino.

const DEG = Math.PI / 180;

export const NATIONS = {
  brasa: {
    id: 'brasa',
    name: 'Clã da Brasa',
    element: 'Fogo',
    tagline: 'Agressivos e explosivos. Pressionam de perto.',
    color: '#e0623a',
    maxHp: 100,
    speed: 6.6,
    dashCd: 1.15,
    abilities: {
      basic: { name: 'Bola de Fogo', type: 'projectile', cd: 0.38, windup: 0, speed: 24, radius: 0.42, dmg: 7, kb: 3, range: 18, vfx: 'fireball' },
      heavy: { name: 'Sopro Flamejante', type: 'cone', cd: 2.6, windup: 0.22, range: 6.2, angle: 70 * DEG, dmg: 15, kb: 9, vfx: 'flamecone' },
      special: { name: 'Explosão Solar', type: 'nova', cd: 7, windup: 0.45, radius: 5.2, dmg: 20, kb: 16, vfx: 'firenova' },
    },
  },
  mare: {
    id: 'mare',
    name: 'Povo da Maré',
    element: 'Água',
    tagline: 'Fluidos e versáteis. Controlam a distância e se curam.',
    color: '#4f9fd8',
    maxHp: 100,
    speed: 6.5,
    dashCd: 1.15,
    abilities: {
      basic: { name: 'Jato d\'Água', type: 'projectile', cd: 0.32, windup: 0, speed: 22, radius: 0.4, dmg: 6, kb: 2.5, range: 17, vfx: 'waterbolt' },
      heavy: { name: 'Leque de Gelo', type: 'projectile', count: 3, spread: 14 * DEG, cd: 2.2, windup: 0.15, speed: 26, radius: 0.32, dmg: 6, kb: 3, range: 16, slow: 1.2, vfx: 'iceshard' },
      special: { name: 'Onda Gigante', type: 'projectile', cd: 8, windup: 0.35, speed: 12, radius: 1.7, dmg: 13, kb: 14, range: 14, pierce: true, heal: 12, vfx: 'tidalwave' },
    },
  },
  rocha: {
    id: 'rocha',
    name: 'Guardiões da Rocha',
    element: 'Terra',
    tagline: 'Resistentes e pesados. Criam muralhas e atordoam.',
    color: '#8fa35a',
    maxHp: 125,
    speed: 6.1,
    dashCd: 1.3,
    abilities: {
      basic: { name: 'Arremesso de Pedra', type: 'projectile', cd: 0.5, windup: 0, speed: 20, radius: 0.55, dmg: 11, kb: 5, range: 16, sturdy: true, vfx: 'rock' },
      heavy: { name: 'Muralha', type: 'wall', cd: 6, windup: 0.2, dist: 2.6, segs: 5, segR: 0.55, spacing: 0.9, life: 4.5, vfx: 'stonewall' },
      special: { name: 'Terremoto', type: 'nova', cd: 8, windup: 0.55, radius: 6, dmg: 16, kb: 6, stun: 1.1, vfx: 'quake' },
    },
  },
  vento: {
    id: 'vento',
    name: 'Nômades do Vento',
    element: 'Ar',
    tagline: 'Rápidos e esquivos. Empurram e desequilibram.',
    color: '#9fd6c9',
    maxHp: 90,
    speed: 7.4,
    dashCd: 0.75,
    abilities: {
      basic: { name: 'Lâmina de Ar', type: 'projectile', cd: 0.26, windup: 0, speed: 30, radius: 0.36, dmg: 5, kb: 2, range: 19, vfx: 'airblade' },
      heavy: { name: 'Rajada', type: 'cone', cd: 3, windup: 0.12, range: 7.5, angle: 55 * DEG, dmg: 6, kb: 22, vfx: 'gust' },
      special: { name: 'Ciclone', type: 'projectile', cd: 7.5, windup: 0.3, speed: 9, radius: 1.15, dmg: 4, kb: 3, range: 13, pierce: true, multiHit: 0.25, ghost: true, vfx: 'tornado' },
    },
  },
};

export const NATION_IDS = Object.keys(NATIONS);

export const SLOT_KEYS = ['basic', 'heavy', 'special', 'dash'];

export const ARENAS = ['Círculo ancestral','Vulcão','Lago congelado','Templo nas nuvens'];
export const ULT = { brasa:'Chuva de meteoros', mare:'Fúria do oceano', rocha:'Ruptura continental', vento:'Olho do furacão' };
export const EMOTES = ['GG','Boa!','😅'];
export const ALTS = {
  brasa: {...NATIONS.brasa.abilities.basic,name:'Salva de brasas',count:5,spread:.16,dmg:6,windup:.28,cd:7},
  mare: {...NATIONS.mare.abilities.heavy,name:'Lança glacial',count:1,radius:.72,pierce:true,dmg:17,slow:2.5,cd:8},
  rocha: {...NATIONS.rocha.abilities.basic,name:'Monólito',radius:1.1,dmg:21,kb:17,windup:.42,cd:8,range:22},
  vento: {...NATIONS.vento.abilities.basic,name:'Corte triplo',count:3,spread:.12,dmg:8,pierce:true,windup:.16,cd:7.5}
};
export function ability(p,k){
  return k==='special' && p.alt ? ALTS[p.nation] : NATIONS[p.nation].abilities[k];
}
