import React, { useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
    ProfileScreen, HistoryScreen, MemoryScreen,
    PersonalizationScreen, FeedbackScreen, SupportScreen
} from "./ModalScreens";

export default function ModalManager({
    activeModal, setActiveModal, isDark, theme,
    user, userName, setUserName, selectedVoice, setSelectedVoice,
    voiceSpeed, setVoiceSpeed, assistantMode, setAssistantMode,
    sttMode, setSttMode, bargeInEnabled, setBargeInEnabled,
    wakeWordEnabled, setWakeWordEnabled,
    threads, activeThreadId, onSelectThread, onNewThread, onDeleteThread
}) {
    useEffect(() => {
        if (!activeModal) return;
        const onKeyDown = (e) => {
            if (e.key === "Escape") setActiveModal(null);
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [activeModal, setActiveModal]);

    const renderGeneralContent = () => {
        switch (activeModal) {
            case 'profile': return { title: "Profile Setup", component: <ProfileScreen theme={theme} user={user} userName={userName} setUserName={setUserName} /> };
            case 'brain': return { title: "Voxa's Brain", component: <MemoryScreen theme={theme} user={user} /> };
            case 'personalization': return {
                title: "Personalization",
                component: (
                    <PersonalizationScreen
                        theme={theme}
                        user={user}
                        selectedVoice={selectedVoice}
                        setSelectedVoice={setSelectedVoice}
                        voiceSpeed={voiceSpeed}
                        setVoiceSpeed={setVoiceSpeed}
                        assistantMode={assistantMode}
                        setAssistantMode={setAssistantMode}
                        sttMode={sttMode}
                        setSttMode={setSttMode}
                        bargeInEnabled={bargeInEnabled}
                        setBargeInEnabled={setBargeInEnabled}
                        wakeWordEnabled={wakeWordEnabled}
                        setWakeWordEnabled={setWakeWordEnabled}
                    />
                )
            };
            case 'feedback': return { title: "Submit Feedback", component: <FeedbackScreen theme={theme} /> };
            case 'support': return { title: "Contact Support", component: <SupportScreen theme={theme} /> };
            default: return null;
        }
    };

    const modalData = renderGeneralContent();

    const closeBtn = (
        <button
            onClick={() => setActiveModal(null)}
            aria-label="Close modal"
            className={`voxa-liquid-btn ${isDark ? "voxa-liquid-glass-dark" : "voxa-liquid-glass-light"}`}
            style={{
                width: 32, height: 32, borderRadius: "50%", cursor: "pointer",
                display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, flexShrink: 0,
            }}
        >
            ✕
        </button>
    );

    return (
        <>
            <AnimatePresence>
                {activeModal === 'history' && (
                    <motion.div key="history-modal" initial={{ opacity: 0, x: -40, scale: 0.95 }} animate={{ opacity: 1, x: 0, scale: 1 }} exit={{ opacity: 0, x: -30, scale: 0.95, transition: { duration: 0.2 } }} transition={{ type: "spring", stiffness: 250, damping: 28 }} style={{ position: "absolute", top: 16, bottom: 16, left: 16, width: "clamp(280px, 80vw, 420px)", zIndex: 100, background: isDark ? "linear-gradient(155deg, rgba(24, 24, 34, 0.54) 0%, rgba(14, 14, 22, 0.44) 100%)" : "linear-gradient(155deg, rgba(255, 255, 255, 0.66) 0%, rgba(248, 250, 252, 0.48) 100%)", backdropFilter: "blur(36px) saturate(190%)", WebkitBackdropFilter: "blur(36px) saturate(190%)", border: isDark ? "1px solid rgba(255,255,255,0.18)" : "1px solid rgba(255,255,255,0.78)", borderRadius: 36, padding: 28, display: "flex", flexDirection: "column", color: theme.text, overflowY: "auto", WebkitOverflowScrolling: "touch", boxShadow: isDark ? "inset 0 1px 0.5px rgba(255,255,255,0.24), 0 40px 90px rgba(0,0,0,0.62)" : "inset 0 1px 0.5px rgba(255,255,255,0.95), 0 36px 80px -16px rgba(15,23,42,0.18), 0 0 0 0.5px rgba(15,23,42,0.06)" }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24, gap: 12 }}>
                            <h2 style={{ margin: 0, fontSize: 22, fontWeight: 600, letterSpacing: "-0.02em", color: theme.text }}>Threads & Activity</h2>
                            {closeBtn}
                        </div>
                        <HistoryScreen
                            theme={theme}
                            user={user}
                            threads={threads}
                            activeThreadId={activeThreadId}
                            onSelectThread={(thread) => { onSelectThread?.(thread); setActiveModal(null); }}
                            onNewThread={() => { onNewThread?.(); setActiveModal(null); }}
                            onDeleteThread={onDeleteThread}
                        />
                    </motion.div>
                )}
            </AnimatePresence>

            <AnimatePresence>
                {modalData && (
                    <motion.div key={`general-modal-${activeModal}`} initial={{ opacity: 0, y: 60, scale: 0.9, filter: "blur(12px)" }} animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }} exit={{ opacity: 0, y: 40, scale: 0.95, filter: "blur(8px)", transition: { duration: 0.25 } }} transition={{ type: "spring", stiffness: 250, damping: 28 }} style={{ position: "absolute", zIndex: 100, width: "min(90vw, 540px)", maxHeight: "85dvh", background: isDark ? "linear-gradient(155deg, rgba(24, 24, 34, 0.54) 0%, rgba(14, 14, 22, 0.44) 100%)" : "linear-gradient(155deg, rgba(255, 255, 255, 0.66) 0%, rgba(248, 250, 252, 0.48) 100%)", backdropFilter: "blur(36px) saturate(190%)", WebkitBackdropFilter: "blur(36px) saturate(190%)", border: isDark ? "1px solid rgba(255,255,255,0.18)" : "1px solid rgba(255,255,255,0.78)", borderRadius: 36, padding: "clamp(24px, 4vw, 40px)", display: "flex", flexDirection: "column", color: theme.text, overflowY: "auto", WebkitOverflowScrolling: "touch", boxShadow: isDark ? "inset 0 1px 0.5px rgba(255,255,255,0.24), 0 40px 90px rgba(0,0,0,0.62)" : "inset 0 1px 0.5px rgba(255,255,255,0.95), 0 36px 80px -16px rgba(15,23,42,0.18), 0 0 0 0.5px rgba(15,23,42,0.06)" }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 28, gap: 12 }}>
                            <h2 style={{ margin: 0, fontSize: 26, fontWeight: 600, letterSpacing: "-0.02em", color: theme.text }}>{modalData.title}</h2>
                            {closeBtn}
                        </div>
                        {modalData.component}
                    </motion.div>
                )}
            </AnimatePresence>
        </>
    );
}