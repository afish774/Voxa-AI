// src/config/constants.js

export const PHASES = {
    IDLE: "idle",
    LISTENING: "listening",
    PROCESSING: "processing",
    RESPONDING: "responding",
};

export const SAMPLE_QUERIES = [
    "What's the weather in Dubai right now?",
    "Set a timer for 5 minutes",
    "What's the latest Real Madrid score?",
    "Convert 100 AED to Indian Rupees",
    "Give me my morning briefing",
    "What is Apple's stock price today?",
    "Show me NASA's astronomy picture of the day",
    "Generate an image of a futuristic city at sunset",
];

export const PHASE_CONFIG = {
    [PHASES.IDLE]: { colors: ["#7c3aed", "#9333ea", "#c026d3", "#db2777"], label: "", speed: 0.8, amplitude: 0.13 },
    [PHASES.LISTENING]: { colors: ["#f59e0b", "#f97316", "#84cc16", "#22c55e"], label: "Listening", speed: 4.5, amplitude: 0.26 },
    [PHASES.PROCESSING]: { colors: ["#06b6d4", "#3b82f6", "#6366f1", "#8b5cf6"], label: "Thinking", speed: 2.5, amplitude: 0.19 },
    [PHASES.RESPONDING]: { colors: ["#7c3aed", "#a855f7", "#ec4899", "#f43f5e"], label: "Speaking", speed: 3.5, amplitude: 0.16 },
};

export const THEMES = {
    dark: {
        bg: "#05050a", bgSecondary: "rgba(255,255,255,0.10)", navBg: "rgba(24,24,36,0.52)", navBorder: "rgba(255,255,255,0.18)",
        text: "#ffffff", textMuted: "rgba(255,255,255,0.62)", textFaint: "rgba(255,255,255,0.34)",
        inputBg: "rgba(255,255,255,0.06)", inputBorder: "rgba(255,255,255,0.18)", dropdownBg: "rgba(24,24,36,0.68)",
        dropdownBorder: "rgba(255,255,255,0.18)", dropdownHover: "rgba(255,255,255,0.09)", buttonBg: "rgba(255,255,255,0.06)",
        buttonBorder: "rgba(255,255,255,0.16)", radialGlow: "rgba(80,20,120,0.18)", danger: "#f43f5e",
    },
    light: {
        bg: "#f4f4f6", bgSecondary: "rgba(255,255,255,0.72)", navBg: "rgba(255,255,255,0.56)", navBorder: "rgba(255,255,255,0.78)",
        text: "#111111", textMuted: "rgba(17,17,17,0.65)", textFaint: "rgba(17,17,17,0.38)",
        inputBg: "rgba(255,255,255,0.48)", inputBorder: "rgba(255,255,255,0.72)", dropdownBg: "rgba(255,255,255,0.74)",
        dropdownBorder: "rgba(255,255,255,0.76)", dropdownHover: "rgba(15,23,42,0.05)", buttonBg: "rgba(255,255,255,0.52)",
        buttonBorder: "rgba(255,255,255,0.75)", radialGlow: "rgba(130,70,190,0.08)", danger: "#e11d48",
    },
};

export function lerp(a, b, t) { return a + (b - a) * t; }
export function clamp(val, min, max) { return Math.max(min, Math.min(max, val)); }
export function hexToRgb(hex) { return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]; }
export function rgbToHex(r, g, b) { return "#" + [r, g, b].map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join(""); }
export function lerpColor(hexA, hexB, t) {
    const [r1, g1, b1] = hexToRgb(hexA); const [r2, g2, b2] = hexToRgb(hexB);
    return rgbToHex(lerp(r1, r2, t), lerp(g1, g2, t), lerp(b1, b2, t));
}