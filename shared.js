const canvas = document.getElementById("c");
const ctx = canvas.getContext("2d");
const TAU = Math.PI * 2;
const DEPTH = 4; // gear thickness

const colors = ["#ffd27a", "#ff9e7a", "#9fe0c4", "#8ec5ff", "#d3b3ff"];

let yaw = -0.35,
  pitch = -0.7,
  zoom = 1,
  drive = 0,
  last = 0,
  tab = 0;
let paused = matchMedia("(prefers-reduced-motion: reduce)").matches;

function project(x, y, z) {
  const x1 = x * Math.cos(yaw) - y * Math.sin(yaw);
  const y1 = x * Math.sin(yaw) + y * Math.cos(yaw);
  const y2 = y1 * Math.cos(pitch) - z * Math.sin(pitch);
  const z2 = y1 * Math.sin(pitch) + z * Math.cos(pitch);
  const persp = 220 / (220 - z2);
  const s = (Math.min(innerWidth, innerHeight) / 100) * zoom * persp;
  return [innerWidth / 2 + x1 * s, innerHeight / 2 + y2 * s];
}

function line(points, close) {
  ctx.beginPath();
  points.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p)));
  if (close) ctx.closePath();
  ctx.stroke();
}
