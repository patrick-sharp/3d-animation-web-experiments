const TABS = {
  0: {
    type: "twoDimensional",
    name: "Gear train",
    fn: drawGearTrain,
  },
  1: {
    type: "twoDimensional",
    name: "Nautilus gears",
    fn: drawNautilus,
  },
  2: gyroidResonance,
  3: quantumNebula,
};

// kind of a hack but w/e
let frameId = 0;

// request animation frame only if one isn't already requested
function schedule() {
  if (!frameId) frameId = requestAnimationFrame(frame);
}

function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (!paused) drive += dt * 1.5 * document.getElementById("speed").value;
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  ctx.lineWidth = 1;
  if (!TABS[tab]) {
    throw new Error(`${tab} is not a valid tab`);
  }
  const twoDimensionalCanvas = document.getElementById("c");
  const gpuCanvas = document.getElementById("gpuCanvas");
  const panel = document.getElementById("panel");
  switch (TABS[tab].type) {
    case "twoDimensional": {
      twoDimensionalCanvas.hidden = false;
      gpuCanvas.hidden = true;
      panel.hidden = false;
      break;
    }
    case "nullGraph": {
      twoDimensionalCanvas.hidden = true;
      gpuCanvas.hidden = false;
      panel.hidden = true;
      break;
    }
    default: {
      throw new Error(`${TABS[tab].type} is not a valid tab type`);
    }
  }

  const {fn, name} = TABS[tab]
  if (!fn) {
    const msg = `No draw function for tab ${tab} named "${name}"`
    setErrorBanner(msg)
    frameId = 0; // so that clicking a new tab will reset properly.
    return
  }
  TABS[tab].fn();
  requestAnimationFrame(frame);
}

function resize() {
  const dpr = devicePixelRatio || 1;
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

const tabs = document.querySelectorAll("[data-tab]");
tabs.forEach((b) => {
  b.onclick = () => {
    tab = Number(b.dataset.tab);
    drive = 0;
    tabs.forEach((t) => {
      t.setAttribute("aria-pressed", t === b);
    });
    hideErrorBanner();
    // allows recovery from errors while being idempotent
    schedule();
  };
});

const button = document.getElementById("pause");
const label = () => (button.textContent = paused ? "Play" : "Pause");
button.onclick = () => {
  paused = !paused;
  label();
};

let drag = null;
canvas.onpointerdown = (e) => {
  drag = [e.clientX, e.clientY];
  canvas.setPointerCapture(e.pointerId);
};
canvas.onpointerup = canvas.onpointercancel = () => (drag = null);
canvas.onpointermove = (e) => {
  if (!drag) return;
  yaw += (e.clientX - drag[0]) * 0.008;
  pitch = Math.max(-1.5, Math.min(1.5, pitch - (e.clientY - drag[1]) * 0.008));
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
label();
requestAnimationFrame(frame);
