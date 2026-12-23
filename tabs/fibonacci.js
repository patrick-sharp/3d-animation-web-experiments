const gearTrain = {
  type: "twoDimensional",
  name: "Gear train",
  fn: () => requestAnimationFrame(drawGearTrain),
  frameId: null,
};

const teeth = [8, 13, 21, 34, 55];
const turns = [0, 90, 180, 260].map((d) => (d * Math.PI) / 180); // spiral layout

// With module 1, pitch radius is N / 2
const gears = teeth.map((n, i) => ({
  n,
  r: n / 2,
  color: colors[i],
  x: 0,
  y: 0,
  a: 0,
}));
for (let i = 1; i < gears.length; i++) {
  const p = gears[i - 1],
    g = gears[i],
    d = p.r + g.r,
    t = turns[i - 1];
  g.x = p.x + d * Math.cos(t);
  g.y = p.y + d * Math.sin(t);
}
// Center the whole train
const mid = (axis) => {
  const lo = Math.min(...gears.map((g) => g[axis] - g.r));
  const hi = Math.max(...gears.map((g) => g[axis] + g.r));
  return (lo + hi) / 2;
};
const cx = mid("x"),
  cy = mid("y");
gears.forEach((g) => {
  g.x -= cx;
  g.y -= cy;
});

// Set each gear's angle so its teeth sit in its neighbor's gaps
function mesh() {
  gears[0].a = drive;
  for (let i = 1; i < gears.length; i++) {
    const p = gears[i - 1],
      g = gears[i],
      t = turns[i - 1];
    const u = ((t - p.a) * p.n) / TAU;
    g.a = t + Math.PI - ((0.5 - u) * TAU) / g.n;
  }
}

function drawGear(g) {
  const outline = [];
  for (let k = 0; k < g.n; k++) {
    // [offset in teeth, radius]
    for (const [o, r] of [
      [-0.32, g.r - 1.2],
      [-0.15, g.r + 0.9],
      [0.15, g.r + 0.9],
      [0.32, g.r - 1.2],
    ]) {
      const a = g.a + ((k + o) * TAU) / g.n;
      outline.push([g.x + r * Math.cos(a), g.y + r * Math.sin(a)]);
    }
  }
  const circle = (r) =>
    Array.from({ length: 32 }, (_, i) => [
      g.x + r * Math.cos(g.a + (i * TAU) / 32),
      g.y + r * Math.sin(g.a + (i * TAU) / 32),
    ]);
  const hub = circle(g.r * 0.2),
    rim = circle(g.r * 0.7);

  ctx.strokeStyle = g.color;
  for (const z of [-DEPTH / 2, DEPTH / 2]) {
    ctx.globalAlpha = z < 0 ? 0.4 : 1;
    for (const ring of [outline, hub, rim])
      line(
        ring.map((p) => project(...p, z)),
        true,
      );
    for (let i = 0; i < 32; i += 32 / 4)
      line([project(...hub[i], z), project(...rim[i], z)]);
  }
  ctx.globalAlpha = 0.45;
  for (const p of [...outline, ...hub.filter((_, i) => i % 4 === 0)])
    line([project(...p, -DEPTH / 2), project(...p, DEPTH / 2)]);
  ctx.globalAlpha = 1;
}

function drawGearTrain(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (!paused) drive += dt * 1.5 * document.getElementById("speed").value;

  ctx.clearRect(0, 0, innerWidth, innerHeight);
  ctx.lineWidth = 1;

  mesh();
  gears.forEach(drawGear);
  gearTrain.frameId = requestAnimationFrame(drawGearTrain);
}
