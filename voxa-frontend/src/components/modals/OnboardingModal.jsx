import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";

const SLIDES = [
    {
        badge: "01 · Voice First",
        title: "Tap the Orb or Press Space",
        body: "Start talking naturally and watch your live transcript appear word-by-word. You can interrupt Voxa anytime by speaking or tapping the orb.",
        tip: "Shortcuts: Space to talk • Esc to interrupt • / to type",
    },
    {
        badge: "02 · Live Vision & Screen",
        title: "Show Your Camera or Screen",
        body: "Swipe up on the orb to open Spatial Camera, or tap Share Screen in the dock so Voxa can see your code, notes, or browser in real time.",
        tip: "Live privacy pills always show when mic, camera, or screen are active.",
    },
    {
        badge: "03 · Smart Memory & Modes",
        title: "Built Around You",
        body: "Say \"Remind me in 10 minutes\" for live alerts, ask \"What do you know about me?\", or say \"Forget that\" anytime. Switch personas and voices in Settings.",
        tip: "100% free neural voices with Nova, Orion, Jarvis & Aanya.",
    },
];

export default function OnboardingModal({ isOpen, onClose, isDark, theme }) {
    const [step, setStep] = useState(0);

    if (!isOpen) return null;
    const slide = SLIDES[step];
    const isLast = step === SLIDES.length - 1;

    const handleFinish = () => {
        setStep(0);
        onClose();
    };

    return (
        <AnimatePresence>
            <div
                style={{
                    position: "fixed",
                    inset: 0,
                    zIndex: 150,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    background: "rgba(0,0,0,0.45)",
                    backdropFilter: "blur(8px)",
                    WebkitBackdropFilter: "blur(8px)",
                    padding: 20,
                }}
                onClick={handleFinish}
            >
                <motion.div
                    initial={{ opacity: 0, y: 28, scale: 0.94 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 18, scale: 0.95 }}
                    transition={{ type: "spring", stiffness: 260, damping: 26 }}
                    onClick={(e) => e.stopPropagation()}
                    style={{
                        width: "min(92vw, 460px)",
                        borderRadius: 32,
                        padding: "clamp(24px, 4vw, 34px)",
                        background: isDark
                            ? "linear-gradient(155deg, rgba(24,24,36,0.78) 0%, rgba(14,14,22,0.72) 100%)"
                            : "linear-gradient(155deg, rgba(255,255,255,0.88) 0%, rgba(246,248,252,0.82) 100%)",
                        backdropFilter: "blur(36px) saturate(195%)",
                        WebkitBackdropFilter: "blur(36px) saturate(195%)",
                        border: isDark ? "1px solid rgba(255,255,255,0.18)" : "1px solid rgba(255,255,255,0.85)",
                        boxShadow: isDark
                            ? "inset 0 1px 0.5px rgba(255,255,255,0.22), 0 36px 90px rgba(0,0,0,0.65)"
                            : "inset 0 1px 0.5px rgba(255,255,255,0.95), 0 32px 72px rgba(15,23,42,0.18)",
                        color: theme.text,
                        display: "flex",
                        flexDirection: "column",
                        gap: 16,
                    }}
                >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                        <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "#a78bfa" }}>
                            {slide.badge}
                        </span>
                        <button
                            type="button"
                            onClick={handleFinish}
                            style={{ background: "none", border: "none", color: theme.textMuted, fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}
                        >
                            Skip
                        </button>
                    </div>

                    <h2 style={{ margin: 0, fontSize: "clamp(22px, 3vw, 26px)", fontWeight: 600, letterSpacing: "-0.02em", lineHeight: 1.2 }}>
                        {slide.title}
                    </h2>

                    <p style={{ margin: 0, fontSize: 15, color: theme.textMuted, lineHeight: 1.55 }}>
                        {slide.body}
                    </p>

                    <div
                        style={{
                            padding: "10px 14px",
                            borderRadius: 14,
                            background: theme.buttonBg,
                            border: `1px solid ${theme.buttonBorder}`,
                            fontSize: 12,
                            color: theme.textMuted,
                            lineHeight: 1.4,
                        }}
                    >
                        {slide.tip}
                    </div>

                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 8 }}>
                        <div style={{ display: "flex", gap: 6 }}>
                            {SLIDES.map((_, idx) => (
                                <button
                                    key={idx}
                                    type="button"
                                    aria-label={`Slide ${idx + 1}`}
                                    onClick={() => setStep(idx)}
                                    style={{
                                        width: idx === step ? 22 : 7,
                                        height: 7,
                                        borderRadius: 999,
                                        border: "none",
                                        background: idx === step ? "#7c3aed" : theme.buttonBorder,
                                        cursor: "pointer",
                                        transition: "all 0.25s",
                                        padding: 0,
                                    }}
                                />
                            ))}
                        </div>

                        <div style={{ display: "flex", gap: 8 }}>
                            {step > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setStep((s) => Math.max(0, s - 1))}
                                    className={`voxa-liquid-btn ${isDark ? "voxa-liquid-glass-dark" : "voxa-liquid-glass-light"}`}
                                    style={{ padding: "9px 16px", borderRadius: 999, fontSize: 13, fontWeight: 500, cursor: "pointer", fontFamily: "inherit" }}
                                >
                                    Back
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => (isLast ? handleFinish() : setStep((s) => s + 1))}
                                className="voxa-liquid-btn voxa-liquid-glass-accent"
                                style={{ padding: "9px 20px", borderRadius: 999, fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}
                            >
                                {isLast ? "Get Started" : "Next"}
                            </button>
                        </div>
                    </div>
                </motion.div>
            </div>
        </AnimatePresence>
    );
}
