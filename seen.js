// For tests with several pages: how far a held sheep moves away from the spot that holds it, and turns, as this page shows it, in 1.5 seconds
export async function held(g) {
  const ps = [...g.net.peers.values()], m = ps.find(p => p.who !== 'sheep'), v = g.net.you.limp ? g.net.you : ps.find(p => p.limp); if (!v) return 'nobody held'; let first, q0, off = 0, turn = 0, moved = 0, h0; const ws = g.worldStep;
  await new Promise(done => { const t0 = performance.now(); g.worldStep = dt => { ws(dt); const end = () => { g.worldStep = ws; done(); }; if (!v.limp) return end(); const F = v.hand(m.arms.sides, 0); if (!F || !v.pose) return; const at = g.V(...v.pose.slice(51)).applyQuaternion(F.q).add(F.p), p = v.limp.point(0).sub(at); first ??= p; h0 ??= at; q0 ??= v.limp.parts[0].q.clone(); moved = Math.max(moved, at.distanceTo(h0)); off = Math.max(off, p.distanceTo(first)); turn = Math.max(turn, q0.angleTo(v.limp.parts[0].q)); if (performance.now() - t0 > 1500) end(); }; });
  return { off: +off.toFixed(3), turn: +turn.toFixed(3), handMoved: +moved.toFixed(2), me: !!g.net.you.limp };
}
