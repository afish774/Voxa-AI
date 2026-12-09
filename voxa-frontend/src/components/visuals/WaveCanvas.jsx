import React, { memo, useEffect, useRef } from "react";
import { PHASE_CONFIG, PHASES, lerp, lerpColor, clamp } from "../../config/constants";

const RIBBON_CONFIGS = [
    { yRatio: 0.06, f: 1.0, ph: 0.0, aS: 1.0, thickRatio: 0.038, ci: [0, 1], alpha: 0.55 },
    { yRatio: 0.01, f: 1.35, ph: 1.2, aS: 0.85, thickRatio: 0.028, ci: [1, 2], alpha: 0.45 },
    { yRatio: -0.05, f: 0.72, ph: 2.5, aS: 0.7, thickRatio: 0.022, ci: [2, 3], alpha: 0.38 },
    { yRatio: 0.10, f: 1.75, ph: 3.8, aS: 0.55, thickRatio: 0.016, ci: [3, 0], alpha: 0.28 },
];

const WaveCanvas = memo(function WaveCanvas({ phase, ribbonSplit, isAppMuted, style = {} }) {
    const canvasRef = useRef(null);
    const sizeRef = useRef({ w: 0, h: 0 });
    const stateRef = useRef({
        phaseTime: 0, sidebarProgress: 0, targetSidebar: 0, isAppMuted: false,
        currentColors: [...PHASE_CONFIG[PHASES.IDLE].colors], currentSpeed: PHASE_CONFIG[PHASES.IDLE].speed, currentAmplitude: PHASE_CONFIG[PHASES.IDLE].amplitude,
        targetColors: [...PHASE_CONFIG[PHASES.IDLE].colors], targetSpeed: PHASE_CONFIG[PHASES.IDLE].speed, targetAmplitude: PHASE_CONFIG[PHASES.IDLE].amplitude,
    });
    const rafRef = useRef(null);

    useEffect(() => {
        const cfg = PHASE_CONFIG[phase] || PHASE_CONFIG[PHASES.IDLE];
        stateRef.current.targetColors = [...cfg.colors];
        stateRef.current.targetSpeed = cfg.speed;
        stateRef.current.targetAmplitude = cfg.amplitude;
    }, [phase]);

    useEffect(() => { stateRef.current.targetSidebar = ribbonSplit ? 1 : 0; }, [ribbonSplit]);
    useEffect(() => { stateRef.current.isAppMuted = Boolean(isAppMuted); }, [isAppMuted]);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        let pxBuf = new Float32Array(256);
        let pyBuf = new Float32Array(256);
        let disposed = false;

        const renderFrame = () => {
            const s = stateRef.current;
            const { w, h } = sizeRef.current;
            if (w === 0 || h === 0) return;

            for (let i = 0; i < 4; i++) s.currentColors[i] = lerpColor(s.currentColors[i], s.targetColors[i], 0.025);
            s.currentSpeed = lerp(s.currentSpeed, s.targetSpeed, 0.02);
            s.currentAmplitude = lerp(s.currentAmplitude, s.targetAmplitude, 0.02);
            s.sidebarProgress = lerp(s.sidebarProgress, s.targetSidebar, 0.035);
            ctx.clearRect(0, 0, w, h);

            s.phaseTime += 0.005 * s.currentSpeed;
            const time = s.phaseTime;
            const sp = s.sidebarProgress;
            const mutedMult = s.isAppMuted ? 0.15 : 1;
            const hBaseY = h * 0.52;
            const vBaseX = clamp(w * 0.08, 40, 100);
            const length = Math.max(w, h);
            const steps = Math.min(160, Math.max(72, Math.round(length / 12)));
            const startI = -10;
            const endI = steps + 10;
            const pointCount = endI - startI + 1;

            if (pxBuf.length < pointCount) {
                pxBuf = new Float32Array(pointCount);
                pyBuf = new Float32Array(pointCount);
            }

            const isMobile = w < h;
            const baseDim = isMobile ? w * 1.6 : h;
            const freqScale = isMobile ? 0.5 : 1.0;
            const amp = baseDim * s.currentAmplitude;
            const gradX = lerp(w, 0, sp);
            const gradY = lerp(0, h, sp);

            ctx.globalCompositeOperation = "screen";
            for (let r = 0; r < RIBBON_CONFIGS.length; r++) {
                const ribbon = RIBBON_CONFIGS[r];
                const yOff = h * ribbon.yRatio;
                const thickness = h * ribbon.thickRatio;

                for (let idx = 0; idx < pointCount; idx++) {
                    const i = startI + idx;
                    const n = i / steps;
                    const osc = Math.sin(n * Math.PI * 2.2 * ribbon.f * freqScale + time + ribbon.ph) * amp * ribbon.aS * 0.55
                        + Math.sin(n * Math.PI * 3.7 * ribbon.f * freqScale + time * 0.67 + ribbon.ph * 1.3) * amp * ribbon.aS * 0.28
                        + Math.sin(n * Math.PI * 6.1 * ribbon.f * freqScale + time * 0.42 + ribbon.ph * 0.8) * amp * ribbon.aS * 0.12;
                    const hX = w * n;
                    const hY = hBaseY + yOff + osc;
                    const vX = vBaseX + (yOff * 0.4) + (osc * 0.7);
                    const vY = h * n;
                    pxBuf[idx] = lerp(hX, vX, sp);
                    pyBuf[idx] = lerp(hY, vY, sp);
                }

                const half = thickness / 2;
                const offX = lerp(0, half, sp);
                const offY = lerp(half, 0, sp);
                const grad = ctx.createLinearGradient(0, 0, gradX, gradY);
                const c0 = s.currentColors[ribbon.ci[0]];
                const c1 = s.currentColors[ribbon.ci[1]];
                grad.addColorStop(0, c0 + "00");
                grad.addColorStop(0.12, c0 + "bb");
                grad.addColorStop(0.45, c1 + "ff");
                grad.addColorStop(0.72, c0 + "cc");
                grad.addColorStop(0.88, c1 + "88");
                grad.addColorStop(1, c0 + "00");

                ctx.beginPath();
                ctx.moveTo(pxBuf[0] - offX, pyBuf[0] - offY);
                for (let idx = 1; idx < pointCount; idx++) ctx.lineTo(pxBuf[idx] - offX, pyBuf[idx] - offY);
                for (let idx = pointCount - 1; idx >= 0; idx--) ctx.lineTo(pxBuf[idx] + offX, pyBuf[idx] + offY);
                ctx.closePath();
                ctx.fillStyle = grad;
                ctx.globalAlpha = ribbon.alpha * mutedMult;
                ctx.fill();

                const sg = ctx.createLinearGradient(0, 0, gradX, gradY);
                sg.addColorStop(0, "transparent");
                sg.addColorStop(0.15, c0 + "dd");
                sg.addColorStop(0.5, "#ffffff");
                sg.addColorStop(0.85, c1 + "dd");
                sg.addColorStop(1, "transparent");
                ctx.beginPath();
                ctx.moveTo(pxBuf[0], pyBuf[0]);
                for (let idx = 1; idx < pointCount; idx++) ctx.lineTo(pxBuf[idx], pyBuf[idx]);
                ctx.strokeStyle = sg;
                ctx.lineWidth = 1.5;
                ctx.globalAlpha = 0.72 * mutedMult;
                ctx.stroke();
            }

            const orbX = lerp(w * 0.5, vBaseX, sp);
            const orbY = lerp(hBaseY + h * 0.04, h * 0.5, sp);
            const og = ctx.createRadialGradient(orbX, orbY, 0, orbX, orbY, w * 0.45);
            og.addColorStop(0, s.currentColors[0] + "55");
            og.addColorStop(0.4, s.currentColors[1] + "22");
            og.addColorStop(1, "transparent");

            ctx.globalCompositeOperation = "screen";
            ctx.globalAlpha = 0.6 * mutedMult;
            ctx.fillStyle = og;
            ctx.fillRect(0, 0, w, h);
            ctx.globalCompositeOperation = "source-over";
            ctx.globalAlpha = 1;
        };

        const resize = () => {
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            const nextW = canvas.offsetWidth;
            const nextH = canvas.offsetHeight;
            if (!nextW || !nextH) return;
            const prevW = sizeRef.current.w;
            const prevH = sizeRef.current.h;
            // Prevent mobile browser address-bar show/hide height jitter from wiping the canvas and blinking
            if (prevW > 0 && nextW === prevW && Math.abs(nextH - prevH) < 140) return;
            sizeRef.current.w = nextW;
            sizeRef.current.h = nextH;
            canvas.width = Math.round(nextW * dpr);
            canvas.height = Math.round(nextH * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            renderFrame();
        };
        resize();
        const ro = new ResizeObserver(resize);
        ro.observe(canvas);

        const draw = () => {
            if (disposed || document.hidden) {
                rafRef.current = null;
                return;
            }
            renderFrame();
            rafRef.current = requestAnimationFrame(draw);
        };

        const handleVisibilityChange = () => {
            if (!document.hidden && !disposed && rafRef.current === null) {
                rafRef.current = requestAnimationFrame(draw);
            } else if (document.hidden && rafRef.current !== null) {
                cancelAnimationFrame(rafRef.current);
                rafRef.current = null;
            }
        };

        document.addEventListener("visibilitychange", handleVisibilityChange);
        if (!document.hidden) {
            draw();
        }
        return () => {
            disposed = true;
            document.removeEventListener("visibilitychange", handleVisibilityChange);
            if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
            ro.disconnect();
        };
    }, []);

    return <canvas ref={canvasRef} style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", display: "block", pointerEvents: "none", zIndex: 1, transition: "opacity 0.8s", transform: "translate3d(0, 0, 0)", backfaceVisibility: "hidden", WebkitBackfaceVisibility: "hidden", ...style }} />;
});

export default WaveCanvas;