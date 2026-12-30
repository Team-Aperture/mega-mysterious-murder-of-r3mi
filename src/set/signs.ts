import * as THREE from 'three';
import { drawTexture, PAL } from '../three/materials';
import { dimmable, hex } from './kit';
import { ROWS } from './layout';

/**
 * Every sign, placard and number plate of the cabin on ONE canvas, so that all lit signs are
 * one draw call and all printed labels another.
 *
 * `signQuad(name, w, h)` returns a plane that shows one tile. Use it with `glowSigns()` (unlit,
 * blooms: seatbelt, exit, gate) or `printSigns()` (ordinary print that the cabin light falls on).
 */
const SIZE = 512;
type Tile = [x: number, y: number, w: number, h: number];

const TILES: Record<string, Tile> = {
  exit: [0, 0, 256, 96],
  exitRear: [256, 0, 256, 96],
  belt: [0, 96, 128, 80],
  wc: [128, 96, 128, 80],
  gate: [256, 96, 256, 80],
  cockpit: [0, 216, 192, 40],
  wcDoor: [192, 216, 64, 40],
  frei: [256, 216, 72, 24],
  besetzt: [328, 216, 96, 24],
  boxA: [0, 264, 80, 32],
  boxB: [80, 264, 80, 32],
  boxC: [160, 264, 80, 32],
  placard: [240, 264, 96, 64],
  waste: [336, 264, 96, 32],
  white: [488, 488, 16, 16],
};
for (let n: number = ROWS.first; n <= ROWS.last; n++) TILES[`row${n}`] = [(n - ROWS.first) * 56, 180, 56, 32];

const FONT = 'Arial, Helvetica, sans-serif';

function draw(c: CanvasRenderingContext2D): void {
  c.fillStyle = '#000';
  c.fillRect(0, 0, SIZE, SIZE);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const at = (name: string, fn: (w: number, h: number) => void): void => {
    const [x, y, w, h] = TILES[name];
    c.save();
    c.translate(x, y);
    c.beginPath();
    c.rect(0, 0, w, h);
    c.clip();
    fn(w, h);
    c.restore();
  };
  const plate = (w: number, h: number, a: string, b: string): void => {
    const g = c.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w * 0.62);
    g.addColorStop(0, a);
    g.addColorStop(1, b);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  };

  // exit signs: white letters on a lit green plate
  const exit = (w: number, h: number, arrow: boolean): void => {
    plate(w, h, '#1fae5a', '#0a7836');
    c.strokeStyle = 'rgba(255,255,255,0.8)';
    c.lineWidth = 3;
    c.strokeRect(5.5, 5.5, w - 11, h - 11);
    c.fillStyle = '#ffffff';
    c.font = `900 46px ${FONT}`;
    c.fillText('EXIT', arrow ? w * 0.38 : w / 2, h * 0.4);
    c.font = `700 21px ${FONT}`;
    c.fillText('AUSGANG', arrow ? w * 0.38 : w / 2, h * 0.76);
    if (arrow) {
      c.beginPath();
      const x = w * 0.74, y = h * 0.5;
      c.moveTo(x + 34, y);
      c.lineTo(x + 6, y - 24);
      c.lineTo(x + 6, y - 9);
      c.lineTo(x - 26, y - 9);
      c.lineTo(x - 26, y + 9);
      c.lineTo(x + 6, y + 9);
      c.lineTo(x + 6, y + 24);
      c.closePath();
      c.fill();
    }
  };
  at('exit', (w, h) => exit(w, h, false));
  at('exitRear', (w, h) => exit(w, h, true));

  // seatbelt: a dark pictogram (two belt ends and a buckle) on an amber plate
  at('belt', (w, h) => {
    plate(w, h, '#ffd27a', hex(PAL.signAmber));
    c.fillStyle = '#2a1a06';
    c.strokeStyle = '#2a1a06';
    c.lineCap = 'round';
    c.lineJoin = 'round';
    const cy = h * 0.52;
    // straps
    c.lineWidth = 15;
    c.beginPath(); c.moveTo(10, cy - 16); c.lineTo(42, cy); c.stroke();
    c.beginPath(); c.moveTo(w - 10, cy - 16); c.lineTo(w - 36, cy); c.stroke();
    // buckle body and tongue
    c.fillRect(42, cy - 17, 38, 34);
    c.fillStyle = hex(PAL.signAmber);
    c.fillRect(50, cy - 8, 14, 16);
    c.fillStyle = '#2a1a06';
    c.fillRect(78, cy - 10, 18, 20);
    c.fillStyle = '#ffd27a';
    c.fillRect(84, cy - 4, 7, 8);
  });

  // lavatory sign: white on blue-grey
  at('wc', (w, h) => {
    plate(w, h, '#b4c6ea', '#7c90bc');
    c.fillStyle = '#0e1730';
    c.font = `900 50px ${FONT}`;
    c.fillText('WC', w / 2, h * 0.54);
  });

  // gate sign in the jet bridge: black on airport yellow
  at('gate', (w, h) => {
    plate(w, h, '#f2c93c', '#c8930e');
    c.fillStyle = '#15130c';
    c.font = `700 24px ${FONT}`;
    c.textAlign = 'left';
    c.fillText('GATE', 20, h * 0.52);
    c.font = `900 58px ${FONT}`;
    c.fillText('A3', 104, h * 0.54);
    c.textAlign = 'center';
    // a little arrow: this way out
    c.beginPath();
    c.moveTo(w - 22, h / 2); c.lineTo(w - 48, h / 2 - 18); c.lineTo(w - 48, h / 2 + 18); c.closePath();
    c.fill();
  });

  // row number plates
  for (let n: number = ROWS.first; n <= ROWS.last; n++) at(`row${n}`, (w, h) => {
    c.fillStyle = '#eef0f3';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#1d2738';
    c.font = `900 25px ${FONT}`;
    c.fillText(String(n), w / 2, h * 0.56);
  });

  at('cockpit', (w, h) => {
    c.fillStyle = '#e9ebee';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#8a2a22';
    c.lineWidth = 3;
    c.strokeRect(3, 3, w - 6, h - 6);
    c.fillStyle = '#8a2a22';
    c.font = `900 20px ${FONT}`;
    c.fillText('COCKPIT · NUR CREW', w / 2, h * 0.55, w - 16);
  });
  at('wcDoor', (w, h) => {
    c.fillStyle = '#3b4a6a';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#f2f4f8';
    c.font = `900 26px ${FONT}`;
    c.fillText('WC', w / 2, h * 0.56);
  });
  at('frei', (w, h) => {
    c.fillStyle = '#1f9a52';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#ffffff';
    c.font = `900 17px ${FONT}`;
    c.fillText('FREI', w / 2, h * 0.58);
  });
  at('besetzt', (w, h) => {
    c.fillStyle = '#b5352c';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#ffffff';
    c.font = `900 17px ${FONT}`;
    c.fillText('BESETZT', w / 2, h * 0.58);
  });
  const label = (name: string, text: string): void => at(name, (w, h) => {
    c.fillStyle = '#f1efe6';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#27304a';
    c.fillRect(0, 0, w, 6);
    c.font = `700 17px ${FONT}`;
    c.fillText(text, w / 2, h * 0.62, w - 8);
  });
  label('boxA', 'KAFFEE');
  label('boxB', 'TEE');
  label('boxC', 'FLUG 303');
  at('waste', (w, h) => {
    c.fillStyle = '#d7d9dd';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#39404e';
    c.font = `700 17px ${FONT}`;
    c.fillText('ABFALL', w / 2, h * 0.58);
  });
  // a generic placard: three small pictogram boxes and lines of "text"
  at('placard', (w, h) => {
    c.fillStyle = '#f3f3ef';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#b5352c';
    c.fillRect(0, 0, w, 12);
    c.fillStyle = '#3d4658';
    for (let i = 0; i < 3; i++) c.fillRect(8 + i * 29, 20, 22, 18);
    c.fillStyle = '#9097a5';
    for (let i = 0; i < 3; i++) c.fillRect(8, 44 + i * 6, w - 16 - i * 14, 2.5);
  });
  at('white', (w, h) => { c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h); });
}

