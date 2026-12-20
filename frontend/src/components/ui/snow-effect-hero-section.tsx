"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface SnowKenBurnsProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Background image URLs. One or many. */
  images: string[];
  /** Time each slide stays on screen (ms). */
  interval?: number;
  /** Crossfade length (ms). */
  fadeDuration?: number;
  /** Maximum Ken Burns scale. */
  zoom?: number;
  /** Number of snowflakes. */
  snowCount?: number;
  /** Fall speed multiplier. */
  snowSpeed?: number;
  /** Sideways drift. Negative blows left. */
  wind?: number;
  /** Snow follows the pointer in 3D. */
  parallax?: boolean;
  /** Dark overlay for text contrast (0 to 1). */
  overlayOpacity?: number;
}

// Pan directions, in percent of the slide size
const PANS: [number, number][] = [
  [-2, -1.5],
  [2, -1],
  [-1.5, 1.5],
  [1.5, 1],
];

function usePrefersReducedMotion() {
  const [reduced, setReduced] = React.useState(false);
  React.useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return reduced;
}

function KenBurns({
  images,
  interval,
  fadeDuration,
  zoom,
  reduced,
}: {
  images: string[];
  interval: number;
  fadeDuration: number;
  zoom: number;
  reduced: boolean;
}) {
  const [index, setIndex] = React.useState(0);
  const slides = React.useRef<(HTMLDivElement | null)[]>([]);
  const animations = React.useRef<(Animation | undefined)[]>([]);
  const count = images.length;
  const active = count ? index % count : 0;

  React.useEffect(() => {
    if (count < 2) return;
    const id = window.setInterval(() => setIndex((i) => i + 1), interval);
    return () => window.clearInterval(id);
  }, [count, interval]);

  React.useEffect(() => {
    const el = slides.current[active];
    if (!el || reduced) return;
    const [x, y] = PANS[index % PANS.length];
    const near = { transform: `scale(${zoom}) translate(${x}%, ${y}%)` };
    const far = { transform: "scale(1.04) translate(0%, 0%)" };
    const frames = index % 2 === 0 ? [far, near] : [near, far];
    animations.current[active]?.cancel();
    animations.current[active] = el.animate(frames, {
      duration: interval + fadeDuration,
      easing: "linear",
      fill: "both",
      iterations: count === 1 ? Infinity : 1,
      direction: count === 1 ? "alternate" : "normal",
    });
  }, [index, active, count, interval, fadeDuration, zoom, reduced]);

  React.useEffect(
    () => () => animations.current.forEach((a) => a?.cancel()),
    [reduced]
  );

  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden">
      {images.map((src, i) => (
        <div
          key={`${src}-${i}`}
          ref={(el) => { slides.current[i] = el; }}
          className="absolute inset-0 bg-cover bg-center will-change-transform"
          style={{
            backgroundImage: `url("${src}")`,
            opacity: i === active ? 1 : 0,
            transition: `opacity ${fadeDuration}ms ease-in-out`,
          }}
        />
      ))}
    </div>
  );
}

function SnowCanvas({
  count,
  speed,
  wind,
  parallax,
  reduced,
}: {
  count: number;
  speed: number;
  wind: number;
  parallax: boolean;
  reduced: boolean;
}) {
  const canvasRef = React.useRef<HTMLCanvasElement>(null);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.parentElement;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !host || !ctx || reduced) return;

    const sprite = document.createElement("canvas");
    sprite.width = sprite.height = 64;
    const sctx = sprite.getContext("2d")!;
    const gradient = sctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, "rgba(255,255,255,1)");
    gradient.addColorStop(0.4, "rgba(255,255,255,0.8)");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    sctx.fillStyle = gradient;
    sctx.fillRect(0, 0, 64, 64);

    const rand = (min: number, max: number) => Math.random() * (max - min) + min;
    const wrap = (v: number) => ((((v + 1000) % 2000) + 2000) % 2000) - 1000;

    const flakes = Array.from({ length: count }, () => ({
      x: rand(-1000, 1000),
      y: rand(-1000, 1000),
      z: rand(-1000, 1000),
      vx: rand(-1.5, 1.5),
      vy: rand(3, 7),
      vz: rand(-1.5, 1.5),
      size: rand(6, 14),
    }));

    let width = 0;
    let height = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = host.clientWidth;
      height = host.clientHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(host);

    const pointer = { x: 0, y: 0 };
    const camera = { x: 0, y: 0 };
    const onMove = (e: PointerEvent) => {
      const rect = host.getBoundingClientRect();
      pointer.x = e.clientX - rect.left - rect.width / 2;
      pointer.y = e.clientY - rect.top - rect.height / 2;
    };
    if (parallax) host.addEventListener("pointermove", onMove);

    let frame = 0;
    let last = performance.now();

    const draw = (now: number) => {
      const dt = Math.min((now - last) / (1000 / 60), 3);
      last = now;
      const ease = 1 - Math.pow(0.95, dt);
      camera.x += (pointer.x - camera.x) * ease;
      camera.y += (pointer.y - camera.y) * ease;
      ctx.clearRect(0, 0, width, height);
      const focal = height * 0.65;
      for (const f of flakes) {
        f.x = wrap(f.x + (f.vx + wind) * speed * dt);
        f.y = wrap(f.y + f.vy * speed * dt);
        f.z = wrap(f.z + f.vz * speed * dt);
        const depth = 1000 - f.z;
        if (depth < 50) continue;
        const scale = focal / depth;
        const shift = 1 - depth / 1000;
        const px = width / 2 + f.x * scale + camera.x * shift * 0.3;
        const py = height / 2 + f.y * scale + camera.y * shift * 0.3;
        const size = Math.min(f.size * scale, 24);
        ctx.globalAlpha = Math.min(1, Math.max(0.2, scale * 1.2));
        ctx.drawImage(sprite, px - size / 2, py - size / 2, size, size);
      }
      frame = requestAnimationFrame(draw);
    };

    const visibility = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      if (entry.isIntersecting) {
        last = performance.now();
        frame = requestAnimationFrame(draw);
      }
    });
    visibility.observe(host);

    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      visibility.disconnect();
      host.removeEventListener("pointermove", onMove);
      ctx.clearRect(0, 0, width, height);
    };
  }, [count, speed, wind, parallax, reduced]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}

export function SnowKenBurns({
  images = [],
  interval = 7000,
  fadeDuration = 1500,
  zoom = 1.18,
  snowCount = 400,
  snowSpeed = 0.6,
  wind = 0,
  parallax = true,
  overlayOpacity = 0.35,
  className,
  children,
  ...props
}: SnowKenBurnsProps) {
  const reduced = usePrefersReducedMotion();

  return (
    <div
      className={cn(
        "relative isolate overflow-hidden bg-black text-white",
        className
      )}
      {...props}
    >
      <KenBurns
        images={images}
        interval={interval}
        fadeDuration={fadeDuration}
        zoom={zoom}
        reduced={reduced}
      />
      <div
        aria-hidden
        className="absolute inset-0 bg-black"
        style={{ opacity: overlayOpacity }}
      />
      <SnowCanvas
        count={snowCount}
        speed={snowSpeed}
        wind={wind}
        parallax={parallax}
        reduced={reduced}
      />
      {children}
    </div>
  );
}

export default SnowKenBurns;
