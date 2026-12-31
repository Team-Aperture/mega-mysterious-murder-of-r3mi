// The motion probe: finds frames in which a joint jumps. Used by scripts/play.mjs (MOTION=1) and by
// the end-to-end tests. `installMotionProbe` is passed to page.evaluate, so it must not refer to
// anything outside itself.

/**
 * Runs in the page. Wraps every actor's update and, after each simulated step, compares where the
 * elbows, wrists and head are (relative to the body) with the step before. A limb that turns by
 * tens of degrees within one sixtieth of a second is a pop: an IK flip, a goal that changed its
 * frame of reference, a cross-fade through a bad pose. Teleports (the story placing an actor) and
 * skipped scenes are left out.
 */
export function installMotionProbe() {
  const g = window.__game;
  const V3 = g.cabin.group.position.constructor;
  const probe = { hits: [], steps: 0 };
  const DEG = 180 / Math.PI;
  const angle = (a, b) => { const la = a.length(), lb = b.length(); if (la < 1e-4 || lb < 1e-4) return 0; return Math.acos(Math.max(-1, Math.min(1, a.dot(b) / (la * lb)))) * DEG; };
  for (const a of g.actors()) {
    const rig = a.rig;
    const get = (n) => (rig.has(n) ? rig.bone(n) : null);
    const limbs = [];
    for (const side of ['L', 'R']) {
      const up = get('arm' + side), lo = get('fore' + side), end = get('hand' + side);
      if (up && lo && end) limbs.push({ name: 'arm' + side, up, lo, end });
      const lu = get('leg' + side), ll = get('shin' + side), le = get('foot' + side);
      if (lu && ll && le) limbs.push({ name: 'leg' + side, up: lu, lo: ll, end: le });
    }
    const head = get('head');
    const pelvis = get('pelvis') ?? rig.root;
    let prev = null;
    const orig = a.update.bind(a);
    a.update = (dt) => {
      orig(dt);
      if (!(dt > 0)) { prev = null; return; }
      a.root.updateMatrixWorld(true);
      const cur = { p: pelvis.getWorldPosition(new V3()), limbs: [], head: null, x: a.x, z: a.z, y: a.y, h: a.heading };
      // in the actor's own frame: turning on the spot is not a change of pose
      const inv = a.root.quaternion.clone().invert();
      for (const l of limbs) {
        const s = l.up.getWorldPosition(new V3()), e = l.lo.getWorldPosition(new V3()), w = l.end.getWorldPosition(new V3());
        cur.limbs.push({ upper: e.clone().sub(s).applyQuaternion(inv), lower: w.clone().sub(e).applyQuaternion(inv) });
      }
      if (head) { const q = head.getWorldQuaternion(new a.root.quaternion.constructor()); cur.head = new V3(0, 0, 1).applyQuaternion(q).applyQuaternion(inv); }
      probe.steps++;
      if (prev && !g.skipping && !g.dialogue?.skipping) {
        const moved = Math.hypot(cur.x - prev.x, cur.z - prev.z, cur.y - prev.y);
        let turned = Math.abs(cur.h - prev.h) * DEG % 360;
        if (turned > 180) turned = 360 - turned;
        // a turn of the whole body faster than 12 degrees a step is reported as such
        if (turned > 12 && moved < 0.2) probe.hits.push({ who: a.id, what: 'body turn', deg: Math.round(turned), t: 0, clip: a.anim.current() ?? '', over: '', at: 0, phase: g.progress.phase, line: '' });
        if (moved < 0.2 && turned < 30) {
          const hit = (what, deg) => probe.hits.push({
            who: a.id, what, deg: Math.round(deg), t: +(g.clock ?? 0).toFixed(2), clip: a.anim.current() ?? '', over: ['arm', 'act', 'accent'].map((n) => a.anim.current(n)).filter(Boolean).join('+'),
            at: +a.anim.currentTime().toFixed(2), phase: g.progress.phase, line: (document.querySelector('.dlg:not(.out) .txt')?.textContent ?? '').slice(0, 46),
          });
          cur.limbs.forEach((c, i) => {
            const b = prev.limbs[i];
            const up = angle(c.upper, b.upper), lo = angle(c.lower, b.lower);
            // degrees per step: 14 is 840 degrees a second, far beyond any authored gesture here
            if (up > 14) hit(limbs[i].name + ' upper', up);
            if (lo > 18) hit(limbs[i].name + ' lower', lo);
          });
          if (cur.head && prev.head) { const hd = angle(cur.head, prev.head); if (hd > 12) hit('head', hd); }
        }
      }
      prev = cur;
    };
  }
  window.__motion = probe;
}
