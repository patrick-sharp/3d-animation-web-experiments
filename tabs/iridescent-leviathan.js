import { NullGraph, Camera } from "https://esm.sh/null-graph@1.0.1";
import {
  Primitives,
  StandardLayout,
} from "https://esm.sh/null-graph@1.0.1/geometry";

export async function setupIridescentLeviathan(engine, camera, getState) {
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
  });

  const scenePass = engine.createPass({
    name: "Leviathan Geometry Pass",
    isMainScreenPass: false,
    colorAttachments: [
      {
        view: offscreenTexture.createView(),
        clearValue: { r: 0.0, g: 0.0, b: 0.0, a: 0.0 }, // MUST be zero for normal-mapping to work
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

  const physicsBatch = engine.createBatch(scenePass, {
    isIndirect: true,
    computeShaderCode: leviathanComputeShader,
    shaderCode: leviathanRenderShader,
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

  const postPass = engine.createPass({
    name: "Glass Refraction Pass",
    isMainScreenPass: true,
  });

  const postBatch = engine.createBatch(postPass, {
    shaderCode: refractionPostProcessShader,
    strideFloats: 1,
    maxInstances: 1,
  });

  engine.attachTextureMaterial(
    postBatch,
    offscreenTexture.createView(),
    sampler,
  );

  // Initial Data: Spawn in a tight sphere. The fluid dynamics will unpack them.
  const initialData = new Float32Array(MAX_INSTANCES * STRIDE);
  for (let i = 0; i < MAX_INSTANCES; i++) {
    const base = i * STRIDE;
    initialData[base + 1] = (Math.random() - 0.5) * 40;
    initialData[base + 2] = (Math.random() - 0.5) * 40;
    initialData[base + 3] = (Math.random() - 0.5) * 40;
    initialData[base + 4] = 0;
    initialData[base + 5] = 0;
    initialData[base + 6] = 0;
  }

  engine.updateBatchData(physicsBatch, initialData, MAX_INSTANCES);
  const postProcessTimeData = new Float32Array([0]);

  let mouseX = 0;
  let mouseY = 0;
  const onMouseMove = (e) => {
    mouseX = (e.clientX / window.innerWidth) * 2.0 - 1.0;
    mouseY = -(e.clientY / window.innerHeight) * 2.0 + 1.0;
  };
  window.addEventListener("mousemove", onMouseMove);

  return {
    update: (simTime) => {
      camera.bufferData[19] = simTime;
      postProcessTimeData[0] = simTime;
      engine.updateBatchData(postBatch, postProcessTimeData, 1);
    },
    cameraUpdate: (cam, time) => {
      // A steady, slow orbit to let the fluid motion shine
      const eye = [Math.sin(time * 0.1) * 120, 0, Math.cos(time * 0.1) * 120];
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

const leviathanComputeShader = `
    struct IndirectDrawArgs { indexCount: u32, instanceCount: atomic<u32>, firstIndex: u32, baseVertex: u32, firstInstance: u32 };
    struct Camera { viewProj: mat4x4<f32>, eye: vec3<f32>, simTime: f32 };
    
    @group(0) @binding(0) var<uniform> camera: Camera; 
    @group(0) @binding(1) var<storage, read_write> physicsState: array<f32>;
    @group(0) @binding(2) var<storage, read_write> renderData: array<f32>;
    @group(0) @binding(3) var<storage, read_write> drawArgs: IndirectDrawArgs;

   @compute @workgroup_size(64)
    fn cs_main(@builtin(global_invocation_id) global_id: vec3<u32>) {
        let idx = global_id.x;
        if (idx >= 150000u) { return; } 

        let time = camera.simTime * 0.5;
        let base = idx * 14u;
        var pos = vec3<f32>(physicsState[base + 1u], physicsState[base + 2u], physicsState[base + 3u]);
        var vel = vec3<f32>(physicsState[base + 4u], physicsState[base + 5u], physicsState[base + 6u]);

        // 1. INCOMPRESSIBLE CURL NOISE (Fluid flow)
        let scale1 = 0.05; let scale2 = 0.1;
        
        // Compute pseudo-pressure gradients
        let cx = sin(pos.y * scale1 + time) + cos(pos.z * scale2 - time);
        let cy = sin(pos.z * scale1 + time) + cos(pos.x * scale2 + time);
        let cz = sin(pos.x * scale1 - time) + cos(pos.y * scale2 + time);
        
        let fluidForce = vec3<f32>(cx, cy, cz) * 25.0;

        // 2. MOUSE SWIRL
        let mouseWorld = vec3<f32>(camera.eye.x * 100.0, camera.eye.y * 100.0, 0.0);
        let dirToMouse = pos - mouseWorld;
        let distToMouse = length(dirToMouse);
        
        var mouseForce = vec3<f32>(0.0);
        if (distToMouse < 60.0) {
            // Create a vortex around the mouse rather than just pulling/pushing
            let vortex = cross(normalize(dirToMouse), vec3<f32>(0.0, 1.0, 0.0));
            mouseForce = vortex * (60.0 - distToMouse) * 1.5;
        }

        // 3. ABSOLUTE CONTAINMENT (Fixing the "disappearing" issue)
        var boundsForce = vec3<f32>(0.0);
        let distFromCenter = length(pos);
        if (distFromCenter > 80.0) {
            // Aggressive rubber-band snap back to center
            boundsForce = -normalize(pos) * (distFromCenter - 80.0) * 10.0;
        }

        // 4. INTEGRATE
        let dt = 0.016; 
        vel += (fluidForce + mouseForce + boundsForce) * dt;
        
        let speedLimit = 80.0;
        if (length(vel) > speedLimit) { vel = normalize(vel) * speedLimit; }
        
        vel *= 0.95; // Viscous friction
        pos += vel * dt;

        // 5. WRITE STATE (We don't need color anymore, the post-process handles it)
        physicsState[base + 1u] = pos.x; physicsState[base + 2u] = pos.y; physicsState[base + 3u] = pos.z;
        physicsState[base + 4u] = vel.x; physicsState[base + 5u] = vel.y; physicsState[base + 6u] = vel.z;

        let writeIdx = atomicAdd(&drawArgs.instanceCount, 1u);
        let wBase = writeIdx * 14u;
        for(var i = 0u; i < 7u; i = i + 1u) { renderData[wBase + i] = physicsState[base + i]; }
    }
`;

const leviathanRenderShader = `
    struct Camera { viewProj: mat4x4<f32> };
    @group(0) @binding(0) var<uniform> camera: Camera;
    @group(0) @binding(1) var<storage, read> ecs: array<f32>;

    struct VertexOut {
        @builtin(position) pos: vec4<f32>,
        @location(0) uv: vec2<f32>,
    };

    @vertex
    fn vs_main(@location(0) localPos: vec3<f32>, @builtin(instance_index) iIdx: u32) -> VertexOut {
        let base = iIdx * 14u;
        let pos = vec3<f32>(ecs[base + 1u], ecs[base + 2u], ecs[base + 3u]);

        // Perfect Billboarding: Extract camera axes
        let right = vec3<f32>(camera.viewProj[0][0], camera.viewProj[1][0], camera.viewProj[2][0]);
        let up = vec3<f32>(camera.viewProj[0][1], camera.viewProj[1][1], camera.viewProj[2][1]);
        
        let particleRadius = 1.2; 
        let worldPosition = pos + right * localPos.x * particleRadius + up * localPos.y * particleRadius;

        var out: VertexOut;
        out.pos = camera.viewProj * vec4<f32>(worldPosition, 1.0);
        
        // Pass the raw local coordinates to the fragment shader to calculate the curve
        out.uv = localPos.xy; 
        return out;
    }

    @fragment
    fn fs_main(@location(0) uv: vec2<f32>) -> @location(0) vec4<f32> {
        // uv is roughly from -1 to 1 based on geometry bounds
        let distSq = dot(uv, uv);
        
        // Discard pixels outside the radius to make perfect circles out of whatever geometry was passed
        if (distSq > 1.0) { discard; }
        
        // Calculate the Z-height of a perfect sphere mathematically
        let z = sqrt(1.0 - distSq);
        
        // The Normal vector pointing towards the camera
        let normal = vec3<f32>(uv.x, uv.y, z);
        
        // Encode normal from [-1, 1] to [0, 1] for safe storage in the texture
        let encodedNormal = normal * 0.5 + vec3<f32>(0.5);
        
        // Alpha = 1.0 tells the post-processor "this is a particle"
        return vec4<f32>(encodedNormal, 1.0); 
    }
`;

const refractionPostProcessShader = `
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
        let keepAlive = camera.viewProj[0][0] * 0.0 + ecs[0] * 0.0; 
        out.pos = vec4<f32>(pos[vIdx], 0.0, 1.0) + vec4<f32>(keepAlive);
        out.uv = uv[vIdx];
        return out;
    }

    // Procedural Neon Grid Background
    fn getBackground(uv: vec2<f32>, time: f32) -> vec3<f32> {
        var p = uv * 15.0;
        // Wavy distortion
        p.x += sin(p.y * 0.5 + time * 0.5) * 1.5;
        p.y += cos(p.x * 0.5 + time * 0.5) * 1.5;
        
        let grid = abs(fract(p) - 0.5) * 2.0;
        let line = smoothstep(0.85, 0.95, max(grid.x, grid.y));
        
        // Deep purple void with bright pink/cyan glowing lines
        let bgColor = vec3<f32>(0.02, 0.01, 0.05);
        let lineColor = vec3<f32>(1.0, 0.2, 0.7);
        return bgColor + lineColor * line * 0.4;
    }

    // Cosine palette for Iridescence
    fn palette(t: f32) -> vec3<f32> {
        let a = vec3<f32>(0.5, 0.5, 0.5);
        let b = vec3<f32>(0.5, 0.5, 0.5);
        let c = vec3<f32>(1.0, 1.0, 1.0);
        let d = vec3<f32>(0.00, 0.33, 0.67);
        return a + b * cos(6.28318 * (c * t + d));
    }

    @fragment
    fn fs_main(@location(0) uv: vec2<f32>) -> @location(0) vec4<f32> {
        let time = ecs[0];
        let samp = textureSample(screenTex, screenSamp, uv);
        let isParticle = samp.a; // 0.0 if empty, 1.0 if particle
        
        // If we didn't hit a particle, just draw the background void
        if (isParticle < 0.1) {
            return vec4<f32>(getBackground(uv, time), 1.0);
        }

        // 1. DECODE THE NORMAL
        // We encoded it as [0, 1], so we map it back to [-1, 1]
        let normal = normalize(samp.rgb * 2.0 - vec3<f32>(1.0));
        let viewDir = vec3<f32>(0.0, 0.0, 1.0); // Looking straight into screen
        let NdotV = max(dot(normal, viewDir), 0.0);

        // 2. GLASS REFRACTION
        // Use the X/Y tilt of the sphere's normal to bend the UV coordinates behind it
        let refractionStrength = 0.08;
        let refractedUV = uv - normal.xy * refractionStrength;
        let bgBehindGlass = getBackground(refractedUV, time);

        // 3. THIN FILM IRIDESCENCE (Soap Bubble effect)
        // Thickness pulses slowly over time
        let filmThickness = 300.0 + sin(time * 0.5) * 150.0; 
        let phase = filmThickness * NdotV * 0.01;
        let iridescence = palette(phase);

        // 4. FRESNEL & SPECULAR HIGHLIGHT
        // Edges reflect more (Fresnel), center has a sharp glossy highlight (Specular)
        let fresnel = pow(1.0 - NdotV, 3.0);
        let specular = pow(NdotV, 90.0) * 1.5; // Very sharp, bright highlight

        // 5. COMPOSITE
        // The background is visible through the glass, colored by the iridescence, with glossy reflections on top
        var finalColor = mix(bgBehindGlass, iridescence, fresnel * 0.8) + vec3<f32>(specular);

        // Subtle chromatic aberration on the very edges of the spheres
        finalColor.r += normal.x * 0.1;
        finalColor.b -= normal.x * 0.1;

        return vec4<f32>(finalColor, 1.0);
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

  const demo = await setupIridescentLeviathan(engine, camera, () => uiState);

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

    iridescentLeviathan.frameId = requestAnimationFrame(frame);
  }

  frame();
}

export async function draw() {
  main();
}
