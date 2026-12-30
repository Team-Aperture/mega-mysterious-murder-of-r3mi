import * as THREE from 'three';
import { disc, group, lathe, mesh, tube } from '../three/geo';
import { drawTexture } from '../three/materials';
import { bake, dimmable, fabric, paint, rbox, scaleUv, shadows, slab } from './kit';

/**
 * Loose props of Kapitel 0, built to real size. Each function returns a group whose origin is
 * the middle of its base (it stands or lies on y = 0), baked down to one mesh per material.
 */
const FONT = 'Arial, Helvetica, sans-serif';
const HAND = '"Segoe Print", "Bradley Hand", "Comic Sans MS", "Chalkboard SE", cursive';

function paper(tex: THREE.Texture): THREE.MeshStandardMaterial {
  return dimmable(new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex, roughness: 0.82, metalness: 0 }), 'paper');
}

/** A sheet lying flat: printed on top, plain underneath. `sag` lets its near end hang over an edge (metres). */
function sheet(w: number, d: number, tex: THREE.Texture, sag = 0): THREE.Group {
  const g = new THREE.Group();
  const p = new THREE.PlaneGeometry(w, d, 1, sag ? 8 : 1);
  p.rotateX(-Math.PI / 2);
  if (sag) {
    const a = p.getAttribute('position');
    for (let i = 0; i < a.count; i++) {
      const t = Math.max(0, a.getZ(i) / (d / 2));
      a.setY(i, -sag * t * t);
    }
    p.computeVertexNormals();
  }
  mesh(p, paper(tex), g, [0, 0.0006, 0]);
  // the same sheet seen from below
  mesh(p, backSide(), g, [0, 0.0006, 0]).castShadow = false;
  return g;
}
let backMat: THREE.MeshStandardMaterial | null = null;
function backSide(): THREE.MeshStandardMaterial {
  if (!backMat) backMat = dimmable(new THREE.MeshStandardMaterial({ color: 0xf1efe8, roughness: 0.85, metalness: 0, side: THREE.BackSide }), 'paperback');
  return backMat;
}

/** A paper cup of coffee. The surface of the coffee is a flat dark disc: nothing moves it. */
export function coffeeCup(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'coffeeCup';
  const white = paint(0xf4f2ec, 'matte');
  lathe(white, g, [[0, 0], [0.0285, 0], [0.039, 0.09], [0.0398, 0.0935], [0.0372, 0.0938], [0.0356, 0.0795]], 20);
  // a kraft sleeve, and the rolled rim
  lathe(paint(0xb48d5c, 'matte'), g, [[0.0318, 0.026], [0.0326, 0.0255], [0.0372, 0.066], [0.0364, 0.0665]], 20).castShadow = false;
  mesh(new THREE.TorusGeometry(0.0392, 0.0022, 6, 20), white, g, [0, 0.0928, 0], [90, 0, 0]).castShadow = false;
  const coffee = mesh(new THREE.CircleGeometry(0.0358, 20), paint(0x1b0e07, 'gloss'), g, [0, 0.0805, 0], [-90, 0, 0]);
  coffee.castShadow = false;
  coffee.name = 'coffee';
  shadows(g, true);
  bake(g, 'cup');
  return g;
}
/** Height of the coffee's surface above the base of the cup. */
export const COFFEE_LEVEL = 0.0805;

