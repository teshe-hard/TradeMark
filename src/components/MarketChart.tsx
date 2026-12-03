import React, { useEffect, useRef } from "react";

export interface CandlePoint {
  open: number;
  high: number;
  low: number;
  close: number;
}

export function WaveCanvas({ active = true }: { active?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !active) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let width = 0;
    let height = 0;
    let time = 0;
    let animId = 0;
    let lastPrice = 0.5;
    let candles: Array<{ x: number; open: number; close: number; high: number; low: number }> = [];
    let dots: Array<{ x: number; y: number; r: number; s: number }> = [];

    const newCandle = (x: number) => {
      const open = lastPrice;
      const close = Math.min(0.8, Math.max(0.2, open + (Math.random() - 0.5) * 0.08));
      const high = Math.max(open, close) + Math.random() * 0.03;
      const low = Math.min(open, close) - Math.random() * 0.03;
      lastPrice = close;
      return { x, open, close, high, low };
    };

    const resize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
      candles = [];
      lastPrice = 0.5;
      for (let x = -20; x < width + 40; x += 26) candles.push(newCandle(x));
      dots = Array.from({ length: 36 }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: Math.random() * 1.8 + 0.5,
        s: Math.random() * 0.25 + 0.06,
      }));
    };

    const drawCandles = () => {
      const base = height * 0.62;
      const scale = height * 0.52;
      candles.forEach((c) => {
        const up = c.close >= c.open;
        ctx.strokeStyle = up ? "rgba(0,216,144,.25)" : "rgba(255,82,107,.24)";
        ctx.fillStyle = up ? "rgba(0,216,144,.14)" : "rgba(255,82,107,.12)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(c.x, base - c.high * scale);
        ctx.lineTo(c.x, base - c.low * scale);
        ctx.stroke();
        const top = base - Math.max(c.open, c.close) * scale;
        const bodyH = Math.max(2, Math.abs(c.close - c.open) * scale);
        ctx.fillRect(c.x - 5, top, 10, bodyH);
        ctx.strokeRect(c.x - 5, top, 10, bodyH);
      });
    };

    const drawWaves = () => {
      const layers = [
        { color: "0,216,144", amp: 68, freq: 0.0026, speed: 1.0, off: 0, width: 2.2, glow: 16 },
        { color: "57,155,255", amp: 84, freq: 0.0019, speed: 0.7, off: 2, width: 1.8, glow: 14 },
        { color: "0,173,115", amp: 44, freq: 0.0042, speed: 1.4, off: 4, width: 1.4, glow: 9 },
        { color: "255,200,87", amp: 28, freq: 0.0055, speed: 1.8, off: 6, width: 1, glow: 6 },
      ];
      layers.forEach((l, index) => {
        ctx.beginPath();
        for (let x = 0; x <= width; x += 8) {
          const y =
            height * (0.55 + index * 0.04) +
            Math.sin(x * l.freq + time * l.speed + l.off) * l.amp +
            Math.sin(x * l.freq * 2.7 + time * l.speed * 1.6) * (l.amp * 0.25);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.shadowColor = `rgba(${l.color},.75)`;
        ctx.shadowBlur = l.glow;
        ctx.strokeStyle = `rgba(${l.color},.52)`;
        ctx.lineWidth = l.width;
        ctx.stroke();
        ctx.shadowBlur = 0;

        if (index < 2) {
          ctx.lineTo(width, height);
          ctx.lineTo(0, height);
          ctx.closePath();
          const g = ctx.createLinearGradient(0, height * 0.4, 0, height);
          g.addColorStop(0, `rgba(${l.color},.07)`);
          g.addColorStop(1, `rgba(${l.color},0)`);
          ctx.fillStyle = g;
          ctx.fill();
        }
      });
    };

    const drawDots = () => {
      dots.forEach((d) => {
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(237,245,252,.32)";
        ctx.fill();
        d.y -= d.s;
        if (d.y < -5) {
          d.y = height + 5;
          d.x = Math.random() * width;
        }
      });
    };

    const frame = () => {
      ctx.clearRect(0, 0, width, height);
      drawCandles();
      drawWaves();
      drawDots();
      if (!reduceMotion) {
        time += 0.018;
        candles.forEach((c) => (c.x -= 0.32));
        if (candles.length && candles[0].x < -30) candles.shift();
        const lastX = candles.length ? candles[candles.length - 1].x : width;
        if (lastX < width + 20) candles.push(newCandle(lastX + 26));
        animId = requestAnimationFrame(frame);
      }
    };

    window.addEventListener("resize", resize);
    resize();
    frame();

    return () => {
      window.removeEventListener("resize", resize);
      if (animId) cancelAnimationFrame(animId);
    };
  }, [active]);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 h-full w-full opacity-85"
      aria-hidden="true"
    />
  );
}

