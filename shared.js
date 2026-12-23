const TAU = Math.PI * 2;
const DEPTH = 4; // gear thickness

let canvas = null;
let ctx = null;

function resize() {
  const dpr = devicePixelRatio || 1;
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function initCanvas() {
  const canvasContainer = document.getElementById("canvas-container");
  canvas = document.createElement("canvas");
  canvasContainer.replaceChildren(canvas);
  canvas.id = "canvas";
}

function initTwoDimensional() {
  canvas = document.getElementById("canvas");
  ctx = canvas.getContext("2d");
  let drag = null;
  canvas.onpointerdown = (e) => {
    drag = [e.clientX, e.clientY];
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointerup = canvas.onpointercancel = () => (drag = null);
  canvas.onpointermove = (e) => {
    if (!drag) return;
    yaw += (e.clientX - drag[0]) * 0.008;
    pitch = Math.max(
      -1.5,
      Math.min(1.5, pitch - (e.clientY - drag[1]) * 0.008),
    );
    drag = [e.clientX, e.clientY];
  };
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      zoom = Math.max(0.4, Math.min(4, zoom * Math.exp(-e.deltaY * 0.001)));
    },
    { passive: false },
  );

  addEventListener("resize", resize);
  resize();
}

// tabs are html element buttons
function stopTab(tab) {
  const attrs = Object.fromEntries(
    Array.from(tab.attributes).map((a) => [a.name, a.value]),
  );
  const tabIdx = Number(attrs["data-tab"]);
  if (typeof tabIdx !== "number") {
    throw new Error(`Tab ${tab} has no 'data-tab' attribute`);
  }
  const frameId = TABS[tabIdx].frameId;
  if (frameId) {
    cancelAnimationFrame(frameId);
  }
  TABS[tabIdx].frameId = null;
}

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