let atlas: THREE.CanvasTexture | null = null;
function texture(): THREE.CanvasTexture {
  if (!atlas) atlas = drawTexture(SIZE, SIZE, (c) => draw(c));
  return atlas;
}

let glowMat: THREE.MeshBasicMaterial | null = null;
/** Lit signs. The colour is the brightness (the light rig sets it); above 1 it blooms. */
export function glowSigns(): THREE.MeshBasicMaterial {
  if (!glowMat) { glowMat = new THREE.MeshBasicMaterial({ color: 0xffffff, map: texture() }); glowMat.name = 'set.signs.glow'; }
  return glowMat;
}

let printMat: THREE.MeshStandardMaterial | null = null;
/** Printed labels and plates. */
export function printSigns(): THREE.MeshStandardMaterial {
  if (!printMat) { printMat = dimmable(new THREE.MeshStandardMaterial({ color: 0xffffff, map: texture(), roughness: 0.55, metalness: 0 }), 'print'); printMat.name = 'set.signs.print'; }
  return printMat;
}

/** A plane (facing +Z) of w x h metres that shows one tile of the sign sheet. */
export function signQuad(name: string, w: number, h: number): THREE.PlaneGeometry {
  const t = TILES[name];
  if (!t) throw new Error(`no sign tile "${name}"`);
  const g = new THREE.PlaneGeometry(w, h);
  const [x, y, tw, th] = t;
  const u0 = (x + 0.75) / SIZE, u1 = (x + tw - 0.75) / SIZE, v1 = 1 - (y + 0.75) / SIZE, v0 = 1 - (y + th - 0.75) / SIZE;
  const uv = g.getAttribute('uv');
  // PlaneGeometry vertices: top-left, top-right, bottom-left, bottom-right
  uv.setXY(0, u0, v1);
  uv.setXY(1, u1, v1);
  uv.setXY(2, u0, v0);
  uv.setXY(3, u1, v0);
  return g;
}
