import React, { useEffect, useRef, useState } from 'react';
import { Building2, Droplet, Heart, Ambulance } from 'lucide-react';
import { useSpringValues } from './springPhysics.js';

// Exact Ethiopia border contour traced from design-v-2/map.jpeg
const ETHIOPIA_CONTOUR = [
  [-0.3475, -0.766], [-0.2908, -0.7447], [-0.2624, -0.7092], [-0.1773, -0.7376],
  [-0.156, -0.7163], [-0.078, -0.7163], [0.0, -0.695], [0.1489, -0.5674],
  [0.2553, -0.4397], [0.1773, -0.3333], [0.1773, -0.2553], [0.2057, -0.234],
  [0.2624, -0.2553], [0.3121, -0.2482], [0.2979, -0.1915], [0.3191, -0.1418],
  [0.4681, 0.0142], [0.844, 0.1418], [1.0, 0.1489], [0.5887, 0.5745],
  [0.5461, 0.5603], [0.4113, 0.5674], [0.3617, 0.5887], [0.3262, 0.6383],
  [0.2979, 0.6525], [0.234, 0.6525], [0.1631, 0.695], [0.1135, 0.695],
  [0.0496, 0.6596], [0.0, 0.6596], [-0.0567, 0.6879], [-0.1348, 0.766],
  [-0.2695, 0.7305], [-0.3333, 0.7305], [-0.4681, 0.6383], [-0.6099, 0.617],
  [-0.6383, 0.5745], [-0.6241, 0.539], [-0.6312, 0.5177], [-0.7021, 0.4894],
  [-0.773, 0.3333], [-0.8227, 0.2979], [-0.9007, 0.2057], [-0.9787, 0.1844],
  [-1.0, 0.1631], [-0.9716, 0.1206], [-0.9787, 0.0922], [-0.9433, 0.078],
  [-0.8794, 0.0922], [-0.8511, 0.0638], [-0.844, 0.0071], [-0.8582, -0.0638],
  [-0.8227, -0.1348], [-0.8298, -0.1915], [-0.7943, -0.234], [-0.766, -0.2199],
  [-0.7447, -0.234], [-0.7234, -0.3475], [-0.6738, -0.4326], [-0.6383, -0.4681],
  [-0.5816, -0.4823], [-0.5816, -0.5248], [-0.5319, -0.6879], [-0.4681, -0.695],
  [-0.4468, -0.7163], [-0.3901, -0.695], [-0.3546, -0.7589]
];

const HUB_NODES = [
  { name: 'Bahir Dar', x: -0.38, y: -0.26, primary: true },
  { name: 'Gondar', x: -0.36, y: -0.46, primary: false },
  { name: 'Mekelle', x: -0.14, y: -0.56, primary: false },
  { name: 'Addis Ababa', x: -0.14, y: 0.04, primary: true },
  { name: 'Dire Dawa', x: 0.24, y: -0.02, primary: false },
  { name: 'Hawassa', x: -0.18, y: 0.36, primary: false },
  { name: 'Jimma', x: -0.48, y: 0.22, primary: false },
  { name: 'Jijiga', x: 0.56, y: 0.16, primary: false }
];

const HUB_EDGES = [
  [0, 1], [1, 2], [0, 3], [2, 4], [3, 4], [4, 7], [3, 5], [3, 6], [0, 6], [5, 6], [5, 7]
];

// Computes exact intersection points between a closed polygon and a rotated ellipse
function findPolygonEllipseIntersections(polyPoints, ecx, ecy, rx, ry, angle) {
  const hits = [];
  const cosA = Math.cos(-angle);
  const sinA = Math.sin(-angle);
  const toNorm = ([px, py]) => {
    const dx = px - ecx;
    const dy = py - ecy;
    return [
      (dx * cosA - dy * sinA) / rx,
      (dx * sinA + dy * cosA) / ry
    ];
  };

  for (let i = 0; i < polyPoints.length; i++) {
    const p1 = polyPoints[i];
    const p2 = polyPoints[(i + 1) % polyPoints.length];
    const [x1, y1] = toNorm(p1);
    const [x2, y2] = toNorm(p2);
    const vx = x2 - x1;
    const vy = y2 - y1;
    const a = vx * vx + vy * vy;
    if (a < 1e-8) continue;
    const b = 2 * (x1 * vx + y1 * vy);
    const c = x1 * x1 + y1 * y1 - 1;
    const disc = b * b - 4 * a * c;
    if (disc < 0) continue;
    const sqrtD = Math.sqrt(disc);
    const roots = [(-b - sqrtD) / (2 * a), (-b + sqrtD) / (2 * a)];
    for (const s of roots) {
      if (s >= 0 && s <= 1) {
        hits.push([p1[0] + (p2[0] - p1[0]) * s, p1[1] + (p2[1] - p1[1]) * s]);
      }
    }
  }
  return hits;
}

