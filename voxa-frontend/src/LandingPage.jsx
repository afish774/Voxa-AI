import React, { Suspense, lazy, memo, useCallback, useEffect, useState, useRef } from "react";
import { MotionConfig, LayoutGroup, motion, AnimatePresence, useScroll, useTransform, useMotionTemplate, useMotionValue, useSpring, useMotionValueEvent } from "framer-motion";
import { PHASES } from "./config/constants";
import WaveCanvas from "./components/visuals/WaveCanvas";
import { VoxaLogo } from "./components/icons/Icons";

const TabletMockup3D = lazy(() => import("./components/visuals/TabletMockup3D"));

const HERO_VIDEOS = [
    { webm: "/videos/LIGHTTHEME.webm", mp4: "/videos/LIGHTTHEME.mp4", label: "Voxa Live Experience (Light)" },
    { webm: "/videos/darktheme.webm", mp4: "/videos/darktheme.mp4", label: "Voxa Live Experience (Dark)" },
];

const TIMELINE_VIDEOS = [
    { webm: "/videos/login.webm", mp4: "/videos/login.mp4", label: "Sign In" },
    { webm: "/videos/listening.webm", mp4: "/videos/listening.mp4", label: "Start a Call" },
    { webm: "/videos/chatbubbles.webm", mp4: "/videos/chatbubbles.mp4", label: "Get Actionable Intel" },
];

const customEase = [0.16, 1, 0.3, 1];
const springConfig = { type: "spring", stiffness: 200, damping: 24, mass: 0.8 };

const isNightTime = () => {
    const hour = new Date().getHours();
    return hour < 6 || hour >= 19;
};

const LIGHT_PALETTE = {
    primary: "#7c3aed",
    secondary: "#db2777",
    gradient: "linear-gradient(135deg, #7c3aed, #db2777)",
    pageBg: "#fcfcfd",
    meshBg: "#fbfbfd",
    navBg: "rgba(255, 255, 255, 0.56)",
    navBorder: "rgba(255, 255, 255, 0.78)",
    textMain: "#09090b",
    textMuted: "#52525b",
    textFaint: "#71717a",
    border: "rgba(255, 255, 255, 0.72)",
    badgeBg: "linear-gradient(180deg, rgba(255, 255, 255, 0.64) 0%, rgba(255, 255, 255, 0.34) 100%)",
    badgeBorder: "rgba(255, 255, 255, 0.82)",
    badgeShadow: "inset 0 1px 0.5px rgba(255, 255, 255, 0.96), 0 8px 20px -8px rgba(15, 23, 42, 0.10), 0 0 0 0.5px rgba(15, 23, 42, 0.06)",
    cardBg: "linear-gradient(155deg, rgba(255, 255, 255, 0.56) 0%, rgba(255, 255, 255, 0.28) 100%)",
    cardShadow: "inset 0 1px 0.5px rgba(255, 255, 255, 0.92), inset 0 -1px 0 rgba(15, 23, 42, 0.05), 0 18px 42px -18px rgba(15, 23, 42, 0.12), 0 0 0 0.5px rgba(15, 23, 42, 0.06)",
    cardHoverShadow: "inset 0 1px 0.5px rgba(255, 255, 255, 0.96), inset 0 -1px 0 rgba(15, 23, 42, 0.05), 0 24px 52px -20px rgba(15, 23, 42, 0.14), 0 0 0 0.5px rgba(15, 23, 42, 0.07)",
    spotlightTint: "rgba(124, 58, 237, 0.06)",
    visualizerBg: "linear-gradient(155deg, rgba(255, 255, 255, 0.44) 0%, rgba(244, 244, 250, 0.22) 100%)",
    visualizerBorder: "rgba(255, 255, 255, 0.72)",
    visualizerShadow: "inset 0 1px 0.5px rgba(255, 255, 255, 0.88), inset 0 -1px 0 rgba(15, 23, 42, 0.04)",
    orbChipBg: "rgba(255, 255, 255, 0.68)",
    orbChipShadow: "inset 0 1px 0.5px rgba(255, 255, 255, 0.95), 0 10px 22px -6px rgba(15, 23, 42, 0.10), 0 0 0 0.5px rgba(15, 23, 42, 0.05)",
    iconBoxBg: "rgba(124, 58, 237, 0.09)",
    iconBoxBorder: "rgba(124, 58, 237, 0.18)",
    stepInactiveBorder: "rgba(15, 23, 42, 0.14)",
    stepInactiveBg: "rgba(255, 255, 255, 0.68)",
    faqSectionBg: "rgba(255, 255, 255, 0.16)",
    faqActiveBg: "linear-gradient(155deg, rgba(255, 255, 255, 0.68) 0%, rgba(255, 255, 255, 0.36) 100%)",
    faqCardBg: "linear-gradient(155deg, rgba(255, 255, 255, 0.58) 0%, rgba(255, 255, 255, 0.30) 100%)",
    ctaSectionBg: "linear-gradient(180deg, rgba(255, 255, 255, 0.14) 0%, rgba(255, 255, 255, 0.42) 100%)",
    footerBg: "rgba(255, 255, 255, 0.48)",
    skeletonBg: "linear-gradient(180deg, rgba(244, 244, 248, 0.72) 0%, rgba(228, 228, 235, 0.52) 100%)",
    meshTopTint: "radial-gradient(circle, rgba(124, 58, 237, 0.08) 0%, rgba(124, 58, 237, 0.03) 38%, rgba(255,255,255,0) 70%)",
    meshBottomTint: "radial-gradient(circle, rgba(219, 39, 119, 0.07) 0%, rgba(219, 39, 119, 0.025) 38%, rgba(255,255,255,0) 70%)",
    ribbonOpacity: 0.34,
};

const DARK_PALETTE = {
    primary: "#8b5cf6",
    secondary: "#ec4899",
    gradient: "linear-gradient(135deg, #7c3aed, #db2777)",
    pageBg: "#06060b",
    meshBg: "#06060b",
    navBg: "rgba(24, 24, 36, 0.52)",
    navBorder: "rgba(255, 255, 255, 0.18)",
    textMain: "#f8fafc",
    textMuted: "#a1a1aa",
    textFaint: "#71717a",
    border: "rgba(255, 255, 255, 0.16)",
    badgeBg: "linear-gradient(180deg, rgba(255, 255, 255, 0.11) 0%, rgba(255, 255, 255, 0.04) 100%)",
    badgeBorder: "rgba(255, 255, 255, 0.20)",
    badgeShadow: "inset 0 1px 0.5px rgba(255, 255, 255, 0.26), 0 8px 24px -8px rgba(0, 0, 0, 0.45)",
    cardBg: "linear-gradient(155deg, rgba(255, 255, 255, 0.095) 0%, rgba(255, 255, 255, 0.03) 100%)",
    cardShadow: "inset 0 1px 0.5px rgba(255, 255, 255, 0.24), inset 0 -1px 0 rgba(0, 0, 0, 0.42), 0 24px 54px -20px rgba(0, 0, 0, 0.62)",
    cardHoverShadow: "inset 0 1px 0.5px rgba(255, 255, 255, 0.28), inset 0 -1px 0 rgba(0, 0, 0, 0.42), 0 28px 60px -20px rgba(0, 0, 0, 0.68)",
    spotlightTint: "rgba(139, 92, 246, 0.13)",
    visualizerBg: "linear-gradient(155deg, rgba(255, 255, 255, 0.065) 0%, rgba(255, 255, 255, 0.018) 100%)",
    visualizerBorder: "rgba(255, 255, 255, 0.14)",
    visualizerShadow: "inset 0 1px 0.5px rgba(255, 255, 255, 0.18), inset 0 -1px 0 rgba(0, 0, 0, 0.42)",
    orbChipBg: "rgba(28, 28, 44, 0.58)",
    orbChipShadow: "inset 0 1px 0.5px rgba(255, 255, 255, 0.22), 0 12px 24px -6px rgba(0, 0, 0, 0.55)",
    iconBoxBg: "rgba(139, 92, 246, 0.16)",
    iconBoxBorder: "rgba(139, 92, 246, 0.28)",
    stepInactiveBorder: "rgba(255, 255, 255, 0.16)",
    stepInactiveBg: "rgba(255, 255, 255, 0.06)",
    faqSectionBg: "rgba(10, 10, 18, 0.24)",
    faqActiveBg: "linear-gradient(155deg, rgba(255, 255, 255, 0.12) 0%, rgba(255, 255, 255, 0.04) 100%)",
    faqCardBg: "linear-gradient(155deg, rgba(255, 255, 255, 0.095) 0%, rgba(255, 255, 255, 0.03) 100%)",
    ctaSectionBg: "linear-gradient(180deg, rgba(10, 10, 18, 0.18) 0%, rgba(6, 6, 11, 0.52) 100%)",
    footerBg: "rgba(8, 8, 14, 0.48)",
    skeletonBg: "linear-gradient(180deg, rgba(255, 255, 255, 0.08) 0%, rgba(255, 255, 255, 0.02) 100%)",
    meshTopTint: "radial-gradient(circle, rgba(124, 58, 237, 0.15) 0%, rgba(124, 58, 237, 0.05) 38%, rgba(6,6,11,0) 70%)",
    meshBottomTint: "radial-gradient(circle, rgba(219, 39, 119, 0.12) 0%, rgba(219, 39, 119, 0.04) 38%, rgba(6,6,11,0) 70%)",
    ribbonOpacity: 0.38,
};

