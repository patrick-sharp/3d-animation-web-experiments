function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (!paused) drive += dt * 1.5 * document.getElementById('speed').value;
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  ctx.lineWidth = 1;
  switch (tab) {
    case 0: {
      mesh();
      gears.forEach(drawGear);
      break
    }
    case 1: {
      drawNautilus();
      break
    }
    case 2: {
      moduleDraw();
      break
    }
    default: throw new Error(`${tab} is not a valid tab`)
  }
  requestAnimationFrame(frame);
}

function resize() {
  const dpr = devicePixelRatio || 1;
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

const tabs = document.querySelectorAll('[data-tab]');
tabs.forEach(b => b.onclick = () => {
  tab = Number(b.dataset.tab);
  drive = 0;
  tabs.forEach(t => t.setAttribute('aria-pressed', t === b));
});

const button = document.getElementById('pause');
const label = () => button.textContent = paused ? 'Play' : 'Pause';
button.onclick = () => { paused = !paused; label(); };

let drag = null;
canvas.onpointerdown = e => { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); };
canvas.onpointerup = canvas.onpointercancel = () => drag = null;
canvas.onpointermove = e => {
  if (!drag) return;
  yaw += (e.clientX - drag[0]) * 0.008;
  pitch = Math.max(-1.5, Math.min(1.5, pitch - (e.clientY - drag[1]) * 0.008));
  drag = [e.clientX, e.clientY];
};
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  zoom = Math.max(0.4, Math.min(4, zoom * Math.exp(-e.deltaY * 0.001)));
}, { passive: false });

addEventListener('resize', resize);
resize();
label();
requestAnimationFrame(frame);
