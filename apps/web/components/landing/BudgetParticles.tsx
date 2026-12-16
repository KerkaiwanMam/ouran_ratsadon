"use client";

// 3D particle hero — the 10 largest ministries rendered as glowing particle
// towers (height ∝ real budget) standing on a rippling "data sea". Particles
// assemble on load, flow upward like money, and the scene can be dragged
// (desktop). Hovering a tower shows the ministry; clicking opens it.
//
// Technique inspired by "Odyssey - 3D Particles Website Prompt" (particle
// canvas behind hero content, staggered intro, live simulation controls),
// re-implemented from scratch around this project's own data. Uses THREE.Points
// + additive blending instead of a bloom pass to stay light on mobile GPUs.

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { SlidersHorizontal, ChevronDown } from "lucide-react";
import { bahtWithExact, formatPct } from "@/lib/format";

export interface HeroBar {
  id: string;
  name: string;
  budget: number;
  percentage: number;
}

interface Params {
  rotateSpeed: number; // 0–10
  flowSpeed: number; // 0–5
  waveAmp: number; // 0–4
  size: number; // 0.5–2
}

const DEFAULT_PARAMS: Params = { rotateSpeed: 2, flowSpeed: 1.5, waveAmp: 1.5, size: 1 };

const SLIDERS: { key: keyof Params; label: string; min: number; max: number; step: number }[] = [
  { key: "rotateSpeed", label: "ความเร็วการหมุน", min: 0, max: 10, step: 0.1 },
  { key: "flowSpeed", label: "ความเร็วเม็ดเงินไหล", min: 0, max: 5, step: 0.1 },
  { key: "waveAmp", label: "ความแรงคลื่นข้อมูล", min: 0, max: 4, step: 0.1 },
  { key: "size", label: "ขนาดอนุภาค", min: 0.5, max: 2, step: 0.05 },
];

// Palette matches the hero headline gradients (amber→teal, violet→cyan).
const AMBER = new THREE.Color("#FBBF24");
const TEAL = new THREE.Color("#2DD4BF");
const VIOLET = new THREE.Color("#8B5CF6");
const CYAN = new THREE.Color("#22D3EE");

const RING_RADIUS = 20;
const TOWER_WIDTH = 4.2;
const GROUND_RADIUS = 46;
const DUST_HEIGHT = 55;

function makeDotTexture(): THREE.Texture | null {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.35, "rgba(255,255,255,0.55)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function towerHeight(budget: number, maxBudget: number): number {
  return 6 + 30 * (maxBudget > 0 ? budget / maxBudget : 0);
}

