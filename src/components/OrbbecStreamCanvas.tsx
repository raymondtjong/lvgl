import React, { useEffect, useRef } from 'react';
import { CameraStreamMode, YoloDetection } from '../lvgl/simulatorEngine';

interface OrbbecStreamCanvasProps {
  mode: CameraStreamMode;
  detections: YoloDetection[];
  fps: number;
  flashNonce: number;
}

export const OrbbecStreamCanvas: React.FC<OrbbecStreamCanvasProps> = ({
  mode,
  detections,
  fps,
  flashNonce,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const propsRef = useRef({ mode, detections, fps });
  propsRef.current = { mode, detections, fps };
  const flashAlphaRef = useRef(0);

  useEffect(() => {
    if (flashNonce > 0) {
      flashAlphaRef.current = 0.85;
    }
  }, [flashNonce]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    let phase = 0;
    let lastTs = performance.now();

    const W = 434;
    const H = 266;

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const p = propsRef.current;

      if (!reducedMotion) {
        phase += dt * 1.4;
      }

      if (flashAlphaRef.current > 0) {
        flashAlphaRef.current = Math.max(0, flashAlphaRef.current - dt * 3.4);
      }

      ctx.clearRect(0, 0, W, H);

      // Base camera feed scene (monochrome dark room or infrared depth gradient)
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      if (p.mode === 'depth') {
        bg.addColorStop(0, '#180B10');
        bg.addColorStop(0.55, '#1D1218');
        bg.addColorStop(1, '#09090D');
      } else {
        bg.addColorStop(0, '#0C0E13');
        bg.addColorStop(0.55, '#151820');
        bg.addColorStop(1, '#0A0B0F');
      }
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Subtle architectural room perspective lines
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, H * 0.68);
      ctx.lineTo(W, H * 0.68);
      ctx.moveTo(W * 0.52, 0);
      ctx.lineTo(W * 0.52, H * 0.68);
      ctx.stroke();

      // Simulated table surface on right
      ctx.fillStyle = p.mode === 'depth' ? 'rgba(239,35,60,0.12)' : 'rgba(255,255,255,0.05)';
      ctx.fillRect(W * 0.55, H * 0.64, W * 0.42, H * 0.24);

      // Slight lifelike camera sway
      const swayX = reducedMotion ? 0 : Math.sin(phase) * 4;
      const swayY = reducedMotion ? 0 : Math.cos(phase * 0.7) * 2;

      // Silhouette: Person on left
      ctx.save();
      ctx.translate(swayX, swayY);
      ctx.fillStyle = p.mode === 'depth' ? 'rgba(239,35,60,0.45)' : 'rgba(228,228,231,0.16)';
      ctx.beginPath();
      ctx.arc(W * 0.31, H * 0.32, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(W * 0.19, H * 0.43, W * 0.24, H * 0.42, 26);
      ctx.fill();

      // Silhouette: Cup & Bottle on table
      ctx.fillStyle = p.mode === 'depth' ? 'rgba(239,35,60,0.62)' : 'rgba(212,212,216,0.22)';
      ctx.beginPath();
      ctx.roundRect(W * 0.66, H * 0.52, 26, 36, 4);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(W * 0.83, H * 0.54, 22, 34, 6);
      ctx.fill();
      ctx.restore();

      // YOLO Object Detection Overlay
      if (p.mode === 'yolo') {
        for (const det of p.detections) {
          const bx = det.x * W + swayX;
          const by = det.y * H + swayY;
          const bw = det.w * W;
          const bh = det.h * H;
          const isPerson = det.label === 'person';

          ctx.strokeStyle = isPerson ? '#EF233C' : 'rgba(255,255,255,0.82)';
          ctx.lineWidth = isPerson ? 1.8 : 1.2;
          ctx.strokeRect(bx, by, bw, bh);

          // Crisp corner ticks
          const tk = 8;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(bx, by + tk);
          ctx.lineTo(bx, by);
          ctx.lineTo(bx + tk, by);
          ctx.moveTo(bx + bw - tk, by);
          ctx.lineTo(bx + bw, by);
          ctx.lineTo(bx + bw, by + tk);
          ctx.moveTo(bx, by + bh - tk);
          ctx.lineTo(bx, by + bh);
          ctx.lineTo(bx + tk, by + bh);
          ctx.moveTo(bx + bw - tk, by + bh);
          ctx.lineTo(bx + bw, by + bh);
          ctx.lineTo(bx + bw, by + bh - tk);
          ctx.stroke();

          // Label tag (clamped inside canvas width so right-side objects never clip)
          const tag = `${det.label} ${Math.round(det.conf * 100)}% · ${det.dist_m.toFixed(2)}m`;
          ctx.font = '600 10px "JetBrains Mono", monospace';
          const tw = ctx.measureText(tag).width + 10;
          const tagX = Math.max(4, Math.min(bx, W - tw - 4));
          const tagY = Math.max(30, by - 17);
          ctx.fillStyle = isPerson ? '#EF233C' : '#181A20';
          ctx.fillRect(tagX, tagY, tw, 16);
          ctx.fillStyle = '#FFFFFF';
          ctx.fillText(tag, tagX + 5, tagY + 11);
        }
      }

      // Live scanning horizontal shimmer
      if (!reducedMotion) {
        const scanY = ((phase * 38) % H);
        ctx.fillStyle = 'rgba(239, 35, 60, 0.09)';
        ctx.fillRect(0, scanY, W, 2);
      }

      // HUD telemetry overlay
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.fillStyle = 'rgba(8, 8, 10, 0.72)';
      ctx.fillRect(8, 8, 224, 20);
      ctx.fillStyle = '#FFFFFF';
      const modeText =
        p.mode === 'yolo'
          ? 'YOLO STREAM'
          : p.mode === 'depth'
          ? 'ORBBEC DEPTH'
          : 'RAW CAMERA';
      ctx.fillText(`● LIVE ${modeText} · 640×480 · ${p.fps} FPS`, 14, 21);

      // Snapshot shutter flash
      if (flashAlphaRef.current > 0) {
        ctx.fillStyle = `rgba(255, 255, 255, ${flashAlphaRef.current})`;
        ctx.fillRect(0, 0, W, H);
      }

      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(render);
      }
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      width={434}
      height={266}
      data-testid="orbbec-stream-canvas"
      className="w-full h-[266px] rounded-[12px] border border-white/[0.08] bg-[#08090C] block"
    />
  );
};