function drawBrightCrossingGlow(ctx, x, y, pulse) {
  const r = 18 + pulse * 5;
  const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.22, 'rgba(224, 242, 254, 0.95)');
  grad.addColorStop(0.55, 'rgba(56, 189, 248, 0.55)');
  grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  // Crisp 4-point star flare at exact crossing point
  ctx.save();
  ctx.translate(x, y);
  const arm = 13 + pulse * 3;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-arm, 0);
  ctx.lineTo(arm, 0);
  ctx.moveTo(0, -arm * 0.75);
  ctx.lineTo(0, arm * 0.75);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();
}

const VERTEX_SHADER = `
  attribute vec2 aPosition;
  varying vec2 vUv;
  void main() {
    vUv = aPosition * 0.5 + 0.5;
    gl_Position = vec4(aPosition, 0.0, 1.0);
  }
`;

const FRAGMENT_SHADER = `
  precision highp float;
  varying vec2 vUv;
  uniform vec2 uResolution;
  uniform float uTime;
  uniform vec2 uTilt;

  float sdRoundCone(vec3 p, float r1, float r2, float h) {
    float b = (r1 - r2) / h;
    float a = sqrt(max(0.0001, 1.0 - b * b));
    vec2 q = vec2(length(p.xz), p.y);
    float k = dot(q, vec2(-b, a));
    if (k < 0.0) return length(q) - r1;
    if (k > a * h) return length(q - vec2(0.0, h)) - r2;
    return dot(q, vec2(a, b)) - r1;
  }

  mat2 rot(float a) {
    float c = cos(a);
    float s = sin(a);
    return mat2(c, -s, s, c);
  }

  float mapScene(vec3 p) {
    p.y -= sin(uTime * 1.9) * 0.032;
    p.xz *= rot(uTilt.x * 0.42 + sin(uTime * 0.7) * 0.10);
    p.yz *= rot(uTilt.y * 0.22);
    vec3 q = p + vec3(0.0, 0.30, 0.0);
    float bulge = 1.0 - 0.05 * smoothstep(-0.1, 0.55, q.y);
    q.xz *= bulge;
    return sdRoundCone(q, 0.54, 0.030, 1.05);
  }

  vec3 calcNormal(vec3 p) {
    vec2 e = vec2(0.0025, 0.0);
    return normalize(vec3(
      mapScene(p + e.xyy) - mapScene(p - e.xyy),
      mapScene(p + e.yxy) - mapScene(p - e.yxy),
      mapScene(p + e.yyx) - mapScene(p - e.yyx)
    ));
  }

  void main() {
    vec2 uv = (vUv - 0.5) * 2.0;
    uv.x *= uResolution.x / max(uResolution.y, 1.0);

    vec3 ro = vec3(0.0, 0.08, 2.85);
    vec3 rd = normalize(vec3(uv, -1.85));

    float t = 0.0;
    bool hit = false;
    for (int i = 0; i < 48; i++) {
      vec3 p = ro + rd * t;
      float d = mapScene(p);
      if (d < 0.002) {
        hit = true;
        break;
      }
      if (t > 5.2) break;
      t += d;
    }

    if (!hit) {
      gl_FragColor = vec4(0.0);
      return;
    }

    vec3 pos = ro + rd * t;
    vec3 nor = calcNormal(pos);
    vec3 viewDir = normalize(-rd);

    vec3 lightKey = normalize(vec3(-0.65, 0.78, 0.72));
    vec3 lightFill = normalize(vec3(0.75, -0.35, 0.55));
    vec3 lightBot = normalize(vec3(0.0, -1.0, 0.35));

    float diffKey = max(dot(nor, lightKey), 0.0);
    float diffFill = max(dot(nor, lightFill), 0.0);
    float diffBot = max(dot(nor, lightBot), 0.0);

    float coreWrap = clamp(dot(nor, -rd) * 0.5 + 0.5, 0.0, 1.0);
    vec3 deepRuby = vec3(0.38, 0.02, 0.06);
    vec3 vividRed = vec3(0.90, 0.08, 0.16);
    vec3 highlightRed = vec3(1.0, 0.30, 0.32);

    vec3 baseColor = mix(deepRuby, vividRed, pow(coreWrap, 0.78));
    baseColor += highlightRed * pow(diffKey, 1.8) * 0.45;
    baseColor += vec3(0.20, 0.60, 1.0) * diffFill * 0.18;
    baseColor += vec3(0.14, 0.78, 1.0) * pow(diffBot, 1.5) * 0.32;

    // Glossy specular highlights
    vec3 halfKey = normalize(lightKey + viewDir);
    float specKey = pow(max(dot(nor, halfKey), 0.0), 76.0);
    float specSoft = pow(max(dot(nor, halfKey), 0.0), 16.0);
    baseColor += vec3(1.0, 0.96, 0.96) * specKey * 0.98;
    baseColor += vec3(1.0, 0.45, 0.48) * specSoft * 0.24;

    vec3 halfRim = normalize(vec3(0.85, 0.35, 0.2) + viewDir);
    float specRim = pow(max(dot(nor, halfRim), 0.0), 28.0);
    baseColor += vec3(0.60, 0.88, 1.0) * specRim * 0.38;

    // Holographic Fresnel edge glow
    float fresnel = pow(1.0 - max(dot(nor, viewDir), 0.0), 3.0);
    baseColor += mix(vec3(1.0, 0.25, 0.35), vec3(0.35, 0.88, 1.0), 0.62) * fresnel * 0.78;

    // Subtle heartbeat glow
    float pulse = 0.5 + 0.5 * sin(uTime * 3.1);
    baseColor += vec3(0.24, 0.02, 0.04) * pulse * (1.0 - fresnel) * 0.32;

    // Glass-ruby translucency so background map glow subtly bleeds through edges
    float alpha = clamp(0.84 + fresnel * 0.16, 0.0, 0.98);
    gl_FragColor = vec4(baseColor, alpha);
  }
`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