const IconMic = () => <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" /><path d="M19 10v2a7 7 0 0 1-14 0v-2" /><line x1="12" y1="19" x2="12" y2="22" /></svg>;
const IconBrain = () => <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96.44 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24 2.5 2.5 0 0 1 1.98-3A2.5 2.5 0 0 1 9.5 2Z" /><path d="M14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96.44 2.5 2.5 0 0 0 2.96-3.08 3 3 0 0 0 .34-5.58 2.5 2.5 0 0 0-1.32-4.24 2.5 2.5 0 0 0-1.98-3A2.5 2.5 0 0 0 14.5 2Z" /></svg>;
const IconHistory = () => <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" /><path d="M12 7v5l4 2" /></svg>;
const IconArrowRight = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>;

const AmbientMeshBackground = memo(function AmbientMeshBackground({ palette }) {
    return (
        <div style={{ position: "fixed", top: 0, left: 0, width: "100%", height: "100lvh", minHeight: "100vh", overflow: "hidden", pointerEvents: "none", zIndex: 0, backgroundColor: palette.meshBg, transition: "background-color 0.6s ease", transform: "translate3d(0, 0, 0)", backfaceVisibility: "hidden" }}>
            <div style={{ position: "absolute", top: "-15%", left: "-5%", width: "65vw", height: "65vw", background: palette.meshTopTint, borderRadius: "50%" }} />
            <div style={{ position: "absolute", bottom: "0%", right: "-10%", width: "70vw", height: "70vw", background: palette.meshBottomTint, borderRadius: "50%" }} />
            <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: palette.ribbonOpacity }}
                transition={{ duration: 1.1, ease: customEase }}
                style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
            >
                <WaveCanvas phase={PHASES.IDLE} ribbonSplit={false} isAppMuted={false} />
            </motion.div>
        </div>
    );
});

const RevealText = ({ text, delay = 0, style }) => {
    const words = text.split(" ");
    return (
        <span style={{ display: "inline-flex", flexWrap: "wrap", justifyContent: "center", gap: "0 0.22em", ...style }}>
            {words.map((word, i) => (
                <span key={i} style={{ display: "inline-block", overflow: "hidden", paddingBottom: "0.1em" }}>
                    <motion.span initial={{ y: "120%", rotateZ: 3, opacity: 0 }} animate={{ y: "0%", rotateZ: 0, opacity: 1 }} transition={{ duration: 0.8, ease: customEase, delay: delay + i * 0.06 }} style={{ display: "inline-block", transformOrigin: "bottom left" }}>{word}</motion.span>
                </span>
            ))}
        </span>
    );
};

function SpotlightCard({ children, className, style, palette }) {
    const mouseX = useMotionValue(0);
    const mouseY = useMotionValue(0);
    const [isHovered, setIsHovered] = useState(false);
    const rectRef = useRef(null);

    function handleMouseEnter({ currentTarget }) {
        rectRef.current = currentTarget.getBoundingClientRect();
        setIsHovered(true);
    }

    function handleMouseMove({ currentTarget, clientX, clientY }) {
        const rect = rectRef.current || currentTarget.getBoundingClientRect();
        rectRef.current = rect;
        mouseX.set(clientX - rect.left);
        mouseY.set(clientY - rect.top);
    }

    function handleMouseLeave() {
        rectRef.current = null;
        setIsHovered(false);
    }

    return (
        <motion.div
            onMouseEnter={handleMouseEnter}
            onMouseMove={handleMouseMove}
            onMouseLeave={handleMouseLeave}
            whileHover={{ y: -1, boxShadow: palette.cardHoverShadow }}
            transition={springConfig}
            style={{ position: "relative", overflow: "hidden", background: palette.cardBg, backdropFilter: "blur(26px) saturate(185%)", WebkitBackdropFilter: "blur(26px) saturate(185%)", borderRadius: "clamp(24px, 4vw, 36px)", border: `1px solid ${palette.border}`, boxShadow: palette.cardShadow, ...style }}
            className={className}
        >
            <motion.div
                className="pointer-events-none absolute -inset-px"
                animate={{ opacity: isHovered ? 1 : 0 }}
                transition={{ duration: 0.25 }}
                style={{ background: useMotionTemplate`radial-gradient(760px circle at ${mouseX}px ${mouseY}px, ${palette.spotlightTint}, transparent 60%)`, zIndex: 1, position: "absolute", inset: 0 }}
            />
            <div style={{ position: "relative", zIndex: 2, padding: "clamp(22px, 4.5vw, 48px)", height: "100%", display: "flex", flexDirection: "column" }}>{children}</div>
        </motion.div>
    );
}

const TIMELINE_STEPS = [
    {
        num: "01",
        title: "Sign In",
        description: "Create an account or log in to your Voxa dashboard. Your conversations are securely synced across all devices.",
        scrollTarget: 0.42,
    },
    {
        num: "02",
        title: "Start a Call",
        description: "No typing required. Just speak naturally, and Voxa will listen, parse, and respond in real time with stunning speed.",
        scrollTarget: 0.65,
    },
    {
        num: "03",
        title: "Get Actionable Intel",
        description: "Voxa generates dynamic widgets, beautiful data visualizations, and clear answers instantly on your screen.",
        scrollTarget: 0.88,
    },
];

const STEP_RING_CIRCUMFERENCE = 2 * Math.PI * 20;

