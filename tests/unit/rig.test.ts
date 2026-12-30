import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Animator } from '../../src/rig/animator';
import { blocked, mirrorPose, sample } from '../../src/rig/clip';
import { Limb } from '../../src/rig/ik';
import { Rig, type BoneDef } from '../../src/rig/rig';
import { Rope, SpringBone } from '../../src/rig/secondary';

const BONES: BoneDef[] = [
  { name: 'root', at: [0, 0, 0] },
  { name: 'pelvis', parent: 'root', at: [0, 1, 0] },
  { name: 'legL', parent: 'pelvis', at: [0.1, 0, 0] },
  { name: 'shinL', parent: 'legL', at: [0, -0.45, 0] },
  { name: 'footL', parent: 'shinL', at: [0, -0.45, 0] },
  { name: 'armL', parent: 'pelvis', at: [0.2, 0.5, 0], rot: [0, 0, 20] },
  { name: 'foreL', parent: 'armL', at: [0, -0.3, 0] },
  { name: 'handL', parent: 'foreL', at: [0, -0.3, 0] },
];

describe('rig', () => {
  it('applies rotation deltas in degrees on top of the rest pose', () => {
    const rig = new Rig('t', BONES);
    const clip = blocked('nod', 1, [[0, { 'pelvis.rx': 0 }, 'linear'], [1, { 'pelvis.rx': 90 }]]);
    const anim = new Animator(rig, [clip]);
    void anim.play('nod', { fade: 0 });
    anim.update(1);
    rig.pose.reset();
    anim.evaluate(rig.pose);
    rig.apply();
    rig.root.updateMatrixWorld(true);
    // rx > 0 swings a hanging limb backward: the knee, 0.45 below the hip, ends up behind it
    const knee = rig.bone('shinL').getWorldPosition(new THREE.Vector3());
    expect(knee.z).toBeCloseTo(-0.45, 4);
    expect(knee.y).toBeCloseTo(1, 4);
  });

  it('refuses clips that key bones the rig does not have', () => {
    const rig = new Rig('t', BONES);
    expect(() => new Animator(rig, [blocked('x', 1, [[0, { 'tail.rx': 10 }]])])).toThrow(/no bone "tail"/);
  });

  it('samples keys with easing and loop wrap', () => {
    const keys = [{ t: 0, v: 0, e: 'linear' as const }, { t: 1, v: 10, e: 'linear' as const }];
    expect(sample(keys, 0.5)).toBeCloseTo(5);
    expect(sample(keys, 2)).toBe(10);
    // looping over 2 s: after the last key the value eases back to the first
    expect(sample(keys, 1.5, 2)).toBeCloseTo(5);
  });

  it('mirrors a pose left to right', () => {
    const m = mirrorPose({ armL: [10, 20, 30], '@ik.armL': 1 });
    expect(m['armR.rx']).toBe(10);
    expect(m['armR.ry']).toBe(-20);
    expect(m['armR.rz']).toBe(-30);
    expect(m['@ik.armL']).toBe(1);
  });

  it('runs onEnd inside the update that finishes a clip, so chains survive a skip', () => {
    const rig = new Rig('t', BONES);
    const anim = new Animator(rig, [
      blocked('a', 0.5, [[0, { 'pelvis.rx': 0 }], [0.5, { 'pelvis.rx': 10 }]]),
      blocked('b', 1, [[0, { 'pelvis.rx': 20 }], [1, { 'pelvis.rx': 20 }]], { loop: true }),
    ]);
    void anim.play('a', { fade: 0, onEnd: () => void anim.play('b', { fade: 0 }) });
    for (let i = 0; i < 40; i++) anim.update(1 / 60);
    expect(anim.current()).toBe('b');
  });
});