/** A flat round tin, lid on, with a white sticker that says PFEFFERMINZ. */
export function mintTin(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'mintTin';
  const r = 0.0325;
  const tin = paint(0xb9bec6, 'metal');
  lathe(tin, g, [[0, 0], [r - 0.002, 0], [r, 0.002], [r, 0.0085], [r + 0.0008, 0.0092], [r + 0.0008, 0.0165], [r - 0.0015, 0.0185], [0, 0.0185]], 28);
  const label = drawTexture(256, 256, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.fillStyle = '#f6f3e8';
    c.beginPath();
    c.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#2f7d4c';
    c.lineWidth = 7;
    c.beginPath();
    c.arc(w / 2, h / 2, w / 2 - 14, 0, Math.PI * 2);
    c.stroke();
    c.save();
    c.translate(w / 2, h / 2);
    c.rotate(-0.09);
    c.fillStyle = '#1e2a22';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `900 31px ${FONT}`;
    c.fillText('PFEFFERMINZ', 0, 2, w - 44);
    c.fillStyle = '#2f7d4c';
    c.fillRect(-78, 26, 156, 5);
    c.fillRect(-78, -33, 156, 5);
    c.font = `700 17px ${FONT}`;
    c.fillText('extra frisch', 0, 52);
    // a small leaf
    c.beginPath();
    c.ellipse(0, -62, 22, 10, -0.4, 0, Math.PI * 2);
    c.fill();
    c.restore();
  });
  const sticker = mesh(new THREE.CircleGeometry(0.0272, 28), dimmable(new THREE.MeshStandardMaterial({ color: 0xffffff, map: label, roughness: 0.75, metalness: 0 }), 'sticker'), g, [0, 0.0188, 0], [-90, 0, 0]);
  sticker.castShadow = false;
  shadows(g, true);
  bake(g, 'tin');
  return g;
}

/** A pale green effervescent tablet, 1.6 cm across. */
export function tablet(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'tablet';
  const r = 0.008;
  lathe(paint(0xcfeac6, 'matte'), g, [[0, 0], [r - 0.001, 0], [r, 0.001], [r, 0.004], [r - 0.001, 0.005], [0, 0.005]], 16);
  slab(paint(0xa9cf9f, 'matte'), g, [0, 0.0051, 0], r * 1.7, 0.0003, 0.0009).castShadow = false;
  shadows(g, true);
  bake(g, 'tablet');
  return g;
}

/** ICH's boarding pass: a card of 8 x 18 cm. */
export function boardingPass(): THREE.Group {
  const tex = drawTexture(512, 228, (c, w, h) => {
    c.fillStyle = '#f5f2e8';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#1f2f5e';
    c.fillRect(0, 0, w, 44);
    c.fillStyle = '#f5f2e8';
    c.textBaseline = 'middle';
    c.textAlign = 'left';
    c.font = `900 26px ${FONT}`;
    c.fillText('BORDKARTE', 18, 23);
    c.textAlign = 'right';
    c.font = `700 18px ${FONT}`;
    c.fillText('BOARDING PASS', w - 150, 24);
    c.fillStyle = '#1b1d24';
    c.textAlign = 'left';
    c.font = `900 40px ${FONT}`;
    c.fillText('FLUG 303', 18, 84);
    c.font = `900 34px ${FONT}`;
    c.fillText('SITZ 15C', 18, 132);
    c.font = `700 27px ${FONT}`;
    c.fillText('NAME: ICH', 18, 176);
    c.font = `700 15px ${FONT}`;
    c.fillStyle = '#5a6072';
    c.fillText('GATE A3 · BOARDING 21:40', 18, 209);
    // the stub with a barcode
    c.strokeStyle = '#8a8f9c';
    c.setLineDash([6, 5]);
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(w - 136, 0);
    c.lineTo(w - 136, h);
    c.stroke();
    c.setLineDash([]);
    c.fillStyle = '#f5f2e8';
    c.textAlign = 'center';
    c.font = `900 20px ${FONT}`;
    c.fillText('303', w - 68, 23);
    c.fillStyle = '#1b1d24';
    c.font = `900 30px ${FONT}`;
    c.fillText('15C', w - 68, 78);
    let x = w - 122;
    const bars = [3, 1, 2, 1, 1, 3, 2, 1, 3, 1, 1, 2, 3, 1, 2, 2, 1, 3, 1, 2, 1, 1, 3, 2, 1, 2];
    bars.forEach((bw, i) => { if (i % 2 === 0) c.fillRect(x, 104, bw * 2.2, 96); x += bw * 2.2; });
  });
  const g = sheet(0.18, 0.08, tex);
  g.name = 'boardingPass';
  return g;
}

