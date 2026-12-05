import React, { memo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { PHASES } from "../../config/constants";
import { IconImage } from "../icons/Icons";
import LiquidOrb from "../visuals/LiquidOrb";

const IconScreenShare = ({ active }) => (
    <svg style={{ width: "clamp(17px, 2vw, 20px)", height: "clamp(17px, 2vw, 20px)" }} viewBox="0 0 24 24" fill="none" stroke={active ? "#30D158" : "currentColor"} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2" y="3" width="20" height="14" rx="2" />
        <line x1="8" y1="21" x2="16" y2="21" />
        <line x1="12" y1="17" x2="12" y2="21" />
        <polyline points="9 10 12 7 15 10" />
        <line x1="12" y1="7" x2="12" y2="14" />
    </svg>
);

const ActionDock = memo(function ActionDock({
    theme, showInput, isCameraMode, uploadedImage, setUploadedImage, attachedDoc, setAttachedDoc, fileInputRef, handleFileChange,
    inputValue, setInputValue, handleTextSubmit, setIsDockHovered, isDockExpanded, setShowInput,
    phase, handleOrbTap, onOpenCamera, setIsCameraMode, isAppMuted,
    isScreenShareMode, onToggleScreenShare, canScreenShare, audioLevel, isTouchDevice = false
}) {
    const glassMode = theme?.bg === "#05050a" ? "voxa-liquid-glass-dark" : "voxa-liquid-glass-light";
    const sideOffset = isTouchDevice ? 72 : 78;
    const triggerCamera = () => {
        if (onOpenCamera) onOpenCamera();
        else if (setIsCameraMode) setIsCameraMode(true);
    };
    return (
        // 📱 RESPONSIVE FIX: Bottom dock — uses safe-area-inset-bottom for iOS notch/home bar
        // padding scales down on mobile to keep input bar from being too high
        <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, zIndex: 20, display: "flex", flexDirection: "column", alignItems: "center", paddingBottom: "calc(env(safe-area-inset-bottom, 8px) + clamp(12px, 3vh, 56px))", gap: "clamp(8px, 1.5vh, 16px)" }}>
            <AnimatePresence>
                {showInput && !isCameraMode && (
                    // 📱 RESPONSIVE FIX: Input container — wider on mobile (92vw), capped at 520px on desktop
                    <motion.div key="textinput" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 14 }} transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }} style={{ display: "flex", flexDirection: "column", alignItems: "center", width: "min(560px, 92vw)", marginBottom: 8 }}>

                        {/* 📸 Image or 📄 Document Attachment Preview */}
                        <AnimatePresence>
                            {(uploadedImage || attachedDoc) && (
                                <motion.div initial={{ opacity: 0, y: 10, height: 0 }} animate={{ opacity: 1, y: 0, height: "auto" }} exit={{ opacity: 0, height: 0 }} style={{ width: "100%", display: "flex", alignItems: "center", gap: 10, justifyContent: "flex-start", marginBottom: 12, flexWrap: "wrap" }}>
                                    {uploadedImage && (
                                        <div style={{ position: "relative", width: "clamp(64px, 15vw, 80px)", height: "clamp(64px, 15vw, 80px)", borderRadius: 12, border: `1px solid ${theme.buttonBorder}`, overflow: "hidden", boxShadow: "0 4px 12px rgba(0,0,0,0.2)" }}>
                                            <img src={uploadedImage} alt="Upload preview" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                                            <button onClick={() => setUploadedImage(null)} aria-label="Remove uploaded image" className="voxa-liquid-btn voxa-liquid-glass-dark" style={{ position: "absolute", top: 4, right: 4, width: 24, height: 24, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", fontSize: 12, padding: 0 }}>✕</button>
                                        </div>
                                    )}
                                    {attachedDoc && (
                                        <div className={`voxa-liquid-btn ${glassMode}`} style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "7px 12px", borderRadius: 999, fontSize: 12, fontWeight: 500, color: theme.text, maxWidth: "100%" }}>
                                            <span>📄</span>
                                            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 220 }}>{attachedDoc.name}</span>
                                            <button type="button" onClick={() => setAttachedDoc?.(null)} aria-label="Remove attached document" style={{ background: "none", border: "none", color: theme.textMuted, cursor: "pointer", fontSize: 12, padding: 0 }}>✕</button>
                                        </div>
                                    )}
                                </motion.div>
                            )}
                        </AnimatePresence>

                        <div style={{ display: "flex", gap: "clamp(6px, 1.5vw, 10px)", width: "100%" }}>
                            <input type="file" accept="image/*,.pdf,.txt,.md,.csv,.json" ref={fileInputRef} onChange={handleFileChange} style={{ display: "none" }} />
                            {/* 📱 RESPONSIVE FIX: Image/Document upload button meets 44px minimum touch target */}
                            <motion.button onClick={() => fileInputRef.current?.click()} title="Upload image, receipt, PDF, or text file" aria-label="Upload image or document" whileTap={{ scale: 0.96 }} className={`voxa-liquid-btn ${glassMode}`} style={{ height: "clamp(44px, 6vw, 50px)", width: "clamp(44px, 6vw, 50px)", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0, outline: "none" }}>
                                <IconImage />
                            </motion.button>
                            {canScreenShare && (
                                <motion.button onClick={onToggleScreenShare} title={isScreenShareMode ? "Stop screen share" : "Share screen with Voxa"} aria-label="Toggle screen share" whileTap={{ scale: 0.96 }} className={`voxa-liquid-btn ${glassMode}`} style={{ height: "clamp(44px, 6vw, 50px)", width: "clamp(44px, 6vw, 50px)", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0, outline: "none", borderColor: isScreenShareMode ? "rgba(48,209,88,0.65)" : undefined, boxShadow: isScreenShareMode ? "0 0 18px rgba(48,209,88,0.28)" : undefined }}>
                                    <IconScreenShare active={isScreenShareMode} />
                                </motion.button>
                            )}
                            {/* 📱 RESPONSIVE FIX: Input field — min 44px height, 16px font prevents iOS zoom */}
                            <input autoFocus value={inputValue} onChange={e => setInputValue(e.target.value)} onKeyDown={e => e.key === "Enter" && handleTextSubmit()} placeholder={attachedDoc ? `Ask about ${attachedDoc.name}…` : isScreenShareMode ? "Ask about your screen…" : "Type your question…"} style={{ flex: 1, height: "clamp(44px, 6vw, 50px)", borderRadius: 999, border: `1px solid ${theme.inputBorder}`, background: theme.inputBg, backdropFilter: "blur(24px) saturate(185%)", WebkitBackdropFilter: "blur(24px) saturate(185%)", boxShadow: theme?.bg === "#05050a" ? "inset 0 1px 0.5px rgba(255,255,255,0.2)" : "inset 0 1px 0.5px rgba(255,255,255,0.92), 0 8px 22px -10px rgba(15,23,42,0.08)", color: theme.text, fontSize: "16px", fontWeight: 400, padding: "0 clamp(14px, 3vw, 22px)", outline: "none", fontFamily: "inherit", letterSpacing: "-0.01em", transition: "border-color 0.28s cubic-bezier(0.16,1,0.3,1), background 0.4s", WebkitAppearance: "none", minWidth: 0 }} />
                            {/* 📱 RESPONSIVE FIX: Ask button — min 44px height, fluid padding */}
                            <motion.button onClick={handleTextSubmit} whileTap={{ scale: 0.96 }} className="voxa-liquid-btn voxa-liquid-glass-accent" style={{ height: "clamp(44px, 6vw, 50px)", borderRadius: 999, fontSize: "clamp(13px, 1.4vw, 15px)", fontWeight: 500, letterSpacing: "0.01em", padding: "0 clamp(16px, 3vw, 26px)", cursor: "pointer", fontFamily: "inherit", outline: "none", whiteSpace: "nowrap" }}>Ask</motion.button>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* 📱 RESPONSIVE FIX: Orb dock — fluid width/height, touch-friendly & meets minimum touch targets */}
            <motion.div onMouseEnter={() => setIsDockHovered(true)} onMouseLeave={() => setIsDockHovered(false)} style={{ display: "flex", alignItems: "center", justifyContent: "center", position: "relative", height: "clamp(56px, 8vw, 80px)", width: "clamp(196px, 25vw, 240px)" }}>
                {/* 📱 RESPONSIVE FIX: Keyboard toggle button — always reachable on touchscreens */}
                <motion.button onClick={() => { if (phase !== PHASES.PROCESSING && phase !== PHASES.RESPONDING) setShowInput(p => !p); }} title="Type message" aria-label="Type message" animate={{ x: isDockExpanded ? -sideOffset : 0, opacity: isDockExpanded ? 1 : 0, scale: isDockExpanded ? 1 : 0.5 }} transition={{ type: "spring", stiffness: 400, damping: 25 }} whileTap={{ scale: 0.96 }} className={`voxa-liquid-btn ${glassMode}`} style={{ position: "absolute", zIndex: 5, width: "clamp(44px, 5vw, 56px)", height: "clamp(44px, 5vw, 56px)", borderRadius: "50%", cursor: (phase === PHASES.PROCESSING || phase === PHASES.RESPONDING) ? "not-allowed" : "pointer", display: "flex", alignItems: "center", justifyContent: "center", outline: "none", pointerEvents: isDockExpanded ? "auto" : "none" }}>
                    <svg style={{ width: "clamp(18px, 2.2vw, 22px)", height: "clamp(18px, 2.2vw, 22px)" }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="4" width="20" height="16" rx="3" /><path d="M7 8h.01M11 8h.01M15 8h.01M7 12h.01M11 12h.01M15 12h.01M7 16h10" /></svg>
                </motion.button>

                <div style={{ position: "relative", zIndex: 10 }}>
                    <LiquidOrb onTap={handleOrbTap} onCameraMode={triggerCamera} phase={phase} theme={theme} isCameraMode={isCameraMode} isAppMuted={isAppMuted} audioLevel={audioLevel} />
                </div>

                {canScreenShare && (
                    <motion.button onClick={onToggleScreenShare} title={isScreenShareMode ? "Stop screen share" : "Share screen"} aria-label="Share screen" animate={{ x: isDockExpanded ? sideOffset : 0, opacity: isDockExpanded ? 1 : 0, scale: isDockExpanded ? 1 : 0.5 }} transition={{ type: "spring", stiffness: 400, damping: 25 }} whileTap={{ scale: 0.96 }} className={`voxa-liquid-btn ${glassMode}`} style={{ position: "absolute", zIndex: 5, width: "clamp(44px, 5vw, 56px)", height: "clamp(44px, 5vw, 56px)", borderRadius: "50%", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", outline: "none", pointerEvents: isDockExpanded ? "auto" : "none", borderColor: isScreenShareMode ? "rgba(48,209,88,0.65)" : undefined, boxShadow: isScreenShareMode ? "0 0 18px rgba(48,209,88,0.28)" : undefined }}>
                        <IconScreenShare active={isScreenShareMode} />
                    </motion.button>
                )}
            </motion.div>

            {!isCameraMode && <motion.p onClick={() => { if (!isAppMuted) triggerCamera(); }} animate={{ backgroundPosition: ["200% center", "-200% center"] }} transition={{ duration: 4, repeat: Infinity, ease: "linear" }} style={{ marginTop: "clamp(2px, 0.5vh, 8px)", fontSize: "clamp(8px, 1vw, 11px)", letterSpacing: "0.18em", fontWeight: 600, textTransform: "uppercase", userSelect: "none", cursor: "pointer", pointerEvents: "auto", textAlign: "center", backgroundImage: `linear-gradient(90deg, ${theme.textFaint} 0%, ${theme.text} 50%, ${theme.textFaint} 100%)`, backgroundSize: "200% auto", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>SWIPE UP ↑ FOR CAMERA</motion.p>}
        </div>
    );
});

export default ActionDock;