describe('cross-fades', () => {
  const sitA = blocked('sitA', 1, [[0, { 'pelvis.y': -0.4, 'legL.rx': -80, '@seat': 1 }]], { loop: true });
  const sitB = blocked('sitB', 1, [[0, { 'pelvis.y': -0.4, 'armL.rx': -30, '@seat': 1 }]], { loop: true });
  const at = (anim: Animator, rig: Rig, bone: string, ch: 'rx' | 'y'): number => {
    rig.pose.reset();
    anim.evaluate(rig.pose);
    return rig.pose.get(rig.boneIndex(bone), ch);
  };

  it('holds what both clips agree on, and fades what only one of them keys', () => {
    const rig = new Rig('t', BONES);
    const anim = new Animator(rig, [sitA, sitB]);
    void anim.play('sitA', { fade: 0 });
    anim.update(0.1);
    void anim.play('sitB', { fade: 1 });
    for (const t of [0.25, 0.5, 0.75]) {
      anim.update(0.25);
      // the hips stay down the whole way: no dip toward standing in the middle
      expect(at(anim, rig, 'pelvis', 'y')).toBeCloseTo(-0.4, 5);
      expect(rig.pose.params['seat']).toBeCloseTo(1, 5);
      // the leg only sitA bends straightens, the arm only sitB lifts comes up, both linearly
      expect(at(anim, rig, 'legL', 'rx')).toBeCloseTo((-80 * (1 - t) * Math.PI) / 180, 4);
      expect(at(anim, rig, 'armL', 'rx')).toBeCloseTo((-30 * t * Math.PI) / 180, 4);
    }
    anim.update(0.3);
    expect(at(anim, rig, 'legL', 'rx')).toBeCloseTo(0, 5);
    expect(at(anim, rig, 'armL', 'rx')).toBeCloseTo((-30 * Math.PI) / 180, 5);
  });

  it('an overlay that is replaced by another keeps covering the base in between', () => {
    const rig = new Rig('t', BONES);
    const drop = blocked('drop', 1, [[0, { 'armL.rx': 60 }]], { loop: true });
    const hang = blocked('hang', 1, [[0, { 'armL.rx': 60 }]], { loop: true });
    const anim = new Animator(rig, [sitB, drop, hang]);
    void anim.play('sitB', { fade: 0 });
    void anim.play('drop', { layer: 'arm', fade: 0 });
    anim.update(0.1);
    void anim.play('hang', { layer: 'arm', fade: 0.4 });
    anim.update(0.2);
    expect(at(anim, rig, 'armL', 'rx')).toBeCloseTo((60 * Math.PI) / 180, 5);
  });
});

describe('two-bone IK', () => {
  const setup = (): { rig: Rig; leg: Limb; arm: Limb } => {
    const rig = new Rig('t', BONES);
    rig.apply();
    rig.root.updateMatrixWorld(true);
    return {
      rig,
      leg: new Limb(rig, { name: 'legL', upper: 'legL', lower: 'shinL', end: 'footL', pole: [0, 0.7, 1] }),
      arm: new Limb(rig, { name: 'armL', upper: 'armL', lower: 'foreL', end: 'handL', pole: [0.3, 0, -1] }),
    };
  };

  it('puts the end bone on a reachable target', () => {
    const { rig, leg } = setup();
    // target in the space of the upper bone's parent (the pelvis)
    for (const t of [[0.1, -0.7, 0.2], [0.25, -0.4, 0.5], [0.0, -0.6, -0.3], [0.1, 0.0, 0.6]] as const) {
      const target = new THREE.Vector3(...t);
      leg.solve(target);
      rig.root.updateMatrixWorld(true);
      const foot = rig.bone('footL').getWorldPosition(new THREE.Vector3());
      rig.bone('pelvis').worldToLocal(foot);
      expect(foot.distanceTo(target)).toBeLessThan(1e-3);
    }
  });

  it('bends the knee toward the pole', () => {
    const { rig, leg } = setup();
    leg.solve(new THREE.Vector3(0.1, -0.6, 0));
    rig.root.updateMatrixWorld(true);
    const knee = rig.bone('shinL').getWorldPosition(new THREE.Vector3());
    expect(knee.z).toBeGreaterThan(0.1);
  });

  it('stretches toward a target that is out of reach instead of breaking', () => {
    const { rig, leg } = setup();
    leg.solve(new THREE.Vector3(0.1, -3, 0));
    rig.root.updateMatrixWorld(true);
    const foot = rig.bone('footL').getWorldPosition(new THREE.Vector3());
    expect(Number.isFinite(foot.x + foot.y + foot.z)).toBe(true);
    expect(foot.y).toBeCloseTo(1 - 0.9, 2);
  });

  it('works on a limb whose rest pose is rotated, and blends from the FK pose by weight', () => {
    const { rig, arm } = setup();
    const before = rig.bone('handL').getWorldPosition(new THREE.Vector3());
    const target = new THREE.Vector3(0.3, 0.6, 0.35);
    arm.solve(target, 0);
    rig.root.updateMatrixWorld(true);
    expect(rig.bone('handL').getWorldPosition(new THREE.Vector3()).distanceTo(before)).toBeLessThan(1e-6);
    arm.solve(target, 1);
    rig.root.updateMatrixWorld(true);
    const hand = rig.bone('handL').getWorldPosition(new THREE.Vector3());
    rig.bone('pelvis').worldToLocal(hand);
    expect(hand.distanceTo(target)).toBeLessThan(1e-3);
  });
});

