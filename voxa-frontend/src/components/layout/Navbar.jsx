import React, { memo, useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { VoxaLogo } from "../icons/Icons";

function NavPill({ theme }) {
    return (
        <motion.div
            layoutId="nav-pill"
            style={{
                position: "absolute",
                inset: 0,
                borderRadius: 999,
                background: theme.bgSecondary,
                border: `1px solid ${theme.navBorder}`,
                boxShadow: "inset 0 1px 1px rgba(255,255,255,0.28)",
                backdropFilter: "blur(16px) saturate(180%)",
                WebkitBackdropFilter: "blur(16px) saturate(180%)",
                zIndex: 1,
                pointerEvents: "none",
            }}
            transition={{ type: "spring", stiffness: 400, damping: 30 }}
        />
    );
}

function SettingsDropdown({ theme, isDark, onToggleTheme, onClose, onOpenModal, onOpenGuide, canInstallPwa, onInstallPwa, onLogout }) {
    const items = [
        { label: isDark ? "Light Mode" : "Dark Mode", action: onToggleTheme },
        { label: "Profile Setup", action: () => onOpenModal("profile") },
        { label: "Threads & History", action: () => onOpenModal("history") },
        { label: "Core Memories (Brain)", action: () => onOpenModal("brain") },
        { label: "Voice & AI Modes", action: () => onOpenModal("personalization") },
        { label: "Quick Guide", action: () => onOpenGuide?.() },
        ...(canInstallPwa ? [{ label: "Install Voxa App", action: () => onInstallPwa?.() }] : []),
        { label: "Submit Feedback", action: () => onOpenModal("feedback") },
        { label: "Contact Support", action: () => onOpenModal("support") },
        { label: "Logout", action: () => { onLogout(); onClose(); }, danger: true },
    ];

    return (
        <motion.div initial={{ opacity: 0, y: -8, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8, scale: 0.95 }} transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }} style={{ position: "absolute", top: "calc(100% + 14px)", right: 0, minWidth: 218, background: theme.dropdownBg, border: `1px solid ${theme.dropdownBorder}`, borderRadius: 20, backdropFilter: "blur(36px) saturate(195%)", WebkitBackdropFilter: "blur(36px) saturate(195%)", boxShadow: isDark ? "inset 0 1px 0.5px rgba(255,255,255,0.22), 0 24px 64px rgba(0,0,0,0.6)" : "inset 0 1px 0.5px rgba(255,255,255,0.92), 0 24px 64px rgba(15,23,42,0.16), 0 0 0 0.5px rgba(15,23,42,0.06)", zIndex: 2000, padding: 6 }}>
            {items.map((item, i) => (
                <div key={i}>
                    {i === items.length - 1 && <div style={{ height: 1, background: theme.dropdownBorder, margin: "6px 8px" }} />}
                    <button onClick={() => { item.action?.(); if (item.label !== "Light Mode" && item.label !== "Dark Mode" && item.label !== "Logout") onClose(); }} style={{ display: "flex", alignItems: "center", width: "100%", padding: "9px 14px", background: "transparent", border: "none", borderRadius: 12, color: item.danger ? theme.danger : theme.text, fontSize: 14, fontWeight: 500, letterSpacing: "-0.01em", cursor: "pointer", fontFamily: "inherit", textAlign: "left", transition: "background 0.15s ease", outline: "none" }} onMouseEnter={e => e.currentTarget.style.background = theme.dropdownHover} onMouseLeave={e => e.currentTarget.style.background = "transparent"}>{item.label}</button>
                </div>
            ))}
        </motion.div>
    );
}

