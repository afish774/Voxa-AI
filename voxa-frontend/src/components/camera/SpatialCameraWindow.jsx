import React, { memo, useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";

const EMOTION_AURA = {
    neutral: "rgba(255, 255, 255, 0.15)",
    happy: "rgba(252, 211, 77, 0.4)",
    sad: "rgba(96, 165, 250, 0.4)",
    angry: "rgba(248, 113, 113, 0.4)",
    fear: "rgba(167, 139, 250, 0.4)",
    disgust: "rgba(52, 211, 153, 0.4)",
    surprise: "rgba(251, 146, 60, 0.4)"
};

const SpatialCameraWindow = memo(function SpatialCameraWindow({ isActive, onClose, videoRef, onEmotionDetected }) {
    const [currentMood, setCurrentMood] = useState("neutral");
    const [hasMultipleCameras, setHasMultipleCameras] = useState(false);
    const [facingMode, setFacingMode] = useState("user");
    const scanIntervalRef = useRef(null);
    const scanCanvasRef = useRef(null);
    const mountedRef = useRef(true);

    useEffect(() => {
        mountedRef.current = true;
        return () => { mountedRef.current = false; };
    }, []);

    const checkHardwareDevices = useCallback(async () => {
        try {
            if (!navigator.mediaDevices?.enumerateDevices) return;
            const devices = await navigator.mediaDevices.enumerateDevices();
            const videoInputs = devices.filter(d => d.kind === 'videoinput');
            if (mountedRef.current) {
                setHasMultipleCameras(videoInputs.length > 1);
            }
        } catch { /* camera enumeration unsupported */ }
    }, []);

    useEffect(() => {
        let stream = null;
        let cancelled = false;

        if (isActive && navigator.mediaDevices?.getUserMedia) {
            navigator.mediaDevices.getUserMedia({ video: { facingMode } })
                .then((s) => {
                    if (cancelled) {
                        s.getTracks().forEach(track => track.stop());
                        return;
                    }
                    stream = s;
                    if (videoRef.current) videoRef.current.srcObject = s;
                    checkHardwareDevices();
                })
                .catch((err) => console.error("Webcam error:", err));
        }
        return () => {
            cancelled = true;
            if (stream) stream.getTracks().forEach(track => track.stop());
            if (scanIntervalRef.current) clearInterval(scanIntervalRef.current);
        };
    }, [isActive, facingMode, videoRef, checkHardwareDevices]);

    useEffect(() => {
        if (!isActive) return;

        let inFlight = false;
        const abortController = new AbortController();

        scanIntervalRef.current = setInterval(async () => {
            if (document.hidden || inFlight || !videoRef.current || videoRef.current.readyState < 2) return;

            if (!scanCanvasRef.current) {
                const c = document.createElement("canvas");
                c.width = 400;
                c.height = 300;
                scanCanvasRef.current = c;
            }
            const canvas = scanCanvasRef.current;
            const ctx = canvas.getContext("2d");
            if (!ctx) return;
            ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);

            const base64Frame = canvas.toDataURL("image/jpeg", 0.5);
            inFlight = true;

            try {
                const formData = new FormData();
                formData.append("image_b64", base64Frame);

                const response = await fetch("https://afishskibidisigma-voxa-emotion-engine.hf.space/analyze/vision", {
                    method: "POST",
                    body: formData,
                    signal: abortController.signal,
                });

                if (!response.ok) return;

                const data = await response.json();

                if (data.success && data.dominant_emotion && mountedRef.current) {
                    setCurrentMood(data.dominant_emotion);
                    if (onEmotionDetected) onEmotionDetected(data.dominant_emotion);
                }
            } catch (error) {
                if (error?.name !== 'AbortError') {
                    console.error("Failed to reach Python Emotion Engine:", error);
                }
            } finally {
                inFlight = false;
            }
        }, 3000);

        return () => {
            abortController.abort();
            if (scanIntervalRef.current) clearInterval(scanIntervalRef.current);
        };
    }, [isActive, onEmotionDetected, videoRef]);

    const toggleCamera = () => setFacingMode(prev => prev === "user" ? "environment" : "user");

    return (
        <AnimatePresence>
            {isActive && (
                <motion.div
                    style={{
                        position: "fixed", inset: 0, zIndex: 200, display: "flex",
                        alignItems: "flex-start",
                        justifyContent: "flex-end",
                        paddingTop: "clamp(80px, 12vh, 100px)",
                        paddingRight: "clamp(16px, 4vw, 32px)",
                        pointerEvents: "none"
                    }}
                >
                    <motion.div
                        initial={{ opacity: 0, x: 50, y: -20, scale: 0.9 }}
                        animate={{
                            opacity: 1, x: 0, y: 0, scale: 1,
                            boxShadow: `0 24px 50px rgba(0,0,0,0.8), 0 0 30px ${EMOTION_AURA[currentMood] || EMOTION_AURA.neutral}, inset 0 1px 1px rgba(255,255,255,0.2)`
                        }}
                        exit={{ opacity: 0, x: 30, scale: 0.95, transition: { duration: 0.2 } }}
                        transition={{ type: "spring", stiffness: 350, damping: 30, boxShadow: { duration: 1.5 } }}
                        style={{
                            pointerEvents: "auto",
                            width: "clamp(140px, 20vw, 240px)",
                            height: "clamp(180px, 25vh, 340px)",
                            borderRadius: 24,
                            border: `1.5px solid ${EMOTION_AURA[currentMood] || "rgba(255,255,255,0.15)"}`,
                            position: "relative", overflow: "hidden", display: "flex", flexDirection: "column",
                            justifyContent: "space-between", padding: 12, background: "#000"
                        }}
                    >
                        <video id="voxa-camera-feed" ref={videoRef} autoPlay playsInline muted style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", zIndex: 0, transform: facingMode === "user" ? "scaleX(-1)" : "none", transition: "transform 0.3s" }} />

                        {/* Top Controls: Scaled down to fit smaller window */}
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", zIndex: 10 }}>
                            {hasMultipleCameras ? (
                                <motion.button onClick={toggleCamera} aria-label="Switch Camera" className="voxa-liquid-btn voxa-liquid-glass-dark" style={{ width: 32, height: 32, borderRadius: "50%", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", outline: "none" }} whileTap={{ scale: 0.96 }}>
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 10c0-4.4-3.6-8-8-8s-8 3.6-8 8" /><path d="M2 6v4h4" /><path d="M4 14c0 4.4 3.6 8 8 8s8-3.6 8-8" /><path d="M22 18v-4h-4" /></svg>
                                </motion.button>
                            ) : (<div style={{ width: 32, height: 32 }} />)}

                            <motion.button onClick={onClose} aria-label="Close Camera" className="voxa-liquid-btn voxa-liquid-glass-dark" style={{ width: 32, height: 32, borderRadius: "50%", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", outline: "none" }} whileTap={{ scale: 0.96 }}>
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                            </motion.button>
                        </div>

                        {/* Scanner Laser */}
                        <motion.div animate={{ y: ["-10%", "600%", "-10%"] }} transition={{ duration: 4, ease: "linear", repeat: Infinity }} style={{ position: "absolute", top: "10%", left: 0, right: 0, height: 2, background: "linear-gradient(90deg, transparent, rgba(255,255,255,0.8), transparent)", boxShadow: `0 0 20px 2px ${EMOTION_AURA[currentMood] || "rgba(255,255,255,0.6)"}` }} />
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    );
});

export default SpatialCameraWindow;