// Smooth ECG pulse waveform centered around phase 0.5 (P-Q-R-S-T complex)
function sampleEcgWaveform(u) {
  // u in [0, 1] across the blood drop width
  // Flat baseline outside [0.18, 0.82]
  if (u < 0.16 || u > 0.84) return 0;
  // P wave around 0.24
  const p = 0.14 * Math.exp(-Math.pow((u - 0.25) / 0.032, 2));
  // Q dip around 0.38
  const q = -0.22 * Math.exp(-Math.pow((u - 0.39) / 0.018, 2));
  // R sharp peak around 0.46
  const r = 0.92 * Math.exp(-Math.pow((u - 0.46) / 0.020, 2));
  // S deep dip around 0.53
  const s = -0.64 * Math.exp(-Math.pow((u - 0.53) / 0.020, 2));
  // T wave around 0.68
  const tw = 0.24 * Math.exp(-Math.pow((u - 0.67) / 0.045, 2));
  return -(p + q + r + s + tw); // negative = upward on canvas Y
}

const ACTION_PILLS = [
  {
    id: 'donors',
    label: 'Find Donors Nearby',
    icon: Droplet,
    iconBg: 'bg-red-50',
    iconColor: 'text-red-500 fill-red-500',
    posClass: 'top-[13%] left-[2%] sm:left-[4%]',
    depth: 1.35,
    phase: 0.0
  },
  {
    id: 'dispatch',
    label: 'Dispatch Emergency',
    icon: Ambulance,
    iconBg: 'bg-blue-50',
    iconColor: 'text-red-500',
    posClass: 'top-[43%] -left-[2%] sm:left-[0%]',
    depth: 1.65,
    phase: 1.6
  },
  {
    id: 'inventory',
    label: 'Check Blood Inventory',
    icon: Building2,
    iconBg: 'bg-sky-50',
    iconColor: 'text-blue-600',
    posClass: 'top-[18%] right-[1%] sm:right-[2%]',
    depth: 1.45,
    phase: 2.9
  },
  {
    id: 'save',
    label: 'Save Lives',
    icon: Heart,
    iconBg: 'bg-rose-50',
    iconColor: 'text-red-500 fill-red-500',
    posClass: 'bottom-[24%] right-[3%] sm:right-[5%]',
    depth: 1.5,
    phase: 4.1
  }
];

