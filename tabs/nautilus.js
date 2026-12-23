const nautilusGears = {
  type: "twoDimensional",
  name: "Nautilus gears",
  fn: () => requestAnimationFrame(drawNautilus),
  frameId: null,
};
// Nautilus pair: two identical golden (logarithmic) spirals
const K = Math.log((1 + Math.sqrt(5)) / 2) / (Math.PI / 2);
const R0 = 4.5,
  R1 = R0 * Math.exp(K * TAU);
const D = R0 + R1; // pivot distance: contact radii always add to this
const N = 24,
  H = 0.9; // tooth count and tooth height
const nautilus = [];
for (let i = 0; i <= 480; i++) {
  const s = i / 480; // fraction of the arc length
  const r = R0 + s * (R1 - R0);
  const a = Math.log(r / R0) / K;
  // odd wave, so one gear's teeth fill the other's gaps
  const h =
    (H * Math.max(-1, Math.min(1, 1.6 * Math.sin(TAU * N * s)))) /
    Math.hypot(1, K);
  nautilus.push([
    (r + h) * Math.cos(a) + h * K * Math.sin(a),
    (r + h) * Math.sin(a) - h * K * Math.cos(a),
  ]);
}

function drawNautilus(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (!paused) drive += dt * 1.5 * document.getElementById("speed").value;

  ctx.clearRect(0, 0, innerWidth, innerHeight);
  ctx.lineWidth = 1;

  const alpha = drive % TAU; // contact angle on the left gear
  const r = R0 * Math.exp(K * alpha);
  const beta = Math.log((D - r) / R0) / K; // matching angle on the right gear
  [
    [-D / 2, -alpha, colors[0]],
    [D / 2, Math.PI - beta, colors[3]],
  ].forEach(([x, turn, color]) => {
    const place = ([px, py]) => [
      x + px * Math.cos(turn) - py * Math.sin(turn),
      py * Math.cos(turn) + px * Math.sin(turn),
    ];
    const hub = Array.from({ length: 32 }, (_, i) =>
      place([1.8 * Math.cos((i * TAU) / 32), 1.8 * Math.sin((i * TAU) / 32)]),
    );
    const outline = nautilus.map(place);
    ctx.strokeStyle = color;
    for (const z of [-DEPTH / 2, DEPTH / 2]) {
      ctx.globalAlpha = z < 0 ? 0.4 : 1;
      for (const ring of [outline, hub])
        line(
          ring.map((p) => project(...p, z)),
          true,
        );
    }
    ctx.globalAlpha = 0.45;
    for (const p of [
      ...outline.filter((_, i) => i % 5 === 0),
      ...hub.filter((_, i) => i % 4 === 0),
    ])
      line([project(...p, -DEPTH / 2), project(...p, DEPTH / 2)]);
    ctx.globalAlpha = 1;
  });
  nautilusGears.frameId = requestAnimationFrame(drawNautilus);
}