describe('secondary motion', () => {
  it('a spring bone follows its parent and comes to rest', () => {
    const parent = new THREE.Group();
    const bone = new THREE.Group();
    parent.add(bone);
    const s = new SpringBone(bone, [0, 0.3, 0], { freq: 3, zeta: 0.5, limit: 40 });
    parent.updateMatrixWorld(true);
    s.step(0);
    parent.position.x = 0.5; // the parent jumps sideways
    let maxLean = 0;
    for (let i = 0; i < 240; i++) {
      bone.quaternion.identity();
      parent.updateMatrixWorld(true);
      s.step(1 / 60);
      maxLean = Math.max(maxLean, 2 * Math.acos(Math.min(1, Math.abs(bone.quaternion.w))));
    }
    expect(maxLean).toBeGreaterThan(0.2);
    expect(maxLean).toBeLessThanOrEqual(40 * Math.PI / 180 + 1e-3);
    // settled: back in line with the parent
    expect(2 * Math.acos(Math.min(1, Math.abs(bone.quaternion.w)))).toBeLessThan(0.02);
  });

  it('a rope keeps its ends on the sockets and settles on its rest curve', () => {
    const a = new THREE.Group(), b = new THREE.Group();
    b.position.set(0.4, 0, 0);
    a.updateMatrixWorld(true);
    b.updateMatrixWorld(true);
    const rope = new Rope({ on: a, at: new THREE.Vector3(), out: new THREE.Vector3(0, 0.3, 0) }, { on: b, at: new THREE.Vector3(), out: new THREE.Vector3(0, 0.3, 0) }, 9);
    rope.step(0);
    const mid0 = rope.points[4].clone();
    expect(mid0.y).toBeGreaterThan(0.15); // an arch
    b.position.x = 0.6;
    b.updateMatrixWorld(true);
    for (let i = 0; i < 300; i++) rope.step(1 / 60);
    expect(rope.points[0].distanceTo(new THREE.Vector3())).toBeLessThan(1e-9);
    expect(rope.points[8].distanceTo(new THREE.Vector3(0.6, 0, 0))).toBeLessThan(1e-9);
    expect(rope.points[4].x).toBeCloseTo(0.3, 2);
  });

  it('is deterministic: the same steps give the same hose', () => {
    const run = (): number[] => {
      const a = new THREE.Group(), b = new THREE.Group();
      b.position.set(0.4, 0.1, 0);
      const rope = new Rope({ on: a, at: new THREE.Vector3(), out: new THREE.Vector3(0, 0.3, 0) }, { on: b, at: new THREE.Vector3(), out: new THREE.Vector3(0, 0.2, 0.1) }, 9);
      a.updateMatrixWorld(true);
      b.updateMatrixWorld(true);
      rope.step(0);
      for (let i = 0; i < 90; i++) {
        a.position.x = Math.sin(i * 0.1) * 0.2;
        a.updateMatrixWorld(true);
        rope.step(1 / 60);
      }
      return rope.points.flatMap((p) => [p.x, p.y, p.z]);
    };
    expect(run()).toEqual(run());
  });
});