export default function HeroBloodHologram({
  onActionClick,
  showPills = true,
  showPedestal = true,
  className = ''
}) {
  const containerRef = useRef(null);
  const backCanvasRef = useRef(null);
  const webglCanvasRef = useRef(null);
  const frontCanvasRef = useRef(null);

  const [pointerTarget, setPointerTarget] = useState({ x: 0, y: 0 });
  const [hoveredPill, setHoveredPill] = useState(null);
  const [webglReady, setWebglReady] = useState(true);

  const spring = useSpringValues(
    { x: 0, y: 0 },
    pointerTarget,
    { stiffness: 110, damping: 15, mass: 1 }
  );

  const springRef = useRef(spring);
  useEffect(() => {
    springRef.current = spring;
  }, [spring]);

  // WebGL 3D Raymarched Translucent Crimson Blood Drop
  useEffect(() => {
    const canvas = webglCanvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: false });
    if (!gl) {
      setWebglReady(false);
      return;
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vs || !fs) {
      setWebglReady(false);
      return;
    }

    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      setWebglReady(false);
      return;
    }

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const aPosition = gl.getAttribLocation(program, 'aPosition');
    const uResolution = gl.getUniformLocation(program, 'uResolution');
    const uTime = gl.getUniformLocation(program, 'uTime');
    const uTilt = gl.getUniformLocation(program, 'uTilt');

    let rafId = null;
    const startTime = performance.now();

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(parent.clientWidth * dpr));
      const h = Math.max(1, Math.floor(parent.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
    };

    resize();
    window.addEventListener('resize', resize);

    const render = (now) => {
      resize();
      const elapsed = (now - startTime) / 1000;
      const cur = springRef.current;

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(program);

      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(aPosition);
      gl.vertexAttribPointer(aPosition, 2, gl.FLOAT, false, 0, 0);

      gl.uniform2f(uResolution, canvas.width, canvas.height);
      gl.uniform1f(uTime, elapsed);
      gl.uniform2f(uTilt, cur.x, cur.y);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      window.removeEventListener('resize', resize);
      if (rafId) cancelAnimationFrame(rafId);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, []);

  // Back + Front Synchronized Canvas Layers for true 3D depth occlusion:
  // Back: Transparent Ethiopia Map, Back Ring Arcs, Pedestal, Particles
  // Front: Bright Front Ring Arcs around Drop & Map + Animated White Zigzag ECG Wave inside Drop
  useEffect(() => {
    const backCanvas = backCanvasRef.current;
    const frontCanvas = frontCanvasRef.current;
    if (!backCanvas || !frontCanvas) return;
    const bCtx = backCanvas.getContext('2d');
    const fCtx = frontCanvas.getContext('2d');
    if (!bCtx || !fCtx) return;

    let rafId = null;
    const startTime = performance.now();
    const particles = Array.from({ length: 34 }, (_, idx) => ({
      angle: (idx / 34) * Math.PI * 2,
      radius: 0.36 + (idx % 7) * 0.09,
      speed: 0.24 + (idx % 5) * 0.08,
      yOffset: ((idx * 37) % 100) / 100,
      size: 1.2 + (idx % 3) * 0.8
    }));

    const renderLayers = (now) => {
      const parent = backCanvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = parent.clientWidth || 520;
      const cssH = parent.clientHeight || 480;
      const targetW = Math.floor(cssW * dpr);
      const targetH = Math.floor(cssH * dpr);

      if (backCanvas.width !== targetW || backCanvas.height !== targetH) {
        backCanvas.width = targetW;
        backCanvas.height = targetH;
        frontCanvas.width = targetW;
        frontCanvas.height = targetH;
      }

      const t = (now - startTime) / 1000;
      const cur = springRef.current;

      // Exact screen center matching WebGL camera (ro.y = 0.08, ro.z = 2.85, fov ~ 1.85)
      const cx = cssW * 0.50;
      const cy = cssH * 0.50;
      const scale = Math.min(cssW, cssH) * 0.36;
      const bobY = -Math.sin(t * 1.9) * (cssH * 0.011);
      const pedestalY = cssH * 0.81;

      /* ----------------------------------------------------------------
         1. BACK CANVAS: Volumetric Beam, Transparent Ethiopia Map, Back Rings
         ---------------------------------------------------------------- */
      bCtx.save();
      bCtx.scale(dpr, dpr);
      bCtx.clearRect(0, 0, cssW, cssH);

      if (showPedestal) {
        const beamGrad = bCtx.createLinearGradient(cx, pedestalY, cx, cy - scale * 1.35);
        beamGrad.addColorStop(0, 'rgba(56, 189, 248, 0.38)');
        beamGrad.addColorStop(0.5, 'rgba(37, 99, 235, 0.14)');
        beamGrad.addColorStop(1, 'rgba(56, 189, 248, 0.0)');
        bCtx.beginPath();
        bCtx.moveTo(cx - scale * 0.78, pedestalY);
        bCtx.lineTo(cx - scale * 1.38, cy - scale * 1.30);
        bCtx.lineTo(cx + scale * 1.38, cy - scale * 1.30);
        bCtx.lineTo(cx + scale * 0.78, pedestalY);
        bCtx.closePath();
        bCtx.fillStyle = beamGrad;
        bCtx.fill();
      }

      // Large Transparent Ethiopia Map (exact map.jpeg contour) framing the blood drop inside it
      const mapCx = cx + scale * 0.10 + cur.x * 14;
      const mapCy = cy - scale * 0.04 + cur.y * 8;
      const mapScale = scale * 1.48;

      const projectPoint = (px, py) => {
        const rot = cur.x * 0.20 + Math.sin(t * 0.6) * 0.04;
        const x3d = px * Math.cos(rot);
        const persp = 1 / (1 - px * Math.sin(rot) * 0.22);
        return [mapCx + x3d * mapScale * persp, mapCy + py * mapScale * persp];
      };

      const projectedMapPoints = ETHIOPIA_CONTOUR.map(([px, py]) => projectPoint(px, py));

      bCtx.beginPath();
      projectedMapPoints.forEach(([sx, sy], idx) => {
        if (idx === 0) bCtx.moveTo(sx, sy);
        else bCtx.lineTo(sx, sy);
      });
      bCtx.closePath();

      // Transparent holographic glass fill so natural city background shows through
      const mapFill = bCtx.createRadialGradient(mapCx, mapCy, mapScale * 0.08, mapCx, mapCy, mapScale * 1.05);
      mapFill.addColorStop(0, 'rgba(56, 189, 248, 0.20)');
      mapFill.addColorStop(0.55, 'rgba(37, 99, 235, 0.12)');
      mapFill.addColorStop(1, 'rgba(14, 165, 233, 0.04)');
      bCtx.fillStyle = mapFill;
      bCtx.fill();

      // Luminous Ethiopia contour glow
      bCtx.save();
      bCtx.shadowColor = '#38BDF8';
      bCtx.shadowBlur = 24;
      bCtx.strokeStyle = 'rgba(224, 242, 254, 0.96)';
      bCtx.lineWidth = 2.4;
      bCtx.stroke();
      bCtx.restore();

      // Constellation lines + traveling data dots inside Ethiopia
      HUB_EDGES.forEach(([aIdx, bIdx], edgeIdx) => {
        const a = HUB_NODES[aIdx];
        const b = HUB_NODES[bIdx];
        const [ax, ay] = projectPoint(a.x, a.y);
        const [bx, by] = projectPoint(b.x, b.y);

        bCtx.beginPath();
        bCtx.moveTo(ax, ay);
        bCtx.lineTo(bx, by);
        bCtx.strokeStyle = 'rgba(125, 211, 252, 0.30)';
        bCtx.lineWidth = 1.1;
        bCtx.stroke();

        const progress = (t * 0.42 + edgeIdx * 0.21) % 1;
        const px = ax + (bx - ax) * progress;
        const py = ay + (by - ay) * progress;
        bCtx.beginPath();
        bCtx.arc(px, py, 2.0, 0, Math.PI * 2);
        bCtx.fillStyle = 'rgba(224, 242, 254, 0.85)';
        bCtx.fill();
      });

      // Regional Hub Nodes
      HUB_NODES.forEach((node, idx) => {
        const [nx, ny] = projectPoint(node.x, node.y);
        const pulse = 0.5 + 0.5 * Math.sin(t * 2.5 + idx);
        bCtx.beginPath();
        bCtx.arc(nx, ny, (node.primary ? 5.5 : 3.5) + pulse * 3, 0, Math.PI * 2);
        bCtx.fillStyle = `rgba(56, 189, 248, ${0.18 + pulse * 0.16})`;
        bCtx.fill();

        bCtx.beginPath();
        bCtx.arc(nx, ny, node.primary ? 3.2 : 2.2, 0, Math.PI * 2);
        bCtx.fillStyle = '#E0F2FE';
        bCtx.fill();
      });

      // Outer & inner orbital rings parameters (shared between back, front & crossing flares)
      const outerRingCx = cx + cur.x * 8;
      const outerRingCy = cy + scale * 0.04 + cur.y * 5;
      const outerRingRx = scale * 1.48;
      const outerRingRy = scale * 0.42;
      const outerRingAngle = -0.18 + cur.x * 0.08;

      const innerRingCx = cx;
      const innerRingCy = cy + scale * 0.12 + bobY * 0.4;
      const innerRingRx = scale * 0.88;
      const innerRingRy = scale * 0.23;
      const innerRingAngle = 0.16 + cur.x * 0.10;

      // Back half of Bright Outer Orbital Ring (around both map & drop)
      bCtx.save();
      bCtx.translate(outerRingCx, outerRingCy);
      bCtx.rotate(outerRingAngle);
      bCtx.beginPath();
      bCtx.ellipse(0, 0, outerRingRx, outerRingRy, 0, Math.PI, Math.PI * 2);
      bCtx.shadowColor = '#7DD3FC';
      bCtx.shadowBlur = 18;
      bCtx.strokeStyle = 'rgba(186, 230, 253, 0.72)';
      bCtx.lineWidth = 2.2;
      bCtx.stroke();
      bCtx.restore();

      // Back half of Bright Inner Orbital Ring (around the drop)
      bCtx.save();
      bCtx.translate(innerRingCx, innerRingCy);
      bCtx.rotate(innerRingAngle);
      bCtx.beginPath();
      bCtx.ellipse(0, 0, innerRingRx, innerRingRy, 0, Math.PI, Math.PI * 2);
      bCtx.shadowColor = '#BAE6FD';
      bCtx.shadowBlur = 14;
      bCtx.strokeStyle = 'rgba(224, 242, 254, 0.65)';
      bCtx.lineWidth = 2.0;
      bCtx.stroke();
      bCtx.restore();

      // Glowing Multi-Ring Pedestal
      if (showPedestal) {
        const pedRx = scale * 0.92;
        const pedRy = scale * 0.22;

        const baseGrad = bCtx.createRadialGradient(cx, pedestalY + 6, pedRx * 0.1, cx, pedestalY + 6, pedRx * 1.2);
        baseGrad.addColorStop(0, 'rgba(14, 165, 233, 0.58)');
        baseGrad.addColorStop(0.55, 'rgba(30, 64, 175, 0.74)');
        baseGrad.addColorStop(1, 'rgba(15, 23, 42, 0)');
        bCtx.beginPath();
        bCtx.ellipse(cx, pedestalY + 6, pedRx * 1.18, pedRy * 1.38, 0, 0, Math.PI * 2);
        bCtx.fillStyle = baseGrad;
        bCtx.fill();

        bCtx.beginPath();
        bCtx.ellipse(cx, pedestalY + 8, pedRx, pedRy, 0, 0, Math.PI * 2);
        bCtx.fillStyle = 'rgba(15, 31, 68, 0.92)';
        bCtx.fill();
        bCtx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
        bCtx.lineWidth = 1.6;
        bCtx.stroke();

        [1.0, 0.76, 0.52].forEach((ratio, i) => {
          bCtx.beginPath();
          bCtx.ellipse(cx, pedestalY - i * 2, pedRx * ratio, pedRy * ratio, 0, 0, Math.PI * 2);
          bCtx.strokeStyle = i === 1
            ? 'rgba(186, 230, 253, 0.95)'
            : `rgba(56, 189, 248, ${0.72 - i * 0.14})`;
          bCtx.lineWidth = i === 1 ? 2.5 : 1.6;
          bCtx.stroke();
        });
      }

      // Fallback 2D glossy blood drop if WebGL isn't available
      if (!webglReady) {
        const dropY = cy + bobY;
        const dropR = scale * 0.46;
        bCtx.save();
        bCtx.beginPath();
        bCtx.moveTo(cx, dropY - dropR * 1.35);
        bCtx.bezierCurveTo(
          cx + dropR * 0.45, dropY - dropR * 0.52,
          cx + dropR * 1.02, dropY + dropR * 0.08,
          cx + dropR * 0.94, dropY + dropR * 0.55
        );
        bCtx.arc(cx, dropY + dropR * 0.42, dropR * 0.94, 0.14, Math.PI - 0.14, false);
        bCtx.bezierCurveTo(
          cx - dropR * 1.02, dropY + dropR * 0.08,
          cx - dropR * 0.45, dropY - dropR * 0.52,
          cx, dropY - dropR * 1.35
        );
        bCtx.closePath();
        const dropGrad = bCtx.createRadialGradient(
          cx - dropR * 0.3, dropY - dropR * 0.1, dropR * 0.1,
          cx, dropY + dropR * 0.2, dropR * 1.2
        );
        dropGrad.addColorStop(0, '#FF4D5A');
        dropGrad.addColorStop(0.45, '#DC2626');
        dropGrad.addColorStop(1, '#6B0711');
        bCtx.fillStyle = dropGrad;
        bCtx.fill();
        bCtx.restore();
      }

      // Ambient holographic particles
      particles.forEach((pt) => {
        const angle = pt.angle + t * pt.speed;
        const px = cx + Math.cos(angle) * scale * pt.radius * 1.85;
        const yProg = (pt.yOffset + t * 0.10) % 1;
        const py = pedestalY - yProg * scale * 2.15;
        const alpha = Math.sin(yProg * Math.PI) * 0.72;
        bCtx.beginPath();
        bCtx.arc(px, py, pt.size, 0, Math.PI * 2);
        bCtx.fillStyle = `rgba(186, 230, 253, ${alpha.toFixed(2)})`;
        bCtx.fill();
      });

      bCtx.restore();

      /* ----------------------------------------------------------------
         2. FRONT CANVAS: Animated White Zigzag Wave INSIDE Blood Drop
            + Bright Front Orbital Rings Wrapping Around Drop & Map
         ---------------------------------------------------------------- */
      fCtx.save();
      fCtx.scale(dpr, dpr);
      fCtx.clearRect(0, 0, cssW, cssH);

      // Compute approximate projected screen bounds of the WebGL 3D Blood Drop
      // WebGL camera: ro=(0, 0.08, 2.85), fov scale=1.85 -> 1 world unit at z=0 maps to (1.85 / 2.85) * (cssH / 2)
      const projScale = (1.85 / 2.85) * (cssH * 0.5);
      const dropScreenCx = cx;
      const dropScreenCy = cssH * 0.50 + 0.08 * projScale + bobY;
      const dropBulbCy = dropScreenCy + 0.30 * projScale;
      const dropRadiusPx = 0.53 * projScale;
      const dropTipY = dropScreenCy - 0.75 * projScale;

      // Clip ECG wave strictly INSIDE the blood drop belly silhouette
      fCtx.save();
      fCtx.beginPath();
      fCtx.moveTo(dropScreenCx, dropTipY);
      fCtx.bezierCurveTo(
        dropScreenCx + dropRadiusPx * 0.48, dropBulbCy - dropRadiusPx * 1.15,
        dropScreenCx + dropRadiusPx * 1.04, dropBulbCy - dropRadiusPx * 0.30,
        dropScreenCx + dropRadiusPx * 0.96, dropBulbCy + dropRadiusPx * 0.25
      );
      fCtx.arc(dropScreenCx, dropBulbCy, dropRadiusPx * 0.96, 0.22, Math.PI - 0.22, false);
      fCtx.bezierCurveTo(
        dropScreenCx - dropRadiusPx * 1.04, dropBulbCy - dropRadiusPx * 0.30,
        dropScreenCx - dropRadiusPx * 0.48, dropBulbCy - dropRadiusPx * 1.15,
        dropScreenCx, dropTipY
      );
      fCtx.closePath();
      fCtx.clip();

      // Animated continuous ECG zigzag wave sweeping smoothly inside the blood drop
      const ecgCenterY = dropBulbCy - dropRadiusPx * 0.06;
      const ecgHalfW = dropRadiusPx * 0.94;
      const ecgAmp = dropRadiusPx * 0.44;
      const samples = 96;
      const sweepPhase = (t * 0.58) % 1;

      // Subtle glowing baseline trace inside the drop
      fCtx.beginPath();
      for (let i = 0; i <= samples; i++) {
        const u = i / samples;
        const x = dropScreenCx - ecgHalfW + u * ecgHalfW * 2;
        const waveU = (u - sweepPhase + 1) % 1;
        const y = ecgCenterY + sampleEcgWaveform(waveU) * ecgAmp;
        if (i === 0) fCtx.moveTo(x, y);
        else fCtx.lineTo(x, y);
      }
      fCtx.strokeStyle = 'rgba(255, 255, 255, 0.26)';
      fCtx.lineWidth = 2.0;
      fCtx.lineCap = 'round';
      fCtx.lineJoin = 'round';
      fCtx.stroke();

      // Bright luminous moving zigzag wave segment with glowing head
      const trailWidth = 0.62;
      fCtx.save();
      fCtx.shadowColor = '#FFFFFF';
      fCtx.shadowBlur = 12;
      fCtx.lineWidth = 3.0;
      fCtx.lineCap = 'round';
      fCtx.lineJoin = 'round';

      for (let i = 0; i < samples; i++) {
        const u0 = i / samples;
        const u1 = (i + 1) / samples;
        // Distance behind sweep head along [0, 1)
        const distBehind = (sweepPhase - u1 + 1) % 1;
        if (distBehind > trailWidth) continue;

        const intensity = Math.pow(1 - distBehind / trailWidth, 1.35);
        const w0 = (u0 - sweepPhase + 1) % 1;
        const w1 = (u1 - sweepPhase + 1) % 1;
        // Skip wrap seam
        if (Math.abs(w1 - w0) > 0.5) continue;

        const x0 = dropScreenCx - ecgHalfW + u0 * ecgHalfW * 2;
        const y0 = ecgCenterY + sampleEcgWaveform(w0) * ecgAmp;
        const x1 = dropScreenCx - ecgHalfW + u1 * ecgHalfW * 2;
        const y1 = ecgCenterY + sampleEcgWaveform(w1) * ecgAmp;

        fCtx.beginPath();
        fCtx.moveTo(x0, y0);
        fCtx.lineTo(x1, y1);
        fCtx.strokeStyle = `rgba(255, 255, 255, ${Math.min(1, intensity * 1.05).toFixed(2)})`;
        fCtx.stroke();
      }

      // Bright glowing pulse head dot riding the zigzag wave
      const headX = dropScreenCx - ecgHalfW + sweepPhase * ecgHalfW * 2;
      const headY = ecgCenterY + sampleEcgWaveform(0.0) * ecgAmp;
      fCtx.beginPath();
      fCtx.arc(headX, headY, 3.8, 0, Math.PI * 2);
      fCtx.fillStyle = '#FFFFFF';
      fCtx.fill();
      fCtx.restore();

      fCtx.restore(); // End blood-drop clip

      // Front Bright Glowing Ring Arc around the Blood Drop
      fCtx.save();
      fCtx.translate(innerRingCx, innerRingCy);
      fCtx.rotate(innerRingAngle);
      fCtx.beginPath();
      fCtx.ellipse(0, 0, innerRingRx, innerRingRy, 0, 0.04, Math.PI - 0.04);
      fCtx.shadowColor = '#E0F2FE';
      fCtx.shadowBlur = 20;
      fCtx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
      fCtx.lineWidth = 2.8;
      fCtx.stroke();

      // Orbiting bright light node on inner ring
      const innerOrbAngle = (t * 0.9) % Math.PI;
      const orbX = Math.cos(innerOrbAngle) * innerRingRx;
      const orbY = Math.sin(innerOrbAngle) * innerRingRy;
      fCtx.beginPath();
      fCtx.arc(orbX, orbY, 4.0, 0, Math.PI * 2);
      fCtx.fillStyle = '#FFFFFF';
      fCtx.fill();
      fCtx.restore();

      // Front Bright Glowing Outer Ring Arc around BOTH Ethiopia Map & Blood Drop
      fCtx.save();
      fCtx.translate(outerRingCx, outerRingCy);
      fCtx.rotate(outerRingAngle);
      fCtx.beginPath();
      fCtx.ellipse(0, 0, outerRingRx, outerRingRy, 0, 0.05, Math.PI - 0.05);
      fCtx.shadowColor = '#7DD3FC';
      fCtx.shadowBlur = 24;
      fCtx.strokeStyle = 'rgba(224, 242, 254, 0.98)';
      fCtx.lineWidth = 2.8;
      fCtx.stroke();

      // Second subtle counter-tilted bright halo ring around map & drop
      const counterAngle = 0.32;
      fCtx.rotate(counterAngle);
      fCtx.beginPath();
      fCtx.ellipse(0, 0, scale * 1.24, scale * 0.31, 0, 0.08, Math.PI - 0.08);
      fCtx.strokeStyle = 'rgba(186, 230, 253, 0.78)';
      fCtx.lineWidth = 2.0;
      fCtx.stroke();
      fCtx.restore();

      // Intense bright glow flares at exact crossing points of the rings & Ethiopia map boundary
      const crossPulse = 0.5 + 0.5 * Math.sin(t * 3.4);
      const outerHits = findPolygonEllipseIntersections(
        projectedMapPoints,
        outerRingCx,
        outerRingCy,
        outerRingRx,
        outerRingRy,
        outerRingAngle
      );
      const counterHits = findPolygonEllipseIntersections(
        projectedMapPoints,
        outerRingCx,
        outerRingCy,
        scale * 1.24,
        scale * 0.31,
        outerRingAngle + counterAngle
      );
      const innerHits = findPolygonEllipseIntersections(
        projectedMapPoints,
        innerRingCx,
        innerRingCy,
        innerRingRx,
        innerRingRy,
        innerRingAngle
      );
      for (const [hx, hy] of [...outerHits, ...counterHits, ...innerHits]) {
        drawBrightCrossingGlow(fCtx, hx, hy, crossPulse);
      }

      fCtx.restore();

      rafId = requestAnimationFrame(renderLayers);
    };

    rafId = requestAnimationFrame(renderLayers);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [webglReady, showPedestal]);

  const handleMouseMove = (event) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const nx = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
    setPointerTarget({
      x: Math.max(-1, Math.min(1, nx)),
      y: Math.max(-1, Math.min(1, ny))
    });
  };

  const handleMouseLeave = () => {
    setPointerTarget({ x: 0, y: 0 });
  };

  return (
    <div
      ref={containerRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={className || 'relative w-full h-[390px] sm:h-[460px] lg:h-[510px] select-none'}
    >
      {/* Back Canvas: Transparent Ethiopia Map, Back Ring Arcs, Pedestal & Particles */}
      <canvas
        ref={backCanvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none z-10"
      />

      {/* Middle Layer: Real WebGL 3D Translucent Crimson Blood Drop */}
      {webglReady && (
        <canvas
          ref={webglCanvasRef}
          className="absolute inset-0 w-full h-full pointer-events-none z-20"
        />
      )}

      {/* Front Canvas: Clipped Moving White ECG Zigzag Wave inside Drop + Front Bright Rings */}
      <canvas
        ref={frontCanvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none z-[25]"
      />

      {/* 4 Floating Glassmorphic Action Pills with 3D Spring Physics */}
      {showPills && ACTION_PILLS.map((pill) => {
        const Icon = pill.icon;
        const isHovered = hoveredPill === pill.id;
        const tx = spring.x * 16 * pill.depth;
        const ty = spring.y * 12 * pill.depth;
        return (
          <button
            key={pill.id}
            type="button"
            onClick={() => onActionClick?.(pill.id)}
            onMouseEnter={() => setHoveredPill(pill.id)}
            onMouseLeave={() => setHoveredPill(null)}
            style={{
              transform: `translate3d(${tx}px, ${ty}px, 0) scale(${isHovered ? 1.06 : 1})`,
              animation: `landing-float 5.5s ease-in-out ${pill.phase}s infinite`
            }}
            className={`absolute ${pill.posClass} z-30 flex items-center gap-2.5 px-3.5 py-2 sm:px-4 sm:py-2.5 rounded-2xl bg-white/92 backdrop-blur-md border border-white/90 shadow-[0_14px_34px_rgba(15,23,42,0.22)] text-slate-800 hover:shadow-[0_18px_40px_rgba(37,99,235,0.28)] transition-shadow duration-200 cursor-pointer text-left`}
          >
            <span className={`w-8 h-8 rounded-xl ${pill.iconBg} flex items-center justify-center shrink-0 shadow-inner`}>
              <Icon className={`w-4 h-4 ${pill.iconColor}`} />
            </span>
            <span className="text-[11px] sm:text-xs font-semibold leading-tight text-slate-800 whitespace-nowrap">
              {pill.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