const Navbar = memo(function Navbar({ theme, isDark, onToggleTheme, isAppMuted, onOpenModal, onOpenGuide, canInstallPwa, onInstallPwa, activeModal, onLogout }) {
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [hoveredTab, setHoveredTab] = useState(null);
    const settingsRef = useRef(null);
    const isExpanded = true;
    const isSettingsOpen = settingsOpen && !isAppMuted && isExpanded;

    useEffect(() => {
        const handler = (e) => { if (settingsRef.current && !settingsRef.current.contains(e.target)) setSettingsOpen(false); };
        document.addEventListener("mousedown", handler); return () => document.removeEventListener("mousedown", handler);
    }, []);

    const navBtnStyle = (isActive) => ({ position: "relative", background: "none", border: "none", cursor: "pointer", fontSize: "clamp(12px, 3vw, 14px)", fontWeight: 500, letterSpacing: "0.01em", color: isActive ? theme.text : theme.textMuted, fontFamily: "inherit", padding: "6px clamp(8px, 2.2vw, 14px)", borderRadius: 999, outline: "none", whiteSpace: "nowrap", zIndex: 10, transition: "color 0.2s" });

    return (
        <div style={{ position: "fixed", top: "calc(env(safe-area-inset-top, 0px) + clamp(12px, 2.5vh, 22px))", left: 0, right: 0, zIndex: 100, display: "flex", justifyContent: "center", padding: "0 12px", pointerEvents: "none" }}>
            <motion.nav initial={false} animate={{ width: isExpanded ? "auto" : 44, background: isAppMuted ? "rgba(0,0,0,0.6)" : theme.navBg, borderColor: isAppMuted ? "rgba(255,255,255,0.15)" : theme.navBorder }} transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }} style={{ height: 44, maxWidth: "100%", borderRadius: 22, display: "flex", alignItems: "center", pointerEvents: isAppMuted ? "none" : "auto", backdropFilter: "blur(28px) saturate(195%)", WebkitBackdropFilter: "blur(28px) saturate(195%)", boxShadow: isDark ? "inset 0 1px 0.5px rgba(255,255,255,0.26), 0 14px 36px rgba(0,0,0,0.45)" : "inset 0 1px 0.5px rgba(255,255,255,0.92), 0 14px 34px -10px rgba(15,23,42,0.14), 0 0 0 0.5px rgba(15,23,42,0.06)", borderStyle: "solid", borderWidth: 1, overflow: isSettingsOpen ? "visible" : "hidden" }}>
                <div style={{ display: "flex", alignItems: "center", width: "max-content", padding: "0 clamp(6px, 1.5vw, 9px)" }}>
                    <div style={{ width: 28, height: 28, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><VoxaLogo size={28} isDark={isDark} /></div>
                    <motion.div animate={{ opacity: isExpanded ? 1 : 0 }} transition={{ duration: 0.3 }} style={{ display: "flex", alignItems: "center", pointerEvents: isExpanded ? "auto" : "none" }}>
                        <span style={{ fontSize: "clamp(13.5px, 3.4vw, 15px)", fontWeight: 700, letterSpacing: "-0.01em", color: theme.text, whiteSpace: "nowrap", paddingLeft: "clamp(6px, 1.8vw, 10px)", paddingRight: "clamp(4px, 1.5vw, 10px)" }}>Voxa</span>
                        <div style={{ width: 1, height: 16, background: theme.navBorder, margin: "0 clamp(4px, 1.8vw, 12px)" }} />
                        <div style={{ display: "flex", gap: "2px", position: "relative" }} onMouseLeave={() => setHoveredTab(null)}>
                            <div style={{ position: "relative" }}>{hoveredTab === "history" && <NavPill theme={theme} />}<button style={navBtnStyle(activeModal === "history" || hoveredTab === "history")} onClick={() => onOpenModal("history")} onMouseEnter={() => setHoveredTab("history")}>History</button></div>
                            <div style={{ position: "relative" }}>{hoveredTab === "profile" && <NavPill theme={theme} />}<button style={navBtnStyle(activeModal === "profile" || hoveredTab === "profile")} onClick={() => onOpenModal("profile")} onMouseEnter={() => setHoveredTab("profile")}>Profile</button></div>
                            <div ref={settingsRef} style={{ position: "relative" }}>
                                {hoveredTab === "settings" && <NavPill theme={theme} />}
                                <button style={navBtnStyle(isSettingsOpen || hoveredTab === "settings")} onClick={() => setSettingsOpen(prev => !prev)} onMouseEnter={() => setHoveredTab("settings")}>Settings ▾</button>
                                <AnimatePresence>{isSettingsOpen && <SettingsDropdown theme={theme} isDark={isDark} onToggleTheme={onToggleTheme} onClose={() => setSettingsOpen(false)} onOpenModal={onOpenModal} onOpenGuide={onOpenGuide} canInstallPwa={canInstallPwa} onInstallPwa={onInstallPwa} onLogout={onLogout} />}</AnimatePresence>
                            </div>
                        </div>
                    </motion.div>
                </div>
            </motion.nav>
        </div>
    );
});

export default Navbar;