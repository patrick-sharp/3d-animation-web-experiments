const TABS = {
  0: gearTrain,
  1: nautilusGears,
  2: gyroidResonance,
  3: quantumNebula,
  4: stellaratorFlux,
  5: etherealGyroid,
  6: hopfFibration,
  7: iridescentLeviathan,
};

function initTab() {
  initCanvas();
  if (TABS[tab].type === "twoDimensional") {
    initTwoDimensional();
  }

  switch (TABS[tab].type) {
    case "twoDimensional": {
      panel.hidden = false;
      break;
    }
    case "nullGraph": {
      panel.hidden = true;
      break;
    }
    default: {
      throw new Error(`${TABS[tab].type} is not a valid tab type`);
    }
  }

  const { fn, name } = TABS[tab];
  if (!fn) {
    const msg = `No draw function for tab ${tab} named "${name}"`;
    setErrorBanner(msg);
    return;
  }

  TABS[tab].fn();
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
  const panel = document.getElementById("panel");
  switch (TABS[tab].type) {
    case "twoDimensional": {
      panel.hidden = false;
      break;
    }
    case "nullGraph": {
      panel.hidden = true;
      break;
    }
    default: {
      throw new Error(`${TABS[tab].type} is not a valid tab type`);
    }
  }

  const { fn, name } = TABS[tab];
  if (!fn) {
    const msg = `No draw function for tab ${tab} named "${name}"`;
    setErrorBanner(msg);
    frameId = 0; // so that clicking a new tab will reset properly.
    return;
  }
  TABS[tab].fn();
  requestAnimationFrame(frame);
}

const tabs = document.querySelectorAll("[data-tab]");
tabs.forEach((b) => {
  b.onclick = () => {
    tab = Number(b.dataset.tab);
    drive = 0;
    tabs.forEach((t) => {
      stopTab(t);
      t.setAttribute("aria-pressed", t === b);
    });
    hideErrorBanner();
    // allows recovery from errors while being idempotent
    initTab();
  };
});

const button = document.getElementById("pause");
const label = () => (button.textContent = paused ? "Play" : "Pause");
button.onclick = () => {
  paused = !paused;
  label();
};

label();
initTab();