/** Form 303-T: an A4 sheet with lines to fill in and a box for the stamp. */
export function form303(): THREE.Group {
  const tex = drawTexture(362, 512, (c, w, h) => {
    c.fillStyle = '#f7f5ee';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#1b1d24';
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.font = `900 30px ${FONT}`;
    c.fillText('FORMULAR 303-T', 26, 44);
    c.font = `700 13px ${FONT}`;
    c.fillStyle = '#4d5364';
    c.fillText('Meldung eines außerordentlichen Vorfalls', 26, 72);
    c.fillText('In dreifacher Ausfertigung.', 26, 90);
    c.fillStyle = '#1b1d24';
    c.fillRect(26, 104, w - 52, 3);
    const rows = ['Flug', 'Reihe / Platz', 'Art des Vorfalls', 'Gemeldet von', 'Uhrzeit'];
    rows.forEach((r, i) => {
      const y = 138 + i * 44;
      c.font = `700 14px ${FONT}`;
      c.fillStyle = '#1b1d24';
      c.fillText(r, 26, y);
      c.fillStyle = '#9aa0ad';
      c.fillRect(150, y + 9, w - 176, 1.5);
    });
    // section 4 and the stamp box
    c.font = `700 12px ${FONT}`;
    c.fillStyle = '#4d5364';
    c.fillText('Abschnitt 4: Der Fundort ist von einer', 26, 372);
    c.fillText('unbeteiligten Person in Augenschein zu nehmen.', 26, 388);
    for (let i = 0; i < 3; i++) { c.fillStyle = '#9aa0ad'; c.fillRect(26, 418 + i * 24, 170, 1.5); }
    c.strokeStyle = '#1b1d24';
    c.lineWidth = 2.5;
    c.strokeRect(w - 138, 404, 110, 82);
    c.font = `700 12px ${FONT}`;
    c.fillStyle = '#8a8f9c';
    c.textAlign = 'center';
    c.fillText('STEMPEL', w - 83, 445);
  });
  const g = sheet(0.21, 0.297, tex);
  g.name = 'form303';
  return g;
}

/** R-3MI's packing list, in his own hand. It hangs a little over the edge it lies on. */
export function packingList(): THREE.Group {
  const tex = drawTexture(362, 512, (c, w, h) => {
    c.fillStyle = '#fbf8ee';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(90,120,190,0.35)';
    c.lineWidth = 1.2;
    for (let y = 96; y < h - 20; y += 34) { c.beginPath(); c.moveTo(18, y); c.lineTo(w - 18, y); c.stroke(); }
    c.strokeStyle = 'rgba(200,80,80,0.4)';
    c.beginPath(); c.moveTo(46, 0); c.lineTo(46, h); c.stroke();
    c.fillStyle = '#1d2c4f';
    c.textAlign = 'left';
    c.textBaseline = 'alphabetic';
    c.font = `700 38px ${HAND}`;
    c.fillText('PACKLISTE', 58, 62);
    c.fillRect(58, 70, 214, 3);
    const items = ['Eimer (für den Strand,', '  wir vertragen uns wieder)', 'Schaufel', 'Sonnenhut', 'PFEFFERMINZ', '  (WICHTIG!!!)'];
    items.forEach((t, i) => {
      const y = 124 + i * 34 + (i > 1 ? 8 : 0) + (i > 3 ? 8 : 0);
      c.font = `${t.startsWith('PFEFFER') || t.includes('WICHTIG') ? 700 : 400} ${t.startsWith('  ') ? 21 : 25}px ${HAND}`;
      if (!t.startsWith('  ')) {
        c.strokeStyle = '#1d2c4f';
        c.lineWidth = 2;
        c.strokeRect(58, y - 17, 16, 16);
        if (i !== 4) { c.beginPath(); c.moveTo(60, y - 9); c.lineTo(66, y - 3); c.lineTo(76, y - 20); c.stroke(); }
      }
      c.fillText(t.trim(), t.startsWith('  ') ? 92 : 84, y, w - 100);
    });
    c.strokeStyle = '#b8362c';
    c.lineWidth = 3;
    c.beginPath();
    c.ellipse(190, 304, 128, 44, -0.03, 0, Math.PI * 2);
    c.stroke();
  });
  const g = sheet(0.148, 0.21, tex, 0.05);
  g.name = 'packingList';
  return g;
}