export default function BudgetParticles({ bars, year }: { bars: HeroBar[]; year: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const paramsRef = useRef<Params>({ ...DEFAULT_PARAMS });
  const requestRenderRef = useRef<() => void>(() => {});
  const router = useRouter();
  const routerRef = useRef(router);
  useEffect(() => {
    routerRef.current = router;
  }, [router]);

  const [hoverIdx, setHoverIdx] = useState(-1);
  const [failed, setFailed] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [values, setValues] = useState<Params>({ ...DEFAULT_PARAMS });

  useEffect(() => {
    const container = containerRef.current;
    if (!container || bars.length === 0) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const finePointer = window.matchMedia("(pointer: fine)").matches;
    const small = container.clientWidth < 768;
    const density = small ? 0.5 : 1;

    // ── Renderer ──
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      setFailed(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.className = "absolute inset-0 h-full w-full";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 500);
    const target = new THREE.Vector3(0, 13, 0);
    const group = new THREE.Group();
    scene.add(group);

    const dot = makeDotTexture();
    const tmp = new THREE.Color();
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    const randomStart = (arr: Float32Array) => {
      for (let i = 0; i < arr.length; i += 3) {
        const r = 70 * Math.cbrt(Math.random());
        const th = Math.random() * Math.PI * 2;
        const ph = Math.acos(2 * Math.random() - 1);
        arr[i] = r * Math.sin(ph) * Math.cos(th);
        arr[i + 1] = 15 + r * Math.cos(ph);
        arr[i + 2] = r * Math.sin(ph) * Math.sin(th);
      }
    };
    const pointsMaterial = (size: number, opacity: number) =>
      new THREE.PointsMaterial({
        size,
        map: dot ?? undefined,
        vertexColors: true,
        transparent: true,
        opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
      });

    // ── Towers (one per ministry) ──
    const maxBudget = bars[0]?.budget ?? 1;
    const towerH = bars.map((b) => towerHeight(b.budget, maxBudget));
    const towerPos = bars.map((_, i) => {
      const a = (i / bars.length) * Math.PI * 2;
      return { x: RING_RADIUS * Math.sin(a), z: RING_RADIUS * Math.cos(a) };
    });
    const perTower = towerH.map((h) => Math.round((250 + 700 * (h / 36)) * density));
    const nBars = perTower.reduce((s, n) => s + n, 0);
    const bIdx = new Uint8Array(nBars);
    const bX = new Float32Array(nBars);
    const bZ = new Float32Array(nBars);
    const bY0 = new Float32Array(nBars);
    const bTop = new Uint8Array(nBars);
    {
      let k = 0;
      const half = TOWER_WIDTH / 2;
      towerH.forEach((h, t) => {
        for (let j = 0; j < perTower[t]; j++, k++) {
          bIdx[k] = t;
          const r = Math.random();
          let lx: number;
          let lz: number;
          if (r < 0.22) {
            // vertical edges keep the silhouette crisp
            lx = Math.random() < 0.5 ? -half : half;
            lz = Math.random() < 0.5 ? -half : half;
            bY0[k] = rnd(0, h);
          } else if (r < 0.3) {
            // roof
            lx = rnd(-half, half);
            lz = rnd(-half, half);
            bY0[k] = h;
            bTop[k] = 1;
          } else if (Math.random() < 0.5) {
            lx = Math.random() < 0.5 ? -half : half;
            lz = rnd(-half, half);
            bY0[k] = rnd(0, h);
          } else {
            lx = rnd(-half, half);
            lz = Math.random() < 0.5 ? -half : half;
            bY0[k] = rnd(0, h);
          }
          bX[k] = towerPos[t].x + lx;
          bZ[k] = towerPos[t].z + lz;
        }
      });
    }
    const barPos = new Float32Array(nBars * 3);
    const barCol = new Float32Array(nBars * 3);
    const barGeo = new THREE.BufferGeometry();
    barGeo.setAttribute("position", new THREE.BufferAttribute(barPos, 3).setUsage(THREE.DynamicDrawUsage));
    barGeo.setAttribute("color", new THREE.BufferAttribute(barCol, 3).setUsage(THREE.DynamicDrawUsage));
    const barMat = pointsMaterial(0.6, 1);
    group.add(new THREE.Points(barGeo, barMat));

    // ── Ground: rippling data sea ──
    const nGround = Math.round(5200 * density);
    const gX = new Float32Array(nGround);
    const gZ = new Float32Array(nGround);
    const groundPos = new Float32Array(nGround * 3);
    const groundCol = new Float32Array(nGround * 3);
    for (let i = 0; i < nGround; i++) {
      const r = Math.sqrt(Math.random()) * GROUND_RADIUS;
      const th = Math.random() * Math.PI * 2;
      gX[i] = r * Math.cos(th);
      gZ[i] = r * Math.sin(th);
      const f = r / GROUND_RADIUS;
      tmp.copy(VIOLET).lerp(CYAN, f);
      const bright = (small ? 1.0 : 1.3) * (1 - 0.55 * f);
      groundCol[i * 3] = tmp.r * bright;
      groundCol[i * 3 + 1] = tmp.g * bright;
      groundCol[i * 3 + 2] = tmp.b * bright;
    }
    const groundGeo = new THREE.BufferGeometry();
    groundGeo.setAttribute("position", new THREE.BufferAttribute(groundPos, 3).setUsage(THREE.DynamicDrawUsage));
    groundGeo.setAttribute("color", new THREE.BufferAttribute(groundCol, 3));
    const groundMat = pointsMaterial(0.6, 1);
    group.add(new THREE.Points(groundGeo, groundMat));

    // ── Dust: slow rising atmosphere ──
    const nDust = Math.round(700 * density);
    const dY0 = new Float32Array(nDust);
    const dustPos = new Float32Array(nDust * 3);
    const dustCol = new Float32Array(nDust * 3);
    for (let i = 0; i < nDust; i++) {
      dustPos[i * 3] = rnd(-55, 55);
      dustPos[i * 3 + 2] = rnd(-55, 55);
      dY0[i] = rnd(0, DUST_HEIGHT);
      const b = rnd(0.3, 0.75);
      dustCol[i * 3] = b;
      dustCol[i * 3 + 1] = b;
      dustCol[i * 3 + 2] = b * 1.1;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3).setUsage(THREE.DynamicDrawUsage));
    dustGeo.setAttribute("color", new THREE.BufferAttribute(dustCol, 3));
    const dustMat = pointsMaterial(0.4, 0.8);
    group.add(new THREE.Points(dustGeo, dustMat));

    // ── Invisible boxes for hover/click picking (rotate with the group) ──
    const pickMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    const pickGeos: THREE.BoxGeometry[] = [];
    const pickers: THREE.Mesh[] = towerH.map((h, t) => {
      const geo = new THREE.BoxGeometry(TOWER_WIDTH * 1.15, h, TOWER_WIDTH * 1.15);
      pickGeos.push(geo);
      const m = new THREE.Mesh(geo, pickMat);
      m.position.set(towerPos[t].x, h / 2, towerPos[t].z);
      m.userData.index = t;
      group.add(m);
      return m;
    });

    if (!reduced) {
      randomStart(barPos);
      randomStart(groundPos);
    }

    // ── Camera framing: scene sits right of the text on wide screens,
    //    below the text on narrow ones ──
    let width = 1;
    let height = 1;
    const frame = () => {
      width = Math.max(1, container.clientWidth);
      height = Math.max(1, container.clientHeight);
      renderer.setSize(width, height, false);
      const aspect = width / height;
      camera.aspect = aspect;
      // Wide: fixed framing. Narrow: back off until the whole ring
      // (≈ ±30 units) fits the screen width.
      const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
      const dist = aspect > 1.15 ? 82 : Math.max(90, 30 / (Math.tan(halfFov) * aspect));
      camera.position.set(0, target.y + dist * 0.34, dist);
      camera.lookAt(target);
      if (aspect > 1.15) camera.setViewOffset(width, height, -width * 0.25, 0, width, height);
      else camera.setViewOffset(width, height, 0, -height * 0.3, width, height);
      camera.updateProjectionMatrix();
    };
    frame();

    // ── Drag rotation (desktop only — never hijacks scroll/zoom) ──
    let controls: OrbitControls | null = null;
    if (finePointer) {
      controls = new OrbitControls(camera, renderer.domElement);
      controls.target.copy(target);
      controls.enableZoom = false;
      controls.enablePan = false;
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      controls.rotateSpeed = 0.5;
      controls.minPolarAngle = 0.6;
      controls.maxPolarAngle = 1.45;
      controls.update();
      renderer.domElement.style.cursor = "grab";
    } else {
      renderer.domElement.style.pointerEvents = "none";
    }

    const hoverIdxRef = { current: -1 };

    // ── Simulation step ──
    // Intro assembly is timed by the wall clock (not frame count) so a tab
    // opened in the background still shows the finished scene on return.
    const introStart = performance.now();
    let t = 0;
    const step = (dt: number) => {
      const p = paramsRef.current;
      t += dt;
      const assembling = !reduced && performance.now() - introStart < 2600;
      const k = assembling ? 1 - Math.pow(0.015, dt) : 1;
      const hov = hoverIdxRef.current;

      for (let i = 0; i < nBars; i++) {
        const b = bIdx[i];
        const h = towerH[b];
        const ty = bTop[i] ? h : reduced ? bY0[i] : (bY0[i] + t * p.flowSpeed * 1.6) % h;
        const i3 = i * 3;
        if (k === 1) {
          barPos[i3] = bX[i];
          barPos[i3 + 1] = ty;
          barPos[i3 + 2] = bZ[i];
        } else {
          barPos[i3] += (bX[i] - barPos[i3]) * k;
          barPos[i3 + 1] = ty - barPos[i3 + 1] < -h * 0.5 ? ty : barPos[i3 + 1] + (ty - barPos[i3 + 1]) * k;
          barPos[i3 + 2] += (bZ[i] - barPos[i3 + 2]) * k;
        }
        const f = ty / h;
        tmp.copy(AMBER).lerp(TEAL, f);
        let bright = (small ? 0.7 : 0.95) * (0.45 + 0.55 * f);
        if (hov >= 0) bright *= b === hov ? 1.7 : 0.35;
        barCol[i3] = tmp.r * bright;
        barCol[i3 + 1] = tmp.g * bright;
        barCol[i3 + 2] = tmp.b * bright;
      }

      const amp = reduced ? 0 : 0.9 * p.waveAmp;
      for (let i = 0; i < nGround; i++) {
        const i3 = i * 3;
        const ty = -0.5 + Math.sin(gX[i] * 0.16 + t * 0.9) * Math.cos(gZ[i] * 0.16 + t * 0.7) * amp;
        if (k === 1) {
          groundPos[i3] = gX[i];
          groundPos[i3 + 1] = ty;
          groundPos[i3 + 2] = gZ[i];
        } else {
          groundPos[i3] += (gX[i] - groundPos[i3]) * k;
          groundPos[i3 + 1] += (ty - groundPos[i3 + 1]) * k;
          groundPos[i3 + 2] += (gZ[i] - groundPos[i3 + 2]) * k;
        }
      }

      for (let i = 0; i < nDust; i++) {
        dustPos[i * 3 + 1] = reduced ? dY0[i] : (dY0[i] + t * (0.4 + p.flowSpeed * 0.35)) % DUST_HEIGHT;
      }

      if (!reduced) group.rotation.y += dt * p.rotateSpeed * 0.06;
      const s = p.size;
      barMat.size = 0.6 * s;
      groundMat.size = 0.6 * s;
      dustMat.size = 0.4 * s;

      barGeo.attributes.position.needsUpdate = true;
      barGeo.attributes.color.needsUpdate = true;
      groundGeo.attributes.position.needsUpdate = true;
      dustGeo.attributes.position.needsUpdate = true;
    };

    const render = () => {
      controls?.update();
      renderer.render(scene, camera);
    };

    // ── Loop: runs only while visible; reduced-motion renders on demand ──
    let raf = 0;
    let last = 0;
    let onScreen = true;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      step(dt);
      render();
    };
    const start = () => {
      if (reduced || raf || !onScreen || document.hidden) return;
      last = 0;
      raf = requestAnimationFrame(loop);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };
    const requestRender = () => {
      if (reduced || !raf) {
        step(0);
        render();
      }
    };
    requestRenderRef.current = requestRender;

    // ── Picking ──
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    const setHover = (idx: number) => {
      if (idx === hoverIdxRef.current) return;
      hoverIdxRef.current = idx;
      setHoverIdx(idx);
      renderer.domElement.style.cursor = idx >= 0 ? "pointer" : "grab";
      requestRender();
    };
    const onMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (e.buttons) {
        setHover(-1);
        return;
      }
      ndc.set((x / rect.width) * 2 - 1, -(y / rect.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const hit = raycaster.intersectObjects(pickers, false)[0];
      setHover(hit ? (hit.object.userData.index as number) : -1);
      if (tooltipRef.current) {
        tooltipRef.current.style.transform = `translate(${Math.min(x + 16, rect.width - 260)}px, ${y + 16}px)`;
      }
    };
    const onLeave = () => setHover(-1);
    const onDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onUp = (e: PointerEvent) => {
      const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
      const idx = hoverIdxRef.current;
      if (moved < 6 && idx >= 0) {
        routerRef.current.push(`/ministry/${encodeURIComponent(bars[idx].id)}?year=${year}`);
      }
    };
    if (finePointer) {
      renderer.domElement.addEventListener("pointermove", onMove);
      renderer.domElement.addEventListener("pointerleave", onLeave);
      renderer.domElement.addEventListener("pointerdown", onDown);
      renderer.domElement.addEventListener("pointerup", onUp);
      controls?.addEventListener("change", () => {
        if (reduced) renderer.render(scene, camera);
      });
    }

    const ro = new ResizeObserver(() => {
      frame();
      requestRender();
    });
    ro.observe(container);
    const io = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      if (onScreen) start();
      else stop();
    });
    io.observe(container);
    const onVisibility = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", onVisibility);

    if (reduced) requestRender();
    else start();

    return () => {
      stop();
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      renderer.domElement.removeEventListener("pointermove", onMove);
      renderer.domElement.removeEventListener("pointerleave", onLeave);
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointerup", onUp);
      controls?.dispose();
      barGeo.dispose();
      groundGeo.dispose();
      dustGeo.dispose();
      barMat.dispose();
      groundMat.dispose();
      dustMat.dispose();
      pickGeos.forEach((g) => g.dispose());
      pickMat.dispose();
      dot?.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      requestRenderRef.current = () => {};
    };
  }, [bars, year]);

  if (failed || bars.length === 0) return null;

  const hovered = hoverIdx >= 0 ? bars[hoverIdx] : null;

  const updateParam = (key: keyof Params, value: number) => {
    paramsRef.current = { ...paramsRef.current, [key]: value };
    setValues(paramsRef.current);
    requestRenderRef.current();
  };

  return (
    <div className="absolute inset-0">
      <div
        ref={containerRef}
        className="absolute inset-0"
        role="img"
        aria-label={`ภาพอนุภาคสามมิติ: งบประมาณ 10 กระทรวงที่ได้รับสูงสุด ปีงบประมาณ ${year} ความสูงของแต่ละตึกแทนวงเงิน`}
      />

      {/* Hover tooltip (desktop) */}
      <div
        ref={tooltipRef}
        className={`pointer-events-none absolute left-0 top-0 z-20 w-60 rounded-xl border border-amber-400/30 bg-black/80 px-3.5 py-2.5 backdrop-blur-sm transition-opacity duration-150 ${
          hovered ? "opacity-100" : "opacity-0"
        }`}
      >
        {hovered && (
          <>
            <p className="text-xs font-semibold text-white leading-snug">{hovered.name}</p>
            <p className="mt-1 text-sm font-bold text-amber-300 tabular-nums">
              {bahtWithExact(hovered.budget).short}
            </p>
            <p className="text-[11px] text-gray-400">
              {formatPct(hovered.percentage)} ของงบรวม · คลิกเพื่อดูรายละเอียด
            </p>
          </>
        )}
      </div>

      {/* Simulation controls (desktop) */}
      <div className="absolute bottom-6 right-6 z-30 hidden md:block">
        <div className="w-64 overflow-hidden rounded-lg border border-amber-400/30 bg-black/80 font-mono text-[11px] text-amber-300 backdrop-blur-sm">
          <button
            type="button"
            onClick={() => setPanelOpen((o) => !o)}
            aria-expanded={panelOpen}
            className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 uppercase tracking-widest cursor-pointer hover:bg-white/5 transition-colors"
          >
            <span className="flex items-center gap-2 opacity-80">
              <SlidersHorizontal size={13} aria-hidden="true" />
              ปรับฉาก 3D
            </span>
            <ChevronDown
              size={14}
              aria-hidden="true"
              className={`transition-transform duration-300 ${panelOpen ? "rotate-180" : ""}`}
            />
          </button>
          <div
            className={`grid transition-[grid-template-rows] duration-300 ease-out ${
              panelOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
            }`}
          >
            <div className="overflow-hidden" inert={!panelOpen}>
              <div className="space-y-3 border-t border-amber-400/20 px-3.5 py-3">
                {SLIDERS.map((s) => (
                  <label key={s.key} className="block">
                    <span className="flex justify-between">
                      <span>{s.label}</span>
                      <span className="tabular-nums opacity-80">{values[s.key].toFixed(1)}</span>
                    </span>
                    <input
                      type="range"
                      min={s.min}
                      max={s.max}
                      step={s.step}
                      value={values[s.key]}
                      onChange={(e) => updateParam(s.key, Number(e.target.value))}
                      className="mt-1.5 w-full cursor-pointer accent-amber-400"
                    />
                  </label>
                ))}
                <p className="text-[10px] leading-relaxed text-amber-300/60">
                  ลากเพื่อหมุนฉาก · ชี้ที่ตึกเพื่อดูงบ · ความสูง = วงเงินจริง
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