const TimelineStepCircle = memo(function TimelineStepCircle({ index, status, palette, isDark }) {
    const isActive = status === "active";
    const isCompleted = status === "completed";
    const gradId = `voxa-step-grad-${index}`;

    const orbBackground = isActive
        ? palette.gradient
        : isCompleted
            ? (isDark ? "rgba(139, 92, 246, 0.18)" : "rgba(124, 58, 237, 0.11)")
            : (isDark ? "rgba(255, 255, 255, 0.05)" : "rgba(255, 255, 255, 0.72)");

    const orbBorder = isActive
        ? "1px solid rgba(255, 255, 255, 0.38)"
        : isCompleted
            ? `1.5px solid ${palette.primary}`
            : `1px solid ${palette.stepInactiveBorder}`;

    const orbColor = isActive
        ? "#ffffff"
        : isCompleted
            ? palette.primary
            : palette.textFaint;

    const orbShadow = isActive
        ? "inset 0 1px 0 rgba(255, 255, 255, 0.42), 0 8px 22px -6px rgba(124, 58, 237, 0.55)"
        : isCompleted
            ? (isDark ? "inset 0 1px 0 rgba(255, 255, 255, 0.14)" : "inset 0 1px 0 rgba(255, 255, 255, 0.75)")
            : (isDark ? "inset 0 1px 0 rgba(255, 255, 255, 0.08)" : "inset 0 1px 0 rgba(255, 255, 255, 0.9)");

    return (
        <div style={{ position: "relative", width: 44, height: 44, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            {isActive && (
                <div
                    className="voxa-step-halo"
                    style={{
                        position: "absolute",
                        inset: -4,
                        borderRadius: "50%",
                        border: "1.5px solid rgba(124, 58, 237, 0.45)",
                        pointerEvents: "none",
                    }}
                />
            )}
            <svg
                width="44"
                height="44"
                viewBox="0 0 44 44"
                style={{
                    position: "absolute",
                    inset: 0,
                    pointerEvents: "none",
                    transform: "rotate(-90deg)",
                    opacity: isActive ? 1 : 0,
                    transition: "opacity 0.25s ease",
                }}
            >
                <defs>
                    <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#7c3aed" />
                        <stop offset="100%" stopColor="#db2777" />
                    </linearGradient>
                </defs>
                <circle
                    cx="22"
                    cy="22"
                    r="20"
                    fill="none"
                    stroke={`url(#${gradId})`}
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeDasharray={STEP_RING_CIRCUMFERENCE}
                    strokeDashoffset={isActive ? 0 : STEP_RING_CIRCUMFERENCE}
                    style={{ transition: "stroke-dashoffset 0.52s cubic-bezier(0.16, 1, 0.3, 1)" }}
                />
            </svg>
            <div
                style={{
                    width: 36,
                    height: 36,
                    borderRadius: "50%",
                    background: orbBackground,
                    border: orbBorder,
                    color: orbColor,
                    boxShadow: orbShadow,
                    transform: isActive ? "scale(1.05)" : "scale(1)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    transition: "transform 0.32s cubic-bezier(0.16, 1, 0.3, 1), background 0.28s ease, border-color 0.28s ease, color 0.28s ease, box-shadow 0.28s ease",
                    position: "relative",
                    zIndex: 2,
                }}
            >
                <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    style={{
                        position: "absolute",
                        opacity: isCompleted ? 1 : 0,
                        transform: isCompleted ? "scale(1)" : "scale(0.65)",
                        transition: "opacity 0.22s ease, transform 0.28s cubic-bezier(0.16, 1, 0.3, 1)",
                        pointerEvents: "none",
                    }}
                >
                    <path
                        d="M5 12.5l4.5 4.5L19 7.5"
                        strokeDasharray={24}
                        strokeDashoffset={isCompleted ? 0 : 24}
                        style={{ transition: "stroke-dashoffset 0.32s cubic-bezier(0.16, 1, 0.3, 1)" }}
                    />
                </svg>
                <span
                    style={{
                        position: "absolute",
                        fontVariantNumeric: "tabular-nums",
                        fontSize: 14,
                        fontWeight: 700,
                        lineHeight: 1,
                        opacity: isCompleted ? 0 : 1,
                        transform: isCompleted ? "scale(0.65)" : "scale(1)",
                        transition: "opacity 0.2s ease, transform 0.26s cubic-bezier(0.16, 1, 0.3, 1)",
                        pointerEvents: "none",
                    }}
                >
                    {index + 1}
                </span>
            </div>
        </div>
    );
});

const STICKY_MEDIA_QUERY = "(min-width: 960px) and (min-height: 640px)";
const MOBILE_MEDIA_QUERY = "(max-width: 767px)";

const StickyTimeline = memo(function StickyTimeline({ palette, isDark }) {
    const containerRef = useRef(null);
    const { scrollYProgress } = useScroll({ target: containerRef, offset: ["start end", "end end"] });
    const smoothTimeline = useSpring(scrollYProgress, { stiffness: 130, damping: 28, mass: 0.35, restDelta: 0.001 });
    const timelineRiseY = useTransform(smoothTimeline, [0, 0.32], ["22dvh", "0dvh"]);
    const timelineRiseScale = useTransform(smoothTimeline, [0, 0.32], [0.95, 1]);
    const seg1Progress = useTransform(smoothTimeline, [0.44, 0.61], [0, 1]);
    const seg2Progress = useTransform(smoothTimeline, [0.66, 0.82], [0, 1]);
    const tabletProgress = useTransform(smoothTimeline, [0.38, 1], [0, 1]);
    const segmentProgresses = [seg1Progress, seg2Progress];
    const [activeStep, setActiveStep] = useState(0);
    const [isStickyDesktop, setIsStickyDesktop] = useState(() => (
        typeof window !== "undefined" ? window.matchMedia(STICKY_MEDIA_QUERY).matches : true
    ));
    const [isMobileViewport, setIsMobileViewport] = useState(() => (
        typeof window !== "undefined" ? window.matchMedia(MOBILE_MEDIA_QUERY).matches : false
    ));
    const isStickyDesktopRef = useRef(isStickyDesktop);

    useEffect(() => {
        isStickyDesktopRef.current = isStickyDesktop;
    }, [isStickyDesktop]);

    useEffect(() => {
        const mq = window.matchMedia(STICKY_MEDIA_QUERY);
        const onChange = (e) => setIsStickyDesktop(e.matches);
        mq.addEventListener("change", onChange);
        const mqMobile = window.matchMedia(MOBILE_MEDIA_QUERY);
        const onMobileChange = (e) => setIsMobileViewport(e.matches);
        mqMobile.addEventListener("change", onMobileChange);
        return () => {
            mq.removeEventListener("change", onChange);
            mqMobile.removeEventListener("change", onMobileChange);
        };
    }, []);

    useMotionValueEvent(smoothTimeline, "change", (latest) => {
        if (!isStickyDesktopRef.current) return;
        const step = latest < 0.61 ? 0 : latest < 0.82 ? 1 : 2;
        setActiveStep(prev => (prev !== step ? step : prev));
    });

    const handleStepClick = useCallback((idx) => {
        if (!isStickyDesktopRef.current) {
            setActiveStep(idx);
            return;
        }
        const container = containerRef.current;
        if (!container) {
            setActiveStep(idx);
            return;
        }
        const rect = container.getBoundingClientRect();
        const sectionTop = window.scrollY + rect.top;
        const sectionHeight = container.offsetHeight;
        const targetProgress = TIMELINE_STEPS[idx].scrollTarget;
        const targetY = sectionTop - window.innerHeight + targetProgress * sectionHeight;
        window.scrollTo({ top: Math.max(0, targetY), behavior: "smooth" });
    }, []);

    const activeVideo = TIMELINE_VIDEOS[activeStep];
    const activeMeta = TIMELINE_STEPS[activeStep];

    const renderStepsList = () => (
        <div style={{ display: "flex", flexDirection: "column" }}>
            {TIMELINE_STEPS.map((step, i) => {
                const isCompleted = activeStep > i;
                const isCurrent = activeStep === i;
                const status = isCurrent ? "active" : isCompleted ? "completed" : "upcoming";
                const isLast = i === TIMELINE_STEPS.length - 1;

                return (
                    <div
                        key={step.num}
                        style={{
                            display: "grid",
                            gridTemplateColumns: "44px minmax(0, 1fr)",
                            columnGap: "clamp(10px, 2.2vw, 20px)",
                            alignItems: "stretch",
                        }}
                    >
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                            <button
                                type="button"
                                onClick={() => handleStepClick(i)}
                                aria-label={`Go to step ${i + 1}: ${step.title}`}
                                style={{
                                    background: "transparent",
                                    border: "none",
                                    padding: 0,
                                    margin: 0,
                                    borderRadius: "50%",
                                    cursor: "pointer",
                                    display: "inline-flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                }}
                            >
                                <TimelineStepCircle index={i} status={status} palette={palette} isDark={isDark} />
                            </button>
                            {!isLast && (
                                <div
                                    style={{
                                        position: "relative",
                                        width: 2,
                                        flex: 1,
                                        minHeight: 24,
                                        margin: "6px 0",
                                        borderRadius: 999,
                                        background: palette.border,
                                        overflow: "hidden",
                                    }}
                                >
                                    {isStickyDesktop ? (
                                        <motion.div
                                            style={{
                                                width: "100%",
                                                height: "100%",
                                                scaleY: segmentProgresses[i],
                                                transformOrigin: "top center",
                                                background: palette.gradient,
                                                borderRadius: 999,
                                                willChange: "transform",
                                            }}
                                        />
                                    ) : (
                                        <div
                                            style={{
                                                width: "100%",
                                                height: "100%",
                                                transform: `scaleY(${isCompleted ? 1 : 0})`,
                                                transformOrigin: "top center",
                                                transition: "transform 0.38s cubic-bezier(0.16, 1, 0.3, 1)",
                                                background: palette.gradient,
                                                borderRadius: 999,
                                            }}
                                        />
                                    )}
                                </div>
                            )}
                        </div>
                        <div
                            role="button"
                            tabIndex={0}
                            onClick={() => handleStepClick(i)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                    e.preventDefault();
                                    handleStepClick(i);
                                }
                            }}
                            style={{
                                padding: isStickyDesktop ? "clamp(6px, 1.2dvh, 10px) clamp(12px, 2vw, 16px) clamp(8px, 1.5dvh, 14px)" : "8px clamp(10px, 3vw, 16px) 12px",
                                marginBottom: isLast ? 0 : (isStickyDesktop ? "clamp(6px, 1.2dvh, 10px)" : 10),
                                borderRadius: 20,
                                background: isCurrent
                                    ? (isDark ? "linear-gradient(155deg, rgba(255, 255, 255, 0.08) 0%, rgba(255, 255, 255, 0.025) 100%)" : "linear-gradient(155deg, rgba(255, 255, 255, 0.68) 0%, rgba(255, 255, 255, 0.34) 100%)")
                                    : "transparent",
                                border: `1px solid ${isCurrent ? (isDark ? "rgba(255, 255, 255, 0.14)" : "rgba(255, 255, 255, 0.72)") : "transparent"}`,
                                boxShadow: isCurrent ? (isDark ? "inset 0 1px 0 rgba(255, 255, 255, 0.12)" : "inset 0 1px 0 rgba(255, 255, 255, 0.88)") : "none",
                                cursor: "pointer",
                                outline: "none",
                                transition: "background 0.28s ease, border-color 0.28s ease, box-shadow 0.28s ease",
                            }}
                        >
                            <div
                                style={{
                                    fontSize: 11,
                                    fontWeight: 700,
                                    letterSpacing: "0.12em",
                                    color: isCurrent || isCompleted ? palette.primary : palette.textFaint,
                                    marginBottom: 4,
                                    transition: "color 0.25s ease",
                                }}
                            >
                                STEP {step.num}
                            </div>
                            <h3
                                style={{
                                    fontSize: isStickyDesktop ? "clamp(20px, min(2.4vw, 3dvh), 26px)" : "clamp(20px, 4.8vw, 26px)",
                                    fontWeight: 700,
                                    color: isCurrent || isCompleted ? palette.textMain : palette.textFaint,
                                    margin: "0 0 6px 0",
                                    letterSpacing: "-0.03em",
                                    transition: "color 0.25s ease",
                                }}
                            >
                                {step.title}
                            </h3>
                            <div
                                style={{
                                    display: "grid",
                                    gridTemplateRows: isCurrent ? "1fr" : "0fr",
                                    opacity: isCurrent ? 1 : 0,
                                    transition: "grid-template-rows 0.32s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.24s ease",
                                }}
                            >
                                <div style={{ overflow: "hidden" }}>
                                    <p
                                        style={{
                                            fontSize: isStickyDesktop ? "clamp(14.5px, min(1.5vw, 2.1dvh), 17px)" : "clamp(15px, 3.6vw, 17px)",
                                            color: palette.textMuted,
                                            lineHeight: 1.58,
                                            margin: 0,
                                            paddingTop: 2,
                                            fontWeight: 400,
                                        }}
                                    >
                                        {step.description}
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>
                );
            })}
        </div>
    );

    return (
        <section
            ref={containerRef}
            id="how-it-works"
            style={{
                position: "relative",
                height: isStickyDesktop ? "260dvh" : "auto",
                padding: isStickyDesktop ? 0 : "clamp(56px, 8vh, 92px) clamp(16px, 5vw, 24px)",
                backgroundColor: "transparent",
                zIndex: 10,
            }}
        >
            {isStickyDesktop ? (
                <div
                    style={{
                        position: "sticky",
                        top: 0,
                        height: "100dvh",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        padding: "clamp(64px, 8dvh, 84px) max(5%, 24px) clamp(16px, 2.5dvh, 28px) max(5%, 24px)",
                        overflow: "hidden",
                    }}
                >
                    <div className="timeline-desktop-grid">
                        <div className="timeline-text" style={{ position: "relative" }}>
                            <div className="timeline-header">
                                <h2 style={{ fontSize: "clamp(32px, min(4.2vw, 5.2dvh), 54px)", fontWeight: 700, color: palette.textMain, letterSpacing: "-0.04em", margin: "0 0 10px 0" }}>How it works.</h2>
                                <p style={{ fontSize: "clamp(16px, min(1.8vw, 2.4dvh), 21px)", color: palette.textMuted, margin: 0, letterSpacing: "-0.01em", fontWeight: 400 }}>Three simple steps to absolute productivity.</p>
                            </div>
                            {renderStepsList()}
                        </div>
                        <motion.div className="timeline-visual" style={{ y: timelineRiseY, scale: timelineRiseScale, display: "flex", flexDirection: "column", alignItems: "center", gap: 10, willChange: "transform", contain: "layout style" }}>
                            <div style={{ width: "100%", height: "clamp(360px, 64dvh, 600px)", position: "relative" }}>
                                <Suspense fallback={
                                    <div style={{ width: "100%", height: "100%", borderRadius: 36, background: palette.skeletonBg }} />
                                }>
                                    <TabletMockup3D
                                        orientation="portrait"
                                        videos={TIMELINE_VIDEOS}
                                        activeIndex={activeStep}
                                        scrollProgress={tabletProgress}
                                        isDark={isDark}
                                    />
                                </Suspense>
                            </div>
                        </motion.div>
                    </div>
                </div>
            ) : (
                <div className="timeline-nonsticky-shell">
                    <div className="timeline-nonsticky-header">
                        <h2 style={{ fontSize: "clamp(30px, 8vw, 48px)", fontWeight: 700, color: palette.textMain, letterSpacing: "-0.04em", margin: "0 0 10px 0" }}>How it works.</h2>
                        <p style={{ fontSize: "clamp(15px, 3.8vw, 20px)", color: palette.textMuted, margin: 0, letterSpacing: "-0.01em", fontWeight: 400 }}>Three simple steps to absolute productivity.</p>
                    </div>
                    <div className="timeline-nonsticky-body">
                        {!isMobileViewport && activeVideo && (
                            <div className="timeline-mobile-preview">
                                <div
                                    style={{
                                        width: "min(100%, 280px, 40dvh)",
                                        aspectRatio: "3 / 4",
                                        borderRadius: 24,
                                        padding: 8,
                                        background: isDark ? "linear-gradient(180deg, #272936 0%, #151722 100%)" : "linear-gradient(180deg, #e2e8f0 0%, #cbd5e1 100%)",
                                        boxShadow: isDark ? "0 20px 44px -16px rgba(0, 0, 0, 0.65)" : "0 18px 40px -16px rgba(15, 23, 42, 0.16)",
                                    }}
                                >
                                    <div style={{ width: "100%", height: "100%", background: "#090a10", borderRadius: 18, padding: 5, position: "relative", overflow: "hidden" }}>
                                        <video
                                            key={activeStep}
                                            autoPlay
                                            loop
                                            muted
                                            playsInline
                                            style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: 16, display: "block" }}
                                        >
                                            {activeVideo.mp4 && <source src={activeVideo.mp4} type="video/mp4" />}
                                            {activeVideo.webm && <source src={activeVideo.webm} type="video/webm" />}
                                        </video>
                                        <div
                                            style={{
                                                position: "absolute",
                                                top: 12,
                                                left: 12,
                                                padding: "4px 10px",
                                                borderRadius: 999,
                                                background: "rgba(9, 10, 16, 0.72)",
                                                border: "1px solid rgba(255, 255, 255, 0.14)",
                                                color: "#f8fafc",
                                                fontSize: 11,
                                                fontWeight: 600,
                                                letterSpacing: "0.06em",
                                            }}
                                        >
                                            STEP {activeMeta.num} · {activeMeta.title}
                                        </div>
                                    </div>
                                </div>
                                <div style={{ display: "flex", justifyContent: "center", gap: 8, marginTop: 12 }}>
                                    {TIMELINE_STEPS.map((s, idx) => {
                                        const isPillActive = activeStep === idx;
                                        return (
                                            <button
                                                key={s.num}
                                                type="button"
                                                onClick={() => handleStepClick(idx)}
                                                aria-label={`Preview step ${idx + 1}: ${s.title}`}
                                                className={`voxa-liquid-btn ${isDark ? "voxa-liquid-glass-dark" : "voxa-liquid-glass-light"}`}
                                                style={{
                                                    padding: "5px 12px",
                                                    borderRadius: 999,
                                                    fontSize: 12,
                                                    fontWeight: 600,
                                                    letterSpacing: "0.04em",
                                                    cursor: "pointer",
                                                    borderColor: isPillActive ? palette.primary : undefined,
                                                    color: isPillActive ? palette.primary : palette.textMuted,
                                                }}
                                            >
                                                {s.num}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                        <div className="timeline-steps-list">
                            {renderStepsList()}
                        </div>
                    </div>
                </div>
            )}
        </section>
    );
});

const UnifiedModelsVisualizer = memo(function UnifiedModelsVisualizer({ palette, isDark }) {
    return (
        <div style={{ position: "relative", width: "100%", minWidth: 0, minHeight: "clamp(220px, 52vw, 290px)", background: palette.visualizerBg, borderRadius: "clamp(20px, 3.5vw, 28px)", border: `1px solid ${palette.visualizerBorder}`, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", boxShadow: palette.visualizerShadow }}>
            <div style={{ position: "absolute", width: "100%", height: "100%", background: "radial-gradient(circle at center, rgba(124,58,237,0.12) 0%, transparent 62%)" }} />
            <div className="voxa-pulse-ring" style={{ position: "absolute", width: "clamp(80px, 20vw, 120px)", height: "clamp(80px, 20vw, 120px)", border: `1px solid ${palette.primary}`, borderRadius: "50%" }} />
            <div className="voxa-pulse-ring-slow" style={{ position: "absolute", width: "clamp(80px, 20vw, 120px)", height: "clamp(80px, 20vw, 120px)", border: `1px dashed ${palette.secondary}`, borderRadius: "50%" }} />

            <div className="voxa-float-a" style={{ position: "absolute", top: "10%", left: "8%", width: "clamp(38px, 9vw, 52px)", height: "clamp(38px, 9vw, 52px)", background: palette.orbChipBg, backdropFilter: "blur(10px)", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: palette.orbChipShadow, zIndex: 5 }}>
                <img src="https://img.icons8.com/ios/100/chatgpt.png" alt="OpenAI GPT" loading="lazy" decoding="async" style={{ width: "45%", height: "45%", filter: isDark ? "invert(1) brightness(1.1)" : "none" }} />
            </div>
            <div className="voxa-float-b" style={{ position: "absolute", top: "12%", right: "8%", width: "clamp(38px, 9vw, 52px)", height: "clamp(38px, 9vw, 52px)", background: palette.orbChipBg, backdropFilter: "blur(10px)", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: palette.orbChipShadow, zIndex: 5 }}>
                <img src="https://cdn.simpleicons.org/anthropic/d97757" alt="Anthropic Claude" loading="lazy" decoding="async" style={{ width: "45%", height: "45%" }} />
            </div>
            <div className="voxa-float-c" style={{ position: "absolute", bottom: "10%", right: "16%", width: "clamp(38px, 9vw, 52px)", height: "clamp(38px, 9vw, 52px)", background: palette.orbChipBg, backdropFilter: "blur(10px)", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: palette.orbChipShadow, zIndex: 5 }}>
                <img src="https://cdn.simpleicons.org/googlegemini/8E75B2" alt="Google Gemini" loading="lazy" decoding="async" style={{ width: "45%", height: "45%" }} />
            </div>
            <motion.div whileHover={{ scale: 1.03 }} transition={springConfig} style={{ position: "relative", zIndex: 10, width: "clamp(64px, 14vw, 88px)", height: "clamp(64px, 14vw, 88px)", display: "flex", alignItems: "center", justifyContent: "center", filter: "drop-shadow(0 18px 34px rgba(14, 165, 233, 0.28))" }}>
                <VoxaLogo size="100%" isDark={isDark} style={{ width: "100%", height: "100%" }} />
            </motion.div>
        </div>
    );
});

const FeaturesSection = memo(function FeaturesSection({ palette, isDark }) {
    return (
        <section id="features" style={{ padding: "clamp(64px, 9vh, 148px) clamp(16px, 5vw, 24px)", background: "transparent", position: "relative", zIndex: 10 }}>
            <div style={{ maxWidth: 1200, margin: "0 auto" }}>
                <div style={{ textAlign: "center", marginBottom: "clamp(36px, 6vw, 80px)" }}>
                    <h2 style={{ fontSize: "clamp(32px, 8vw, 56px)", fontWeight: 700, color: palette.textMain, letterSpacing: "-0.04em", margin: "0 0 12px 0" }}>Beyond a text box.</h2>
                    <p style={{ fontSize: "clamp(16px, 4vw, 22px)", color: palette.textMuted, lineHeight: 1.5, letterSpacing: "-0.01em", fontWeight: 400 }}>Designed with frontend precision and AI power.</p>
                </div>
                <div className="bento-grid">
                    <motion.div initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.12 }} transition={{ duration: 0.65, ease: customEase }} className="col-span-2">
                        <SpotlightCard palette={palette} style={{ minHeight: "auto" }}>
                            <div className="unified-feature-grid">
                                <div style={{ minWidth: 0 }}>
                                    <div style={{ color: "#fff", marginBottom: "clamp(20px, 4vw, 32px)", background: palette.primary, width: "clamp(48px, 10vw, 64px)", height: "clamp(48px, 10vw, 64px)", display: "flex", alignItems: "center", justifyContent: "center", borderRadius: "18px", boxShadow: "0 10px 20px -5px rgba(124, 58, 237, 0.35), inset 0 2px 4px rgba(255,255,255,0.2)" }}><IconBrain /></div>
                                    <h3 style={{ fontSize: "clamp(24px, 5.5vw, 40px)", fontWeight: 700, color: palette.textMain, margin: "0 0 14px 0", letterSpacing: "-0.04em" }}>AI Models, Unified</h3>
                                    <p style={{ color: palette.textMuted, fontSize: "clamp(15px, 3.8vw, 18px)", lineHeight: 1.6, fontWeight: 400 }}>Voxa acts as an orchestration layer. It seamlessly connects to Gemini, Claude, and GPT models, dynamically routing your query to the engine best suited to answer it.</p>
                                </div>
                                <UnifiedModelsVisualizer palette={palette} isDark={isDark} />
                            </div>
                        </SpotlightCard>
                    </motion.div>
                    <motion.div initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.12 }} transition={{ duration: 0.65, delay: 0.08, ease: customEase }}>
                        <SpotlightCard palette={palette} style={{ minHeight: "auto" }}>
                            <div style={{ color: palette.primary, marginBottom: 24, background: palette.iconBoxBg, border: `1px solid ${palette.iconBoxBorder}`, width: "clamp(48px, 10vw, 56px)", height: "clamp(48px, 10vw, 56px)", display: "flex", alignItems: "center", justifyContent: "center", borderRadius: "16px" }}><IconMic /></div>
                            <h3 style={{ fontSize: "clamp(22px, 5vw, 26px)", fontWeight: 700, color: palette.textMain, margin: "0 0 12px 0", letterSpacing: "-0.03em" }}>Never Miss a Word</h3>
                            <p style={{ color: palette.textMuted, fontSize: "clamp(16px, 3.5vw, 17px)", lineHeight: 1.6, fontWeight: 400 }}>Voxa captures every word as you speak—instantly transcribing notes and conversations with near-perfect accuracy.</p>
                        </SpotlightCard>
                    </motion.div>
                    <motion.div initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.12 }} transition={{ duration: 0.65, delay: 0.14, ease: customEase }}>
                        <SpotlightCard palette={palette} style={{ minHeight: "auto" }}>
                            <div style={{ color: palette.primary, marginBottom: 24, background: palette.iconBoxBg, border: `1px solid ${palette.iconBoxBorder}`, width: "clamp(48px, 10vw, 56px)", height: "clamp(48px, 10vw, 56px)", display: "flex", alignItems: "center", justifyContent: "center", borderRadius: "16px" }}><IconHistory /></div>
                            <h3 style={{ fontSize: "clamp(22px, 5vw, 26px)", fontWeight: 700, color: palette.textMain, margin: "0 0 12px 0", letterSpacing: "-0.03em" }}>Context Stays With You</h3>
                            <p style={{ color: palette.textMuted, fontSize: "clamp(16px, 3.5vw, 17px)", lineHeight: 1.6, fontWeight: 400 }}>Conversations are memory-aware. Pick up exactly where you left off without having to repeat past instructions.</p>
                        </SpotlightCard>
                    </motion.div>
                </div>
            </div>
        </section>
    );
});

const faqs = [
    { q: "What is Voxa AI?", a: "Voxa AI is your voice-first productivity partner. It allows you to have natural, spoken conversations to get answers, plan, delegate, and gain insights—hands-free, in real time." },
    { q: "How do I start using Voxa AI?", a: "Create an account, securely log in, and grant microphone access. There is no typing required—just speak naturally, and Voxa will listen and respond." },
    { q: "Do I need to install anything?", a: "No installation is required. Voxa AI runs beautifully in any modern web browser across your desktop, tablet, or mobile devices." },
];

const SplitPaneFAQ = memo(function SplitPaneFAQ({ palette, isDark }) {
    const [activeIndex, setActiveIndex] = useState(0);
    const activeFaq = faqs[activeIndex] || faqs[0];

    const handleKeyDown = (e, idx) => {
        if (e.key === "ArrowDown" || e.key === "ArrowRight") {
            e.preventDefault();
            setActiveIndex((idx + 1) % faqs.length);
        } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
            e.preventDefault();
            setActiveIndex((idx - 1 + faqs.length) % faqs.length);
        }
    };

    return (
        <section id="faqs" style={{ padding: "clamp(64px, 9vh, 148px) clamp(16px, 5vw, 24px)", background: palette.faqSectionBg, position: "relative", zIndex: 10, overflowX: "clip", borderTop: `1px solid ${palette.border}` }}>
            <div style={{ position: "absolute", top: "10%", left: "-15%", width: "60vw", height: "60vw", background: "radial-gradient(circle, rgba(124, 58, 237, 0.06) 0%, rgba(124, 58, 237, 0.015) 40%, transparent 70%)", pointerEvents: "none" }} />
            <div style={{ maxWidth: 1200, margin: "0 auto", position: "relative", zIndex: 10 }}>
                <div style={{ marginBottom: "clamp(32px, 6vw, 80px)" }}>
                    <h2 style={{ fontSize: "clamp(32px, 8vw, 56px)", fontWeight: 700, color: palette.textMain, letterSpacing: "-0.04em", margin: "0 0 12px 0" }}>Frequently Asked.</h2>
                    <p style={{ fontSize: "clamp(16px, 4vw, 22px)", color: palette.textMuted, lineHeight: 1.5, letterSpacing: "-0.01em", fontWeight: 400 }}>Explore common questions about how Voxa AI works.</p>
                </div>
                <div className="faq-grid">
                    <LayoutGroup id="landing-faq">
                        <div
                            role="tablist"
                            aria-label="Frequently Asked Questions"
                            style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 10, position: "relative", isolation: "isolate" }}
                        >
                            {faqs.map((faq, idx) => {
                                const isActive = activeIndex === idx;
                                return (
                                    <button
                                        key={faq.q}
                                        type="button"
                                        role="tab"
                                        id={`faq-tab-${idx}`}
                                        aria-selected={isActive}
                                        aria-controls="faq-answer-panel"
                                        onClick={() => setActiveIndex(idx)}
                                        onKeyDown={(e) => handleKeyDown(e, idx)}
                                        className={`faq-tab-btn ${isActive ? "is-active" : ""}`}
                                        style={{
                                            width: "100%",
                                            textAlign: "left",
                                            padding: "clamp(16px, 2.8vw, 24px)",
                                            borderRadius: 20,
                                            border: "none",
                                            background: "transparent",
                                            fontFamily: "inherit",
                                            color: isActive ? palette.textMain : palette.textFaint,
                                            fontSize: "clamp(15px, 2.2vw, 18px)",
                                            fontWeight: isActive ? 600 : 500,
                                            lineHeight: 1.4,
                                            cursor: "pointer",
                                            transition: "color 0.22s ease, background-color 0.22s ease",
                                            position: "relative",
                                            outline: "none",
                                            WebkitTapHighlightColor: "transparent",
                                        }}
                                    >
                                        {isActive && (
                                            <motion.span
                                                layoutId="faq-bg"
                                                aria-hidden="true"
                                                style={{
                                                    position: "absolute",
                                                    inset: 0,
                                                    background: palette.faqActiveBg,
                                                    backdropFilter: "blur(26px) saturate(185%)",
                                                    WebkitBackdropFilter: "blur(26px) saturate(185%)",
                                                    borderRadius: 20,
                                                    zIndex: 0,
                                                    border: `1px solid ${palette.border}`,
                                                    boxShadow: palette.cardShadow,
                                                    pointerEvents: "none",
                                                }}
                                                transition={springConfig}
                                            />
                                        )}
                                        <span style={{ position: "relative", zIndex: 2, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 14 }}>
                                            <span>{faq.q}</span>
                                            {isActive && (
                                                <motion.span
                                                    layoutId="faq-dot"
                                                    aria-hidden="true"
                                                    style={{
                                                        width: 8,
                                                        height: 8,
                                                        minWidth: 8,
                                                        minHeight: 8,
                                                        flexShrink: 0,
                                                        display: "inline-block",
                                                        borderRadius: "50%",
                                                        background: palette.primary,
                                                        boxShadow: isDark
                                                            ? "0 0 12px rgba(139, 92, 246, 0.7)"
                                                            : "0 0 10px rgba(124, 58, 237, 0.45)",
                                                    }}
                                                    transition={springConfig}
                                                />
                                            )}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </LayoutGroup>
                    <div
                        id="faq-answer-panel"
                        role="tabpanel"
                        aria-labelledby={`faq-tab-${activeIndex}`}
                        style={{
                            minWidth: 0,
                            position: "relative",
                            minHeight: "clamp(240px, 26vw, 310px)",
                            display: "flex",
                            flexDirection: "column",
                            justifyContent: "center",
                            overflow: "hidden",
                            background: palette.faqCardBg,
                            backdropFilter: "blur(26px) saturate(185%)",
                            WebkitBackdropFilter: "blur(26px) saturate(185%)",
                            borderRadius: "clamp(24px, 4vw, 36px)",
                            padding: "clamp(24px, 5vw, 52px)",
                            border: `1px solid ${palette.border}`,
                            boxShadow: palette.cardShadow,
                        }}
                    >
                        <AnimatePresence mode="wait" initial={false}>
                            <motion.div
                                key={activeIndex}
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: -10 }}
                                transition={{ duration: 0.2, ease: customEase }}
                            >
                                <div style={{ color: palette.primary, marginBottom: "clamp(18px, 4vw, 26px)", background: palette.iconBoxBg, border: `1px solid ${palette.iconBoxBorder}`, width: "clamp(44px, 10vw, 56px)", height: "clamp(44px, 10vw, 56px)", borderRadius: 16, display: "flex", alignItems: "center", justifyContent: "center" }}><IconBrain /></div>
                                <h3 style={{ fontSize: "clamp(20px, 3.2vw, 32px)", fontWeight: 700, color: palette.textMain, margin: "0 0 16px 0", letterSpacing: "-0.03em" }}>{activeFaq.q}</h3>
                                <p style={{ fontSize: "clamp(15px, 2vw, 18px)", color: palette.textMuted, lineHeight: 1.65, fontWeight: 400, margin: 0 }}>{activeFaq.a}</p>
                            </motion.div>
                        </AnimatePresence>
                    </div>
                </div>
            </div>
        </section>
    );
});

const FinalCTA = memo(function FinalCTA({ onLaunch, palette, isDark }) {
    const primaryGlass = isDark ? "voxa-liquid-glass-primary-dark" : "voxa-liquid-glass-primary-light";
    return (
        <section style={{ padding: "clamp(64px, 9vh, 148px) clamp(16px, 5vw, 24px)", textAlign: "center", background: palette.ctaSectionBg, position: "relative", zIndex: 10, overflowX: "clip" }}>
            <div style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -50%)", width: "85vw", height: "45vw", background: "radial-gradient(ellipse, rgba(219, 39, 119, 0.06) 0%, rgba(219, 39, 119, 0.015) 40%, transparent 70%)", pointerEvents: "none", zIndex: 0 }} />
            <div style={{ position: "relative", zIndex: 2 }}>
                <p style={{ color: palette.primary, fontWeight: 700, fontSize: "clamp(12px, 3vw, 14px)", marginBottom: 16, textTransform: "uppercase", letterSpacing: "0.15em" }}>Ready to get started?</p>
                <h2 style={{ fontSize: "clamp(32px, 8.5vw, 80px)", fontWeight: 800, color: palette.textMain, letterSpacing: "-0.05em", margin: "0 0 clamp(28px, 5vw, 40px) 0" }}>Start for free today.</h2>
                <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 16, flexWrap: "wrap", flexDirection: "row" }}>
                    <motion.button onClick={() => onLaunch("signup")} whileTap={{ scale: 0.98 }} className={`voxa-liquid-btn ${primaryGlass}`} style={{ padding: "0 clamp(24px, 6vw, 40px)", height: "clamp(52px, 12vw, 60px)", borderRadius: 999, fontSize: "clamp(16px, 4vw, 17px)", fontWeight: 600, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 12 }}>
                        Get started now <IconArrowRight />
                    </motion.button>
                </div>
            </div>
        </section>
    );
});