/** R-3MI's travel bag: a soft green-grey duffel, unzipped. About 40 cm long (along X), 30 cm high. */
export function travelBag(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'travelBag';
  const canvas = fabric(0x6f7d68, 0x5a6856, 'duffel');
  const L = 0.4, H = 0.29, W = 0.24;
  // the body: a rounded box that has slumped a little
  const body = rbox(canvas, g, [0, H / 2, 0], L, H, W, 0.1, 3);
  {
    const p = body.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) + H / 2, x = p.getX(i);
      // wider at the bottom, sagging in the middle of the top
      const k = 1 + 0.1 * (1 - y / H);
      p.setZ(i, p.getZ(i) * k);
      p.setX(i, x * (1 + 0.04 * (1 - y / H)));
      if (y > H * 0.7) p.setY(i, p.getY(i) - 0.022 * Math.cos((x / (L / 2)) * Math.PI / 2));
    }
    body.geometry.computeVertexNormals();
    scaleUv(body.geometry, 3);
  }
  const dark = paint(0x3d4639, 'matte');
  const strap = paint(0x4a5545, 'matte');
  // end panels and the bands that carry the handles
  for (const s of [1, -1]) {
    rbox(dark, g, [s * (L / 2 - 0.012), H * 0.5, 0], 0.03, H * 0.62, W * 0.72, 0.012).castShadow = false;
    slab(strap, g, [s * 0.095, H * 0.47, W / 2 + 0.008], 0.034, H * 0.86, 0.004).castShadow = false;
    slab(strap, g, [s * 0.095, H * 0.47, -W / 2 - 0.008], 0.034, H * 0.86, 0.004).castShadow = false;
  }
  // two handles that have fallen to the sides
  for (const s of [1, -1]) {
    const hz = s * (W / 2 + 0.035);
    tube(strap, g, [-0.095, H * 0.86, s * (W / 2 - 0.02)], [-0.07, H * 0.74, hz], 0.008, 0.008, 6);
    tube(strap, g, [-0.07, H * 0.74, hz], [0.07, H * 0.74, hz], 0.009, 0.009, 6);
    tube(strap, g, [0.07, H * 0.74, hz], [0.095, H * 0.86, s * (W / 2 - 0.02)], 0.008, 0.008, 6);
  }
  // the open zip: a dark gap between two toothed edges, and something sandy inside
  slab(paint(0x14160f, 'matte'), g, [0, H - 0.018, 0], L * 0.74, 0.008, 0.056).castShadow = false;
  for (const s of [1, -1]) slab(paint(0xa6a58d, 'steel'), g, [0, H - 0.015, s * 0.031], L * 0.76, 0.006, 0.007).castShadow = false;
  rbox(paint(0xcdb98a, 'matte'), g, [-0.06, H - 0.02, 0], 0.11, 0.018, 0.04, 0.008).castShadow = false;
  rbox(paint(0xb9bec6, 'metal'), g, [L * 0.38, H - 0.012, 0.03], 0.02, 0.006, 0.01, 0.002).castShadow = false;
  // a luggage tag on the near handle
  const tag = group(g, [0.085, H * 0.56, W / 2 + 0.05], [0, 0, 8]);
  slab(paint(0xe9e6dc, 'matte'), tag, [0, 0, 0], 0.045, 0.07, 0.002).castShadow = false;
  disc(paint(0x3d4639, 'matte'), tag, [0, 0.026, 0.0012], 0.004, 0.001, 'z', 0.2, 8).castShadow = false;
  shadows(g, true);
  bake(g, 'bag');
  return g;
}
/** Height of the travel bag (where the packing list lies). */
export const BAG_TOP = 0.275;
