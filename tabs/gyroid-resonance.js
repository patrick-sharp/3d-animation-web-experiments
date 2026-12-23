import { NullGraph, Camera } from "https://esm.sh/null-graph@1.0.1";

import {
  Primitives,
  StandardLayout,
} from "https://esm.sh/null-graph@1.0.1/geometry";

const SHADER_BASE = "../shaders/";

const uiState = {
  coreColor: [0.0, 0.8, 1.0],
  exciteColor: [1.0, 0.2, 0.5],
  fractureColor: [3.0, 2.0, 0.5],
  wantsRestart: false,
};

async function setupGyroidResonance(engine, camera, getState) {
  const MAX_INSTANCES = 150000; // number of particles in the simulation.
  const STRIDE = 14; // number of floats associated with each particle.
  // the layout of the floats for each particle is:
  //  0: unused
  //  1: position x
  //  2: position y
  //  3: position z
  //  4: velocity x
  //  5: velocity y
  //  6: velocity z
  //  7: unused
  //  8: unused
  //  9: unused
  // 10: unused
  // 11: color r
  // 12: color g
  // 13: color b

  // Load original WGSL shaders
  const shaderFiles = [
    "gyroid.compute.wgsl",
    "gyroid.render.wgsl",
    "halationScattering.postprocess.wgsl",
  ];

  const shaderSources = await Promise.all(
    shaderFiles.map(async (file) => {
      const response = await fetch(SHADER_BASE + file);

      if (!response.ok) {
        throw new Error(`Failed to load ${file}: ${response.status}`);
      }

      return response.text();
    }),
  );

  const [
    gyroidComputeShader,
    gyroidRenderShader,
    halationScatteringPostProcess,
  ] = shaderSources;

  // Offscreen rendering targets
  const offscreenTexture = engine.device.createTexture({
    size: [2048, 2048],
    format: "rgba16float",
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
  });

  const offscreenDepth = engine.device.createTexture({
    size: [2048, 2048],
    format: "depth24plus",
    usage: GPUTextureUsage.RENDER_ATTACHMENT,
  });

  const sampler = engine.device.createSampler({
    magFilter: "linear",
    minFilter: "linear",
    addressModeU: "clamp-to-edge",
    addressModeV: "clamp-to-edge",
  });

  // Main scene pass
  const scenePass = engine.createPass({
    name: "Gyroid Main Pass",
    isMainScreenPass: false,

    colorAttachments: [
      {
        view: offscreenTexture.createView(),
        clearValue: {
          r: 0.002,
          g: 0.001,
          b: 0.005,
          a: 1.0,
        },
        loadOp: "clear",
        storeOp: "store",
      },
    ],

    depthStencilAttachment: {
      view: offscreenDepth.createView(),
      depthClearValue: 1.0,
      depthLoadOp: "clear",
      depthStoreOp: "store",
    },
  });

  // GPU particle simulation and rendering
  const physicsBatch = engine.createBatch(scenePass, {
    isIndirect: true,
    computeShaderCode: gyroidComputeShader,
    shaderCode: gyroidRenderShader,
    strideFloats: STRIDE,
    maxInstances: MAX_INSTANCES,
    targetFormat: "rgba16float",

    vertexLayouts: [
      {
        arrayStride: 24,
        attributes: [
          {
            shaderLocation: 0,
            offset: 0,
            format: "float32x3",
          },
        ],
      },
    ],
  });

  // Particle geometry
  const pyramidGeom = Primitives.createPyramid(StandardLayout, 1.0, 1.0, 1.0);

  pyramidGeom.upload(engine);

  const initialDrawArgs = new Uint32Array([
    pyramidGeom.indices.length,
    0,
    0,
    0,
    0,
  ]);

  engine.device.queue.writeBuffer(
    physicsBatch.indirectBuffer,
    0,
    initialDrawArgs,
  );

  engine.setBatchGeometry(
    physicsBatch,
    pyramidGeom.vertexBuffer,
    pyramidGeom.indexBuffer,
    pyramidGeom.indices.length,
  );

  // Color parameters
  const paramsBuffer = engine.device.createBuffer({
    size: 48,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    label: "Gyroid Color Params",
  });

  const paramsData = new Float32Array(12);

  engine.attachCustomBindGroup(
    physicsBatch,
    [
      {
        binding: 0,
        resource: { buffer: paramsBuffer },
      },
    ],
    1,
    "compute",
  );

  // Initialize particle positions
  function initializeGyroid() {
    // each particle is represented by 14 floating point numbers.
    // MAX_INSTANCES is the number of particles.
    const initialData = new Float32Array(MAX_INSTANCES * STRIDE);

    for (let i = 0; i < MAX_INSTANCES; i++) {
      const base = i * STRIDE;

      const angle = Math.random() * Math.PI * 2;
      const radius = 80 + (Math.random() - 0.5) * 40;
      const height = (Math.random() - 0.5) * 40;

      initialData[base + 1] = Math.cos(angle) * radius;
      initialData[base + 2] = height;
      initialData[base + 3] = Math.sin(angle) * radius;

      initialData[base + 4] = -Math.sin(angle) * 20;
      initialData[base + 5] = (Math.random() - 0.5) * 10;
      initialData[base + 6] = Math.cos(angle) * 20;
    }

    engine.updateBatchData(physicsBatch, initialData, MAX_INSTANCES);
  }

  initializeGyroid();

  // Post-processing pass
  const postPass = engine.createPass({
    name: "Halation Scattering Pass",
    isMainScreenPass: true,
  });

  const postBatch = engine.createBatch(postPass, {
    shaderCode: halationScatteringPostProcess,
    strideFloats: 1,
    maxInstances: 1,
  });

  engine.attachTextureMaterial(
    postBatch,
    offscreenTexture.createView(),
    sampler,
  );

  const postProcessTimeData = new Float32Array([0]);

  // Mouse interaction
  let mouseX = 0;
  let mouseY = 0;

  function onMouseMove(e) {
    mouseX = (e.clientX / window.innerWidth) * 2.0 - 1.0;
    mouseY = -(e.clientY / window.innerHeight) * 2.0 + 1.0;
  }

  window.addEventListener("mousemove", onMouseMove);

  // Demo update
  return {
    update(simTime) {
      const ui = getState();

      camera.bufferData[19] = simTime;

      // Update colors
      paramsData[0] = ui.coreColor[0];
      paramsData[1] = ui.coreColor[1];
      paramsData[2] = ui.coreColor[2];

      paramsData[4] = ui.exciteColor[0];
      paramsData[5] = ui.exciteColor[1];
      paramsData[6] = ui.exciteColor[2];

      paramsData[8] = ui.fractureColor[0];
      paramsData[9] = ui.fractureColor[1];
      paramsData[10] = ui.fractureColor[2];

      engine.device.queue.writeBuffer(paramsBuffer, 0, paramsData);

      // Restart simulation if requested
      if (ui.wantsRestart) {
        initializeGyroid();
        ui.wantsRestart = false;
      }

      postProcessTimeData[0] = simTime;

      engine.updateBatchData(postBatch, postProcessTimeData, 1);
    },

    // Animated orbit camera
    // camera starts at 0, 40, 160
    // camera rotates in a circle around the origin every 2 * pi / 0.15 = 41.89 time units.
    // time units pass at 0.3 per second, so 41.89 time units is 139.63 seconds
    cameraUpdate(cam, time) {
      const eye = [
        Math.sin(time * 0.15) * 160,
        40 + Math.sin(time * 0.1) * 30,
        Math.cos(time * 0.15) * 160,
      ];

      // camera always looks at the origin
      cam.updateView(eye, [0, 0, 0]);
      camera.bufferData[16] = mouseX;
      camera.bufferData[17] = mouseY;
    },

    destroy() {
      window.removeEventListener("mousemove", onMouseMove);

      paramsBuffer.destroy();
      offscreenTexture.destroy();
      offscreenDepth.destroy();

      engine.clearPasses();
    },
  };
}

// Main initialization
async function main() {
  if (!navigator.gpu) {
    throw new Error(
      "WebGPU is not supported in this browser. Try a recent Chrome or Edge browser.",
    );
  }

  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  const engine = new NullGraph();

  await engine.init(canvas);

  const camera = new Camera(75, canvas.width / canvas.height, 0.1, 1000.0);

  const demo = await setupGyroidResonance(engine, camera, () => uiState);

  window.addEventListener("resize", () => {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    engine.resize(canvas.width, canvas.height);

    // Copy in a projection with the new proportions
    const fresh = new Camera(75, canvas.width / canvas.height, 0.1, 1000.0);
    camera.projectionMatrix.set(fresh.projectionMatrix);
  });

  // Animation loop
  let simTime = 0;
  let lastFrameTime = performance.now();

  function frame() {
    const now = performance.now();
    const deltaTime = (now - lastFrameTime) * 0.001;

    lastFrameTime = now;

    simTime += deltaTime * 0.3;

    demo.update(simTime);
    demo.cameraUpdate(camera, simTime);

    engine.updateCamera(camera);
    engine.render();

    gyroidResonance.frameId = requestAnimationFrame(frame);
  }

  frame();
}

export async function draw() {
  main();
}