export default function LandingPage({ onLaunch }) {
    const [isDark, setIsDark] = useState(isNightTime);

    useEffect(() => {
        const timer = setInterval(() => {
            const next = isNightTime();
            setIsDark((prev) => (prev !== next ? next : prev));
        }, 60000);
        return () => clearInterval(timer);
    }, []);

    const palette = isDark ? DARK_PALETTE : LIGHT_PALETTE;
    const primaryGlass = isDark ? "voxa-liquid-glass-primary-dark" : "voxa-liquid-glass-primary-light";

    const heroRef = useRef(null);
    const { scrollYProgress: heroScroll } = useScroll({ target: heroRef, offset: ["start start", "end start"] });
    const smoothHeroScroll = useSpring(heroScroll, { stiffness: 120, damping: 28, mass: 0.45 });
    const heroTextY = useTransform(smoothHeroScroll, [0, 0.14], ["0dvh", "-14dvh"]);
    const heroTextScale = useTransform(smoothHeroScroll, [0, 0.14], [1, 0.94]);
    const heroTextOpacity = useTransform(smoothHeroScroll, [0, 0.12], [1, 0]);
    const heroTextPointerEvents = useTransform(smoothHeroScroll, v => v > 0.04 ? "none" : "auto");
    const videoContainerY = useTransform(smoothHeroScroll, [0, 0.34], ["95dvh", "0dvh"]);
    const videoContainerScale = useTransform(smoothHeroScroll, [0, 0.34], [0.88, 1]);

    return (
        <MotionConfig reducedMotion="user">
            <div style={{ minHeight: "100dvh", backgroundColor: palette.pageBg, color: palette.textMain, fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'SF Pro Text', 'Inter', 'Segoe UI', Roboto, sans-serif", WebkitFontSmoothing: "antialiased", transition: "background-color 0.6s ease, color 0.4s ease" }}>
                <AmbientMeshBackground palette={palette} />
                <style>{`
                    html { scroll-behavior: smooth; }
                    html, body { margin: 0; padding: 0; overflow-x: clip; overscroll-behavior: none; }
                    #how-it-works, #features, #faqs { scroll-margin-top: 72px; }
                    .bento-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: clamp(20px, 4vw, 32px); }
                    @media (min-width: 768px) { .bento-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
                    .col-span-2 { grid-column: span 1; }
                    @media (min-width: 768px) { .col-span-2 { grid-column: span 2; } }
                    .unified-feature-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: clamp(24px, 4vw, 48px); align-items: center; }
                    @media (min-width: 820px) { .unified-feature-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
                    .faq-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: clamp(24px, 4vw, 56px); align-items: start; }
                    @media (min-width: 860px) { .faq-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 1.35fr); align-items: stretch; } }
                    .faq-tab-btn:not(.is-active):hover { color: ${palette.textMain} !important; background-color: ${isDark ? "rgba(255, 255, 255, 0.04)" : "rgba(15, 23, 42, 0.035)"} !important; }
                    .faq-tab-btn:focus-visible { box-shadow: 0 0 0 2px ${palette.primary}; }
                    .nav-links { display: none; gap: 36px; font-size: 15px; color: ${palette.textMuted}; font-weight: 500; }
                    @media (min-width: 768px) { .nav-links { display: flex; } }
                    .timeline-desktop-grid { display: grid; width: 100%; max-width: 1200px; margin: 0 auto; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: center; gap: clamp(28px, 4.5vw, 72px); }
                    .timeline-text { width: 100%; min-height: min(440px, 62dvh); display: flex; flex-direction: column; justify-content: center; }
                    .timeline-header { text-align: left; margin-bottom: clamp(18px, 3dvh, 40px); }
                    .timeline-visual { width: 100%; max-width: 480px; justify-self: center; display: flex; }
                    .timeline-nonsticky-shell { width: 100%; max-width: 1040px; margin: 0 auto; }
                    .timeline-nonsticky-header { text-align: center; margin-bottom: clamp(24px, 4vw, 36px); }
                    .timeline-nonsticky-body { display: flex; flex-direction: column; align-items: center; gap: 28px; }
                    .timeline-mobile-preview { display: none; width: 100%; flex-direction: column; align-items: center; order: 1; }
                    .timeline-steps-list { width: 100%; order: 2; }
                    @media (min-width: 768px) {
                        .timeline-nonsticky-header { text-align: left; }
                        .timeline-nonsticky-body { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr); align-items: center; gap: clamp(24px, 4vw, 48px); }
                        .timeline-steps-list { order: 1; }
                        .timeline-mobile-preview { display: flex; order: 2; }
                    }
                    @keyframes voxaFloatA { 0%, 100% { transform: translate3d(0, -10px, 0) rotate(-4deg); } 50% { transform: translate3d(0, 10px, 0) rotate(4deg); } }
                    @keyframes voxaFloatB { 0%, 100% { transform: translate3d(0, 10px, 0) rotate(4deg); } 50% { transform: translate3d(0, -10px, 0) rotate(-4deg); } }
                    @keyframes voxaFloatC { 0%, 100% { transform: translate3d(-10px, -5px, 0); } 50% { transform: translate3d(10px, 5px, 0); } }
                    @keyframes voxaPulseRing { 0%, 100% { transform: scale(1); opacity: 0.14; } 50% { transform: scale(1.65); opacity: 0; } }
                    @keyframes voxaPulseRingSlow { 0%, 100% { transform: scale(1); opacity: 0.10; } 50% { transform: scale(2.15); opacity: 0; } }
                    @keyframes voxaStepHalo { 0%, 100% { transform: scale(1); opacity: 0.42; } 50% { transform: scale(1.24); opacity: 0; } }
                    .voxa-float-a { animation: voxaFloatA 5s ease-in-out infinite; }
                    .voxa-float-b { animation: voxaFloatB 6s ease-in-out infinite; }
                    .voxa-float-c { animation: voxaFloatC 5.5s ease-in-out infinite; }
                    .voxa-pulse-ring { animation: voxaPulseRing 4s ease-in-out infinite; }
                    .voxa-pulse-ring-slow { animation: voxaPulseRingSlow 4s ease-in-out 0.5s infinite; }
                    .voxa-step-halo { animation: voxaStepHalo 2.4s cubic-bezier(0.16, 1, 0.3, 1) infinite; will-change: transform, opacity; }
                    @media (prefers-reduced-motion: reduce) {
                        html { scroll-behavior: auto; }
                        .voxa-float-a, .voxa-float-b, .voxa-float-c, .voxa-pulse-ring, .voxa-pulse-ring-slow, .voxa-step-halo { animation: none !important; }
                    }
                `}</style>
                <div style={{ position: "fixed", top: "calc(env(safe-area-inset-top, 0px) + clamp(10px, 1.8vh, 16px))", left: 0, right: 0, zIndex: 100, padding: "0 clamp(12px, 3vw, 24px)", pointerEvents: "none" }}>
                    <motion.nav initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: customEase }} className={isDark ? "voxa-glass-nav-dark" : "voxa-glass-nav-light"} style={{ pointerEvents: "auto", width: "100%", maxWidth: 1120, margin: "0 auto", borderRadius: 999, padding: "clamp(8px, 1.2vh, 11px) clamp(12px, 2.5vw, 20px)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0, paddingLeft: 4 }}>
                            <VoxaLogo size={28} isDark={isDark} /> <span style={{ fontSize: "clamp(16px, 4vw, 18px)", fontWeight: 700, letterSpacing: "-0.03em", color: palette.textMain, whiteSpace: "nowrap" }}>Voxa AI</span>
                        </div>
                        <div className="nav-links">
                            <a href="#how-it-works" style={{ color: "inherit", textDecoration: "none", transition: "color 0.2s" }} onMouseEnter={e => e.currentTarget.style.color = palette.textMain} onMouseLeave={e => e.currentTarget.style.color = palette.textMuted}>How it Works</a>
                            <a href="#features" style={{ color: "inherit", textDecoration: "none", transition: "color 0.2s" }} onMouseEnter={e => e.currentTarget.style.color = palette.textMain} onMouseLeave={e => e.currentTarget.style.color = palette.textMuted}>Features</a>
                            <a href="#faqs" style={{ color: "inherit", textDecoration: "none", transition: "color 0.2s" }} onMouseEnter={e => e.currentTarget.style.color = palette.textMain} onMouseLeave={e => e.currentTarget.style.color = palette.textMuted}>FAQs</a>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: "clamp(6px, 1.5vw, 10px)", flexShrink: 0 }}>
                            <motion.button
                                onClick={() => onLaunch("login")}
                                whileTap={{ scale: 0.98 }}
                                className={`voxa-liquid-btn ${isDark ? "voxa-liquid-glass-dark" : "voxa-liquid-glass-light"}`}
                                style={{ padding: "0 clamp(12px, 2.8vw, 18px)", minHeight: "clamp(36px, 8.5vw, 38px)", borderRadius: 999, fontSize: "clamp(12.5px, 3vw, 13.5px)", fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap" }}
                            >
                                Log in
                            </motion.button>
                            <motion.button
                                onClick={() => onLaunch("signup")}
                                whileTap={{ scale: 0.98 }}
                                className={`voxa-liquid-btn ${primaryGlass}`}
                                style={{ padding: "0 clamp(12px, 2.8vw, 20px)", minHeight: "clamp(36px, 8.5vw, 38px)", borderRadius: 999, fontSize: "clamp(12.5px, 3vw, 13.5px)", fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap" }}
                            >
                                Sign up
                            </motion.button>
                        </div>
                    </motion.nav>
                </div>
                <section ref={heroRef} style={{ position: "relative", height: "250dvh", zIndex: 10 }}>
                    <div style={{ position: "sticky", top: 0, height: "100dvh", width: "100%", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", paddingTop: "env(safe-area-inset-top, 0px)" }}>
                        <motion.div style={{ position: "absolute", inset: 0, margin: "0 auto", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", y: heroTextY, scale: heroTextScale, opacity: heroTextOpacity, pointerEvents: heroTextPointerEvents, textAlign: "center", width: "100%", maxWidth: 1000, zIndex: 20, padding: "clamp(64px, 9dvh, 96px) clamp(16px, 5vw, 24px) clamp(24px, 4dvh, 44px)", willChange: "transform, opacity" }}>
                            <div
                                style={{
                                    position: "absolute",
                                    width: "min(760px, 92vw)",
                                    height: "min(420px, 52dvh)",
                                    borderRadius: "50%",
                                    background: isDark
                                        ? "radial-gradient(ellipse at center, rgba(139, 92, 246, 0.14) 0%, rgba(219, 39, 119, 0.06) 45%, transparent 72%)"
                                        : "radial-gradient(ellipse at center, rgba(124, 58, 237, 0.08) 0%, rgba(219, 39, 119, 0.035) 45%, transparent 72%)",
                                    pointerEvents: "none",
                                    zIndex: -1,
                                }}
                            />
                            <motion.div initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.7, ease: customEase }} style={{ display: "inline-flex", alignItems: "center", gap: 9, marginBottom: "clamp(12px, 2.4dvh, 26px)", padding: "6px 15px", borderRadius: 999, background: palette.badgeBg, border: `1px solid ${palette.badgeBorder}`, backdropFilter: "blur(22px) saturate(190%)", WebkitBackdropFilter: "blur(22px) saturate(190%)", boxShadow: palette.badgeShadow }}>
                                <VoxaLogo size={18} isDark={isDark} />
                                <span style={{ width: 1, height: 12, background: isDark ? "rgba(255, 255, 255, 0.18)" : "rgba(15, 23, 42, 0.14)" }} />
                                <span style={{ color: palette.textMuted, fontSize: "clamp(11.5px, 3vw, 13px)", fontWeight: 600, letterSpacing: "0.02em" }}>Your Voice-Enabled Web Assistant</span>
                            </motion.div>
                            <h1 style={{ fontSize: "clamp(30px, min(9vw, 9.2dvh), 92px)", fontWeight: 800, letterSpacing: "-0.045em", lineHeight: 1.06, margin: "0 auto clamp(12px, 2dvh, 22px) auto", color: palette.textMain, maxWidth: 900 }}>
                                <RevealText text="Speak. Assist. Engage." />
                                <span style={{ display: "block" }}>
                                    <motion.span initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.75, delay: 0.7, ease: customEase }} style={{ background: palette.gradient, WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", display: "inline-block" }}>
                                        Powered by Voxa AI.
                                    </motion.span>
                                </span>
                            </h1>
                            <motion.p initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.75, delay: 0.88, ease: customEase }} style={{ fontSize: "clamp(14.5px, min(3.8vw, 2.5dvh), 20px)", color: palette.textMuted, fontWeight: 400, maxWidth: 600, margin: "0 auto clamp(20px, 3.2dvh, 34px) auto", lineHeight: 1.55, letterSpacing: "-0.01em" }}>
                                Your voice-first experience for smarter, humanlike web interactions. Stop typing and start achieving.
                            </motion.p>
                            <motion.div initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.75, delay: 1.04, ease: customEase }} style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: "clamp(10px, 2.5vw, 14px)", flexWrap: "wrap", flexDirection: "row" }}>
                                <motion.button onClick={() => onLaunch("login")} whileTap={{ scale: 0.98 }} className={`voxa-liquid-btn ${primaryGlass}`} style={{ padding: "0 clamp(22px, 5vw, 34px)", minHeight: "clamp(46px, 9.5vw, 54px)", borderRadius: 999, fontSize: "clamp(14.5px, 3.6vw, 16px)", fontWeight: 600, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 10 }}>
                                    Start Talking <IconArrowRight />
                                </motion.button>
                                <motion.button onClick={() => onLaunch("signup")} whileTap={{ scale: 0.98 }} className={`voxa-liquid-btn ${isDark ? "voxa-liquid-glass-dark" : "voxa-liquid-glass-light"}`} style={{ padding: "0 clamp(22px, 5vw, 32px)", minHeight: "clamp(46px, 9.5vw, 54px)", borderRadius: 999, fontSize: "clamp(14.5px, 3.6vw, 16px)", fontWeight: 600, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                                    Sign up
                                </motion.button>
                            </motion.div>
                        </motion.div>
                        <motion.div style={{ position: "relative", y: videoContainerY, scale: videoContainerScale, width: "100%", maxWidth: 1120, padding: "clamp(56px, 7.5dvh, 76px) clamp(10px, 3.5vw, 20px) 0", zIndex: 10, willChange: "transform", display: "flex", flexDirection: "column", alignItems: "center" }}>
                            <div style={{ width: "100%", height: "clamp(260px, min(72vw, 66dvh), 620px)", position: "relative" }}>
                                <Suspense fallback={
                                    <div style={{ width: "100%", height: "100%", borderRadius: 36, background: palette.skeletonBg }} />
                                }>
                                    <TabletMockup3D
                                        orientation="landscape"
                                        videos={HERO_VIDEOS}
                                        activeIndex={isDark ? 1 : 0}
                                        scrollProgress={smoothHeroScroll}
                                        showShadow={false}
                                        isDark={isDark}
                                    />
                                </Suspense>
                            </div>
                        </motion.div>
                    </div>
                </section>
                <StickyTimeline palette={palette} isDark={isDark} />
                <FeaturesSection palette={palette} isDark={isDark} />
                <SplitPaneFAQ palette={palette} isDark={isDark} />
                <FinalCTA onLaunch={onLaunch} palette={palette} isDark={isDark} />
                <footer style={{ padding: "clamp(48px, 7vw, 80px) clamp(16px, 5vw, 24px) calc(env(safe-area-inset-bottom, 0px) + clamp(36px, 5vw, 60px)) clamp(16px, 5vw, 24px)", background: palette.footerBg, backdropFilter: "blur(24px) saturate(170%)", WebkitBackdropFilter: "blur(24px) saturate(170%)", borderTop: `1px solid ${palette.border}`, position: "relative", zIndex: 10 }}>
                    <div style={{ maxWidth: 1400, margin: "0 auto", display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "clamp(28px, 5vw, 40px)" }}>
                        <div style={{ flex: "1 1 240px", minWidth: 0, maxWidth: 350 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20 }}>
                                <VoxaLogo size={28} isDark={isDark} /> <span style={{ color: palette.textMain, fontSize: 20, fontWeight: 700, letterSpacing: "-0.03em" }}>Voxa AI</span>
                            </div>
                            <p style={{ color: palette.textMuted, fontSize: 15, lineHeight: 1.6, letterSpacing: "-0.01em", fontWeight: 400 }}>Voxa AI is a voice-first AI assistant that allows you to have natural, spoken conversations to get answers, insights, or support—hands-free and in real time.</p>
                        </div>
                        <div style={{ display: "flex", gap: "clamp(28px, 7vw, 80px)", flexWrap: "wrap" }}>
                            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                                <h4 style={{ color: palette.textMain, fontWeight: 700, marginBottom: 6, fontSize: 15, letterSpacing: "-0.01em" }}>Product</h4>
                                <a href="#" style={{ color: palette.textMuted, textDecoration: "none", fontSize: 15, transition: "color 0.2s", fontWeight: 500 }}>Home</a>
                                <a href="#features" style={{ color: palette.textMuted, textDecoration: "none", fontSize: 15, transition: "color 0.2s", fontWeight: 500 }}>Features</a>
                                <a href="#how-it-works" style={{ color: palette.textMuted, textDecoration: "none", fontSize: 15, transition: "color 0.2s", fontWeight: 500 }}>How it works</a>
                                <a href="#faqs" style={{ color: palette.textMuted, textDecoration: "none", fontSize: 15, transition: "color 0.2s", fontWeight: 500 }}>FAQs</a>
                            </div>
                            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                                <h4 style={{ color: palette.textMain, fontWeight: 700, marginBottom: 6, fontSize: 15, letterSpacing: "-0.01em" }}>Legal</h4>
                                <a href="#" style={{ color: palette.textMuted, textDecoration: "none", fontSize: 15, transition: "color 0.2s", fontWeight: 500 }}>Privacy Policy</a>
                                <a href="#" style={{ color: palette.textMuted, textDecoration: "none", fontSize: 15, transition: "color 0.2s", fontWeight: 500 }}>Terms of Service</a>
                            </div>
                        </div>
                    </div>
                    <div style={{ maxWidth: 1400, margin: "clamp(44px, 7vw, 80px) auto 0 auto", paddingTop: 28, borderTop: `1px solid ${palette.border}`, textAlign: "center", color: palette.textFaint, fontSize: 14, fontWeight: 500 }}>
                        Copyright © 2026 Voxa AI
                    </div>
                </footer>
            </div>
        </MotionConfig>
    );
}
