import React, { useEffect, useRef } from 'react';

interface Slam3DCanvasProps {
  f_m: number;
  l_m: number;
  r_m: number;
  b_m: number;
  speed_ms: number;
  imu_r: number;
  motion_ok: boolean;
}

export const Slam3DCanvas: React.FC<Slam3DCanvasProps> = ({
  f_m,
  l_m,
  r_m,
  b_m,
  speed_ms,
  imu_r,
  motion_ok,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const propsRef = useRef({ f_m, l_m, r_m, b_m, speed_ms, imu_r, motion_ok });
  propsRef.current = { f_m, l_m, r_m, b_m, speed_ms, imu_r, motion_ok };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    let scrollZ = 0;
    let sweepAngle = 0;
    let lastTs = performance.now();

    const W = 266;
    const H = 204;

    const draw3DBlock = (
      cx: number,
      cy: number,
      bw: number,
      bh: number,
      depthH: number,
      danger: boolean,
      label: string
    ) => {
      const topY = cy - depthH;
      // Extruded side face
      ctx.fillStyle = danger ? 'rgba(239, 35, 60, 0.24)' : 'rgba(212, 212, 216, 0.14)';
      ctx.strokeStyle = danger ? '#EF233C' : 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = danger ? 1.4 : 1;

      ctx.beginPath();
      ctx.roundRect(cx - bw / 2, topY, bw, bh + depthH, 4);
      ctx.fill();
      ctx.stroke();

      // Top highlight cap
      ctx.fillStyle = danger ? 'rgba(239, 35, 60, 0.45)' : 'rgba(255, 255, 255, 0.16)';
      ctx.beginPath();
      ctx.roundRect(cx - bw / 2, topY, bw, Math.max(5, bh * 0.45), 3);
      ctx.fill();

      // Distance tag
      ctx.font = '600 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = danger ? '#FCA5A5' : '#D4D4D8';
      ctx.fillText(label, cx, topY - 4);
    };

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const p = propsRef.current;

      if (!reducedMotion) {
        const flowSpeed = p.motion_ok ? Math.max(0.45, p.speed_ms * 2.4) : 0.18;
        scrollZ = (scrollZ + dt * flowSpeed) % 1;
        sweepAngle = (sweepAngle + dt * 1.9) % (Math.PI * 2);
      }

      ctx.clearRect(0, 0, W, H);

      // Deep cockpit sky-to-floor gradient
      const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
      bgGrad.addColorStop(0, '#07080B');
      bgGrad.addColorStop(0.32, '#0C0E13');
      bgGrad.addColorStop(1, '#12141B');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);

      const horizonY = 44;
      const vpX = W / 2 + p.imu_r * 2.2;

      // Subtle horizon glow line
      const horGrad = ctx.createLinearGradient(0, horizonY, W, horizonY);
      horGrad.addColorStop(0, 'rgba(239, 35, 60, 0)');
      horGrad.addColorStop(0.5, p.f_m < 0.6 ? 'rgba(239, 35, 60, 0.5)' : 'rgba(255, 255, 255, 0.18)');
      horGrad.addColorStop(1, 'rgba(239, 35, 60, 0)');
      ctx.strokeStyle = horGrad;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      ctx.lineTo(W, horizonY);
      ctx.stroke();

      // Perspective 3D vertical lane lines
      const lanes = [-3.5, -2.5, -1.5, -0.5, 0.5, 1.5, 2.5, 3.5];
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1;
      for (const lane of lanes) {
        ctx.beginPath();
        ctx.moveTo(vpX + lane * 8, horizonY);
        ctx.lineTo(vpX + lane * 56, H);
        ctx.stroke();
      }

      // Moving perspective horizontal grid lines (exponential depth spacing)
      for (let i = 0; i < 8; i++) {
        const t = (i + scrollZ) / 8;
        const eased = t * t;
        const y = horizonY + eased * (H - horizonY);
        ctx.strokeStyle = `rgba(255, 255, 255, ${0.04 + eased * 0.11})`;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }

      // Dynamic LiDAR volumetric sweep cone from robot nose
      const robotX = W / 2;
      const robotY = 158;
      const sweepOffset = Math.sin(sweepAngle) * 58;
      const coneGrad = ctx.createLinearGradient(robotX, robotY, robotX + sweepOffset, horizonY + 12);
      coneGrad.addColorStop(0, 'rgba(239, 35, 60, 0.34)');
      coneGrad.addColorStop(1, 'rgba(239, 35, 60, 0)');
      ctx.fillStyle = coneGrad;
      ctx.beginPath();
      ctx.moveTo(robotX, robotY - 10);
      ctx.lineTo(robotX + sweepOffset - 46, horizonY + 14);
      ctx.lineTo(robotX + sweepOffset + 46, horizonY + 14);
      ctx.closePath();
      ctx.fill();

      // Projected Tesla-style driving corridor path rails
      ctx.strokeStyle = p.motion_ok ? 'rgba(255,255,255,0.45)' : 'rgba(239,35,60,0.65)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(robotX - 24, robotY - 4);
      ctx.lineTo(vpX - 16, horizonY + 20);
      ctx.moveTo(robotX + 24, robotY - 4);
      ctx.lineTo(vpX + 16, horizonY + 20);
      ctx.stroke();

      // 3D Extruded Obstacles from LiDAR F / L / R distances
      const frontNorm = Math.max(0.18, Math.min(1, 1 - (p.f_m - 0.25) / 2.2));
      const frontY = horizonY + 16 + frontNorm * 72;
      const frontW = 28 + frontNorm * 44;
      draw3DBlock(
        vpX,
        frontY,
        frontW,
        10 + frontNorm * 8,
        14 + frontNorm * 14,
        p.f_m < 0.65,
        `F ${p.f_m.toFixed(2)}m`
      );

      const leftX = Math.max(28, robotX - 46 - Math.min(1.6, p.l_m) * 44);
      draw3DBlock(leftX, 118, 26, 12, 18, p.l_m < 0.55, `L ${p.l_m.toFixed(2)}m`);

      const rightX = Math.min(W - 28, robotX + 46 + Math.min(1.6, p.r_m) * 44);
      draw3DBlock(rightX, 118, 26, 12, 18, p.r_m < 0.55, `R ${p.r_m.toFixed(2)}m`);

      // Elliptical 3D safety perimeter ring around robot
      ctx.save();
      ctx.translate(robotX, robotY + 4);
      ctx.scale(1, 0.38);
      ctx.strokeStyle = p.f_m < 0.65 || !p.motion_ok ? '#EF233C' : 'rgba(239, 35, 60, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 44, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Sleek 3D Isometric X-Long Q Robot Chassis
      ctx.save();
      ctx.translate(robotX, robotY);
      // Chassis shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.beginPath();
      ctx.ellipse(0, 14, 24, 9, 0, 0, Math.PI * 2);
      ctx.fill();

      // Left & Right DDSM115 wheel hubs
      ctx.fillStyle = '#272A33';
      ctx.fillRect(-22, -4, 6, 18);
      ctx.fillRect(16, -4, 6, 18);

      // Robot body trapezoid
      const bodyGrad = ctx.createLinearGradient(0, -16, 0, 14);
      bodyGrad.addColorStop(0, '#F4F4F5');
      bodyGrad.addColorStop(1, '#71717A');
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.moveTo(-13, -14);
      ctx.lineTo(13, -14);
      ctx.lineTo(17, 10);
      ctx.lineTo(-17, 10);
      ctx.closePath();
      ctx.fill();

      // Crimson front LiDAR visor bar
      ctx.fillStyle = '#EF233C';
      ctx.fillRect(-9, -11, 18, 3);
      ctx.restore();

      // Rear proximity bar at bottom edge
      ctx.font = '500 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#8E929C';
      ctx.fillText(`3D SLAM LIVE · B:${p.b_m.toFixed(2)}m`, 8, H - 7);

      ctx.textAlign = 'right';
      ctx.fillStyle = p.motion_ok ? '#D4D4D8' : '#EF233C';
      ctx.fillText(p.motion_ok ? 'AUTOPILOT CLEAR' : 'PROXIMITY HOLD', W - 8, H - 7);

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
      width={266}
      height={204}
      data-testid="slam-3d-canvas"
      className="w-full h-[204px] rounded-[12px] border border-white/[0.08] bg-[#08090C] block"
    />
  );
};
