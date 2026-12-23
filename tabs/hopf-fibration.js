import { NullGraph, Camera } from "https://esm.sh/null-graph@1.0.1";
import {
  Primitives,
  StandardLayout,
} from "https://esm.sh/null-graph@1.0.1/geometry";

export async function setupHopfFibration(engine, camera, getState) {
  const MAX_INSTANCES = 150000;
  const STRIDE = 14;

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

  const scenePass = engine.createPass({
    name: "Hopf 4D Pass",
    isMainScreenPass: false,
    colorAttachments: [
      {
        view: offscreenTexture.createView(),
        clearValue: { r: 0.0, g: 0.0, b: 0.0, a: 1.0 }, // Pure pitch black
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

  const mathBatch = engine.createBatch(scenePass, {
    isIndirect: true,
    computeShaderCode: hopfComputeShader,
    shaderCode: hopfRenderShader,
    strideFloats: STRIDE,
    maxInstances: MAX_INSTANCES,
    targetFormat: "rgba16float",
    vertexLayouts: [
      {
        arrayStride: 32, // StandardLayout is 32 stride
        attributes: [{ shaderLocation: 0, offset: 0, format: "float32x3" }],
      },
    ],
  });
  const pyramidGeom = Primitives.createPyramid(StandardLayout, 1.0, 1.0, 1.0);
  pyramidGeom.upload(engine);

  const initialDrawArgs = new Uint32Array([
    pyramidGeom.indices.length,
    0,
    0,
    0,
    0,
  ]);
  engine.device.queue.writeBuffer(mathBatch.indirectBuffer, 0, initialDrawArgs);

  engine.setBatchGeometry(
    mathBatch,
    pyramidGeom.vertexBuffer,
    pyramidGeom.indexBuffer,
    pyramidGeom.indices.length,
  );

  const postPass = engine.createPass({
    name: "Anamorphic Post Process",
    isMainScreenPass: true,
  });

  const postBatch = engine.createBatch(postPass, {
    shaderCode: anamorphicPostProcessShader,
    strideFloats: 1,
    maxInstances: 1,
  });

  engine.attachTextureMaterial(
    postBatch,
    offscreenTexture.createView(),
    sampler,
  );

  // --- INITIALIZATION: 4D Parametric Angles ---
  const initialData = new Float32Array(MAX_INSTANCES * STRIDE);
  for (let i = 0; i < MAX_INSTANCES; i++) {
    const base = i * STRIDE;

    // eta: determines which torus the particle belongs to (0 to PI/2)
    // xi1, xi2: determines the position along the fibers of that torus (0 to 2PI)
    const eta = Math.acos(Math.sqrt(Math.random())); // Weighted distribution
    const xi1 = Math.random() * Math.PI * 2;
    const xi2 = Math.random() * Math.PI * 2;

    initialData[base + 1] = eta;
    initialData[base + 2] = xi1;
    initialData[base + 3] = xi2;

    // We'll use slot 4,5,6 for the *previous* 3D position to calculate drawing stretch
    initialData[base + 4] = 0;
    initialData[base + 5] = 0;
    initialData[base + 6] = 0;
  }

  engine.updateBatchData(mathBatch, initialData, MAX_INSTANCES);
  const postProcessTimeData = new Float32Array([0]);

  // --- MOUSE: 4D Rotation Control ---
  let mouseX = 0;
  let mouseY = 0;
  const onMouseMove = (e) => {
    mouseX = (e.clientX / window.innerWidth) * 2.0 - 1.0;
    mouseY = -(e.clientY / window.innerHeight) * 2.0 + 1.0;
  };
  window.addEventListener("mousemove", onMouseMove);

  return {
    update: (simTime) => {
      camera.bufferData[19] = 0.0;

      postProcessTimeData[0] = 0.0;
      engine.updateBatchData(postBatch, postProcessTimeData, 1);
    },
    cameraUpdate: (cam, time) => {
      // Keep the camera relatively still so we can appreciate the 4D folding
      const eye = [Math.sin(0.0) * 40, 30, Math.cos(0.0) * 40];
      cam.updateView(eye, [0, 0, 0]);
      camera.bufferData[16] = mouseX;
      camera.bufferData[17] = mouseY;
    },
    destroy: () => {
      window.removeEventListener("mousemove", onMouseMove);
      camera.bufferData[19] = 0.0;
      offscreenTexture.destroy();
      offscreenDepth.destroy();
      engine.clearPasses();
    },
  };
}

const hopfComputeShader = `
    struct IndirectDrawArgs { indexCount: u32, instanceCount: atomic<u32>, firstIndex: u32, baseVertex: u32, firstInstance: u32 };
    struct Camera { viewProj: mat4x4<f32>, eye: vec3<f32>, simTime: f32 };
    
    @group(0) @binding(0) var<uniform> camera: Camera; 
    @group(0) @binding(1) var<storage, read_write> mathState: array<f32>;
    @group(0) @binding(2) var<storage, read_write> renderData: array<f32>;
    @group(0) @binding(3) var<storage, read_write> drawArgs: IndirectDrawArgs;

   @compute @workgroup_size(64)
    fn cs_main(@builtin(global_invocation_id) global_id: vec3<u32>) {
        let idx = global_id.x;
        if (idx >= 150000u) { return; } 

        let time = camera.simTime;
        let base = idx * 14u;

        // Read parametric angles
        let eta = mathState[base + 1u];
        var xi1 = mathState[base + 2u];
        var xi2 = mathState[base + 3u];

        // 1. FLOW: Move along the fibers
        // xi1 and xi2 dictate where on the ring the point is. Incrementing them makes the torus "spin" inside out.
        let speed = 0.5;
        xi1 += 0.016 * speed * 2.0;
        xi2 += 0.016 * speed * 1.5;
        
        // Save angles back
        mathState[base + 2u] = xi1;
        mathState[base + 3u] = xi2;

        // 2. MAP TO 4D HYPERSPHERE (x, y, z, w)
        var p4 = vec4<f32>(
            sin(eta) * cos(xi1),
            sin(eta) * sin(xi1),
            cos(eta) * cos(xi2),
            cos(eta) * sin(xi2)
        );

        // 3. 4D ROTATION (Clifford Translation via Mouse)
        // We rotate the XW plane and the YZ plane simultaneously
        let rotAngle1 = camera.eye.x * 2.0 + time * 0.2; // Hijacked mouse X
        let rotAngle2 = camera.eye.y * 2.0 - time * 0.1; // Hijacked mouse Y
        
        let c1 = cos(rotAngle1); let s1 = sin(rotAngle1);
        let c2 = cos(rotAngle2); let s2 = sin(rotAngle2);

        // Apply rotation
        let x_new = p4.x * c1 - p4.w * s1;
        let w_new = p4.x * s1 + p4.w * c1;
        let y_new = p4.y * c2 - p4.z * s2;
        let z_new = p4.y * s2 + p4.z * c2;
        p4 = vec4<f32>(x_new, y_new, z_new, w_new);

        // 4. STEREOGRAPHIC PROJECTION TO 3D
        // Maps the 4D surface into our 3D space. 
        // We use (1.2 - p4.w) to prevent division by zero (infinity) when p4.w = 1
        let scale = 18.0 / (1.2 - p4.w); 
        let pos3D = vec3<f32>(p4.x, p4.y, p4.z) * scale;

        // Read previous position to calculate delta/velocity for the vertex stretcher
        let prevPos = vec3<f32>(mathState[base + 4u], mathState[base + 5u], mathState[base + 6u]);
        
        // Save current pos as previous for next frame
        mathState[base + 4u] = pos3D.x; 
        mathState[base + 5u] = pos3D.y; 
        mathState[base + 6u] = pos3D.z;

        // 5. COLOR MAPPING (Based on Topology, not physical speed)
        // 'eta' dictates which torus shell the particle is on.
        let pi = 3.14159;
        let normalizedEta = eta / (pi / 2.0); // 0.0 to 1.0
        
        // Smooth spectral math mapping
        let colorVec = vec3<f32>(
            sin(normalizedEta * pi * 2.0 + 0.0) * 0.5 + 0.5,
            sin(normalizedEta * pi * 2.0 + 2.0) * 0.5 + 0.5,
            sin(normalizedEta * pi * 2.0 + 4.0) * 0.5 + 0.5
        );
        
        // Boost intensity when particles get close to the "core" (w approaches 1)
        let intensity = pow(scale / 18.0, 2.0);
        let finalColor = colorVec * intensity * 1.5;

        // 6. WRITE OUT FOR RENDERER
        let writeIdx = atomicAdd(&drawArgs.instanceCount, 1u);
        let wBase = writeIdx * 14u;
        
        // Render Data: 1-3 (Pos), 4-6 (PrevPos for stretching), 11-13 (Color)
        renderData[wBase + 1u] = pos3D.x; renderData[wBase + 2u] = pos3D.y; renderData[wBase + 3u] = pos3D.z;
        renderData[wBase + 4u] = prevPos.x; renderData[wBase + 5u] = prevPos.y; renderData[wBase + 6u] = prevPos.z;
        renderData[wBase + 11u] = finalColor.r; renderData[wBase + 12u] = finalColor.g; renderData[wBase + 13u] = finalColor.b;
    }
`;

const hopfRenderShader = `
    struct Camera { viewProj: mat4x4<f32> };
    @group(0) @binding(0) var<uniform> camera: Camera;
    @group(0) @binding(1) var<storage, read> ecs: array<f32>;

    struct VertexOut {
        @builtin(position) pos: vec4<f32>,
        @location(0) color: vec3<f32>,
    };

    @vertex
    fn vs_main(@location(0) localPos: vec3<f32>, @builtin(instance_index) iIdx: u32) -> VertexOut {
        let base = iIdx * 14u;
        let pos = vec3<f32>(ecs[base + 1u], ecs[base + 2u], ecs[base + 3u]);
        let prevPos = vec3<f32>(ecs[base + 4u], ecs[base + 5u], ecs[base + 6u]); 
        let baseColor = vec3<f32>(ecs[base + 11u], ecs[base + 12u], ecs[base + 13u]);

        // Calculate flow direction from previous frame
        var delta = pos - prevPos;
        
        // Handle the first frame or teleportation wrap-arounds
        if (length(delta) > 5.0 || length(delta) < 0.001) {
            delta = vec3<f32>(0.001, 0.0, 0.0);
        }

        let forward = normalize(delta);
        let worldUp = vec3<f32>(0.0, 1.0, 0.0);
        
        var right = cross(worldUp, forward);
        if (length(right) < 0.001) { right = cross(vec3<f32>(1.0, 0.0, 0.0), forward); }
        right = normalize(right);
        let up = cross(forward, right);
        
        let rotMat = mat3x3<f32>(right, up, forward);
        
        // Stretch dramatically along the topological flow
        let scaleVec = vec3<f32>(0.08, 0.08, length(delta) * 1.5);
        let orientedPos = rotMat * (localPos * scaleVec);

        let screenPos = camera.viewProj * vec4<f32>(orientedPos + pos, 1.0);

        var out: VertexOut;
        out.pos = screenPos;
        // Make the colors incredibly bright to feed the anamorphic threshold
        out.color = baseColor * 3.0; 
        return out;
    }

    @fragment
    fn fs_main(@location(0) color: vec3<f32>) -> @location(0) vec4<f32> {
        return vec4<f32>(color, 1.0); 
    }
`;

const anamorphicPostProcessShader = `
    struct Camera { viewProj: mat4x4<f32> };
    @group(0) @binding(0) var<uniform> camera: Camera;
    @group(0) @binding(1) var<storage, read> ecs: array<f32>;

    @group(1) @binding(1) var screenTex: texture_2d<f32>;
    @group(1) @binding(0) var screenSamp: sampler;

    struct VertexOut {
        @builtin(position) pos: vec4<f32>,
        @location(0) uv: vec2<f32>,
    };

    @vertex
    fn vs_main(@builtin(vertex_index) vIdx: u32) -> VertexOut {
        var pos = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>( 3.0, -1.0), vec2<f32>(-1.0,  3.0));
        var uv = array<vec2<f32>, 3>(vec2<f32>(0.0, 1.0), vec2<f32>(2.0, 1.0), vec2<f32>(0.0, -1.0));
        var out: VertexOut;
        let keepAlive = camera.viewProj[0][0] * 0.0; 
        out.pos = vec4<f32>(pos[vIdx], 0.0, 1.0) + vec4<f32>(keepAlive);
        out.uv = uv[vIdx];
        return out;
    }

    @fragment
    fn fs_main(@location(0) uv: vec2<f32>) -> @location(0) vec4<f32> {
        let time = ecs[0];
        let center = vec2<f32>(0.5, 0.5);
        let dirFromCenter = uv - center;
        let distSq = dot(dirFromCenter, dirFromCenter);

        // 1. CHROMATIC ABERRATION (RGB Shift)
        // Red shifts inward, Blue shifts outward based on distance from center
        let shiftStrength = 0.03 * distSq;
        let rUV = uv - dirFromCenter * shiftStrength;
        let gUV = uv;
        let bUV = uv + dirFromCenter * shiftStrength;

        var color = vec3<f32>(
            textureSample(screenTex, screenSamp, rUV).r,
            textureSample(screenTex, screenSamp, gUV).g,
            textureSample(screenTex, screenSamp, bUV).b
        );

        // 2. ANAMORPHIC HORIZONTAL STREAK (Flares)
        var flare = vec3<f32>(0.0);
        let samples = 12.0;
        let streakWidth = 0.15; // How far the streak goes left/right
        
        for (var i = -12; i <= 12; i = i + 1) {
            let offset = (f32(i) / samples) * streakWidth;
            let sampleUV = uv + vec2<f32>(offset, 0.0);
            
            // Only streak the VERY bright pixels
            let sColor = textureSample(screenTex, screenSamp, sampleUV).rgb;
            let luma = dot(sColor, vec3<f32>(0.299, 0.587, 0.114));
            
            if (luma > 1.5) {
                // Weight drops off further from the center pixel
                let weight = 1.0 - abs(f32(i) / samples);
                // Tint the streak slightly cyan/blue for that sci-fi look
                flare += sColor * weight * vec3<f32>(0.2, 0.5, 1.0) * 0.1;
            }
        }
        color += flare;

        // 3. SCANLINES & VIGNETTE
        let scanline = sin(uv.y * 800.0) * 0.04; 
        color -= vec3<f32>(scanline);
        
        let vignette = 1.0 - smoothstep(0.4, 0.9, length(dirFromCenter));
        color *= vignette;

        // 4. ACES FILM TONEMAPPING (Crunchier and more cinematic than Uncharted 2)
        let a = 2.51; let b = 0.03; let c = 2.43; let d = 0.59; let e = 0.14;
        color = (color * (a * color + b)) / (color * (c * color + d) + e);

        return vec4<f32>(color, 1.0);
    }
`;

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

  const demo = await setupHopfFibration(engine, camera, () => uiState);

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

    hopfFibration.frameId = requestAnimationFrame(frame);
  }

  frame();
}

export async function draw() {
  main();
}