export function PriceChartCanvas({
  candles,
  mode = "area",
  height = 240,
  decimals = 2,
}: {
  candles: CandlePoint[];
  mode?: "area" | "candles";
  height?: number;
  decimals?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !candles.length) return;

    const draw = () => {
      if (!canvas.clientWidth) return;
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = height;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      const highs = candles.map((c) => c.high);
      const lows = candles.map((c) => c.low);
      const min = Math.min(...lows);
      const max = Math.max(...highs);
      const span = Math.max(0.0001, max - min);
      const padLeft = 10;
      const padRight = 68;
      const padTop = 14;
      const padBottom = 16;
      const plotW = w - padLeft - padRight;
      const plotH = h - padTop - padBottom;

      const xOf = (i: number) =>
        padLeft + (i / Math.max(1, candles.length - 1)) * plotW;
      const yOf = (v: number) => padTop + ((max - v) / span) * plotH;

      // Subtle horizontal gridlines + price axis
      ctx.font = '11px "JetBrains Mono", monospace';
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      for (let g = 0; g <= 4; g++) {
        const y = padTop + (g / 4) * plotH;
        const val = max - (g / 4) * span;
        ctx.strokeStyle = "rgba(38, 58, 77, 0.45)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padLeft, y);
        ctx.lineTo(w - padRight + 6, y);
        ctx.stroke();

        ctx.fillStyle = "#7f98ad";
        ctx.fillText(val.toFixed(decimals), w - 4, y);
      }

      if (mode === "candles") {
        const step = plotW / Math.max(1, candles.length);
        const bodyW = Math.max(3, Math.min(10, step * 0.62));
        candles.forEach((c, i) => {
          const x = padLeft + i * step + step * 0.5;
          const up = c.close >= c.open;
          const color = up ? "#00d890" : "#ff526b";
          ctx.strokeStyle = color;
          ctx.fillStyle = color;
          ctx.lineWidth = 1.25;

          ctx.beginPath();
          ctx.moveTo(x, yOf(c.high));
          ctx.lineTo(x, yOf(c.low));
          ctx.stroke();

          const top = yOf(Math.max(c.open, c.close));
          const bot = yOf(Math.min(c.open, c.close));
          ctx.fillRect(x - bodyW / 2, top, bodyW, Math.max(2, bot - top));
        });
      } else {
        const grad = ctx.createLinearGradient(0, padTop, 0, h - padBottom);
        grad.addColorStop(0, "rgba(0, 216, 144, 0.28)");
        grad.addColorStop(1, "rgba(0, 216, 144, 0)");

        ctx.beginPath();
        candles.forEach((c, i) => {
          const px = xOf(i);
          const py = yOf(c.close);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.strokeStyle = "#00d890";
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.lineTo(xOf(candles.length - 1), h - padBottom);
        ctx.lineTo(xOf(0), h - padBottom);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();
      }

      // Current price dashed line
      const lastPrice = candles[candles.length - 1].close;
      const lastY = yOf(lastPrice);
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = "rgba(0, 216, 144, 0.5)";
      ctx.beginPath();
      ctx.moveTo(padLeft, lastY);
      ctx.lineTo(w - padRight + 4, lastY);
      ctx.stroke();
      ctx.setLineDash([]);
    };

    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [candles, mode, height, decimals]);

  return (
    <canvas
      ref={canvasRef}
      style={{ height: `${height}px` }}
      className="block w-full"
    />
  );
}
