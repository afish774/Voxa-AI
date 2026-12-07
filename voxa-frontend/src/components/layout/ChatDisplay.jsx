import React, { memo, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { PHASES } from "../../config/constants";
import { QuerySlider, TypingText } from "./QueryElements";
import WidgetRenderer from "../cards/WidgetRenderer";

const ChatDisplay = memo(function ChatDisplay({
    theme, showGreeting, isCameraMode, greetingText, userName, handleRandomQuerySelect,
    showQuery, effectiveSplit, currentPrompt, currentResponse, phase, typing, handleTypingDone,
    currentCard, cardSeq = 0, isAudioSynced = false, isInterimTranscript = false,
    followUps = [], onFollowUpSelect, sessionTurns = [], onRestoreTurn, failedPrompt = null, onRetryLast
}) {
    const glassMode = theme?.bg === "#05050a" ? "voxa-liquid-glass-dark" : "voxa-liquid-glass-light";
    const activeTurnRef = useRef(null);
    const [copiedResp, setCopiedResp] = useState(false);

    const handleCopyResponse = () => {
        if (!currentResponse || !navigator.clipboard) return;
        navigator.clipboard.writeText(currentResponse).then(() => {
            setCopiedResp(true);
            setTimeout(() => setCopiedResp(false), 1800);
        }).catch(() => {});
    };

    useEffect(() => {
        if (showQuery && activeTurnRef.current) {
            activeTurnRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
    }, [showQuery, sessionTurns.length, currentPrompt]);
    const shouldRenderWidget = Boolean(
        currentCard
        && currentCard.type
        && currentCard.type.toLowerCase() !== 'system_action'
    );
    const shouldRenderFollowUps = Boolean(
        phase !== PHASES.PROCESSING
        && !typing
        && Array.isArray(followUps)
        && followUps.length > 0
        && onFollowUpSelect
    );

    const visibleOlderTurns = sessionTurns.slice(shouldRenderWidget ? -1 : -2);

    return (
        <div style={{
            position: "relative",
            zIndex: 10,
            display: "flex",
            flexDirection: "column",
            alignItems: effectiveSplit ? "flex-start" : "center",
            justifyContent: "flex-start",
            width: "100%",
            height: "100%",
            textAlign: effectiveSplit ? "left" : "center",
            paddingLeft: effectiveSplit ? "clamp(16px, 7vw, 184px)" : "clamp(16px, 5vw, 120px)",
            paddingRight: "clamp(16px, 5vw, 120px)",
            paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + clamp(118px, 17dvh, 184px))",
            paddingTop: "calc(env(safe-area-inset-top, 0px) + clamp(74px, 10dvh, 102px))",
            transition: "all 0.8s cubic-bezier(0.16, 1, 0.3, 1)",
            overflowY: shouldRenderWidget ? "auto" : "hidden",
            overflowX: "clip",
            maxHeight: "100%",
            WebkitOverflowScrolling: "touch",
        }}>
            <AnimatePresence mode="wait">
                {showGreeting && !isCameraMode && (
                    <motion.div key="greeting" initial={{ opacity: 0, y: 20, filter: "blur(10px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)", scale: 1 }} exit={{ opacity: 0, y: -30, filter: "blur(12px)", scale: 0.9 }} transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }} style={{ width: "100%", display: "flex", flexDirection: "column", alignItems: "center", gap: "6px", margin: "auto 0" }}>
                        <p style={{ margin: 0, fontSize: "clamp(14px, 2vw, 18px)", color: theme.textMuted, fontWeight: 400, letterSpacing: "0.01em" }}>{greetingText}, {userName?.split(' ')[0] || "Guest"}</p>
                        <p style={{ margin: 0, fontSize: "clamp(26px, 4vw, 46px)", color: theme.text, fontWeight: 500, letterSpacing: "-0.02em", lineHeight: 1.2 }}>How can I help you?</p>
                        <QuerySlider theme={theme} onSelect={handleRandomQuerySelect} />
                    </motion.div>
                )}

                {showQuery && (
                    <motion.div key="query" initial={{ opacity: 0, y: 30, filter: "blur(12px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -20, filter: "blur(8px)" }} transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }} style={{ display: "flex", flexDirection: "column", gap: "16px", alignItems: effectiveSplit ? "flex-start" : "center", width: "100%", margin: "auto 0" }}>
                        {visibleOlderTurns.length > 0 && (
                            <div
                                style={{
                                    width: "100%",
                                    maxWidth: "min(720px, 92vw)",
                                    display: "flex",
                                    flexDirection: "column",
                                    gap: 8,
                                    marginBottom: 4,
                                    WebkitMaskImage: visibleOlderTurns.length > 1
                                        ? "linear-gradient(to bottom, rgba(0,0,0,0.18) 0%, rgba(0,0,0,0.62) 48%, rgba(0,0,0,1) 100%)"
                                        : "linear-gradient(to bottom, rgba(0,0,0,0.5) 0%, rgba(0,0,0,1) 100%)",
                                    maskImage: visibleOlderTurns.length > 1
                                        ? "linear-gradient(to bottom, rgba(0,0,0,0.18) 0%, rgba(0,0,0,0.62) 48%, rgba(0,0,0,1) 100%)"
                                        : "linear-gradient(to bottom, rgba(0,0,0,0.5) 0%, rgba(0,0,0,1) 100%)",
                                }}
                            >
                                <AnimatePresence initial={false}>
                                    {visibleOlderTurns.map((turn, idx) => {
                                        const isOldest = visibleOlderTurns.length > 1 && idx === 0;
                                        const targetOpacity = isOldest ? 0.42 : 0.68;
                                        const targetScale = isOldest ? 0.968 : 0.986;
                                        return (
                                            <motion.button
                                                key={turn.id}
                                                type="button"
                                                layout
                                                onClick={() => onRestoreTurn?.(turn)}
                                                title="Click to restore this prompt, answer, and card"
                                                initial={{ opacity: 0, y: 12, scale: 0.98 }}
                                                animate={{
                                                    opacity: targetOpacity,
                                                    y: 0,
                                                    scale: targetScale,
                                                    filter: isOldest ? "blur(0.45px)" : "blur(0px)",
                                                }}
                                                whileHover={{
                                                    opacity: 0.96,
                                                    scale: 1,
                                                    filter: "blur(0px)",
                                                }}
                                                whileTap={{ scale: 0.985 }}
                                                exit={{ opacity: 0, y: -18, scale: 0.94, filter: "blur(2px)" }}
                                                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                                                style={{
                                                    width: "100%",
                                                    padding: "10px 15px",
                                                    borderRadius: 16,
                                                    border: `1px solid ${theme.buttonBorder}`,
                                                    background: theme.buttonBg,
                                                    backdropFilter: "blur(14px)",
                                                    WebkitBackdropFilter: "blur(14px)",
                                                    textAlign: "left",
                                                    cursor: "pointer",
                                                    fontFamily: "inherit",
                                                    outline: "none",
                                                    transformOrigin: effectiveSplit ? "left bottom" : "center bottom",
                                                }}
                                            >
                                                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 3 }}>
                                                    <p style={{
                                                        margin: 0,
                                                        fontSize: 13,
                                                        fontWeight: 600,
                                                        color: theme.text,
                                                        whiteSpace: "nowrap",
                                                        overflow: "hidden",
                                                        textOverflow: "ellipsis",
                                                    }}>
                                                        {turn.prompt}
                                                    </p>
                                                    <span style={{
                                                        fontSize: 10.5,
                                                        fontWeight: 600,
                                                        letterSpacing: "0.04em",
                                                        textTransform: "uppercase",
                                                        color: theme.textMuted,
                                                        padding: "2px 8px",
                                                        borderRadius: 999,
                                                        border: `1px solid ${theme.buttonBorder}`,
                                                        background: "rgba(255,255,255,0.05)",
                                                        flexShrink: 0,
                                                    }}>
                                                        {turn.card?.type ? `${turn.card.type} ↩` : "Restore ↩"}
                                                    </span>
                                                </div>
                                                <p style={{
                                                    margin: 0,
                                                    fontSize: 12.5,
                                                    fontWeight: 400,
                                                    color: theme.textMuted,
                                                    lineHeight: 1.38,
                                                    display: "-webkit-box",
                                                    WebkitLineClamp: 2,
                                                    WebkitBoxOrient: "vertical",
                                                    overflow: "hidden",
                                                }}>
                                                    {turn.response}
                                                </p>
                                            </motion.button>
                                        );
                                    })}
                                </AnimatePresence>
                            </div>
                        )}

                        <div ref={activeTurnRef} style={{ minHeight: "clamp(30px, 5vw, 70px)", display: "flex", alignItems: "flex-end" }}>
                            <AnimatePresence mode="wait">
                                <motion.p
                                    key={isInterimTranscript ? "interim-live-prompt" : currentPrompt}
                                    initial={{ opacity: 0, y: 12, filter: "blur(6px)", scale: 0.99 }}
                                    animate={{ opacity: isInterimTranscript ? 0.74 : 1, y: 0, filter: "blur(0px)", scale: 1 }}
                                    exit={{ opacity: 0, y: -10, filter: "blur(4px)", scale: 0.98, transition: { duration: 0.15 } }}
                                    transition={{ duration: isInterimTranscript ? 0.18 : 0.45, ease: [0.16, 1, 0.3, 1] }}
                                    style={{
                                        margin: 0, fontSize: shouldRenderWidget ? "clamp(19px, 2.8vw, 36px)" : "clamp(22px, 3.5vw, 48px)", color: theme.text,
                                        fontWeight: 400, letterSpacing: "-0.04em", lineHeight: 1.12,
                                        maxWidth: "min(900px, 92vw)", transformOrigin: effectiveSplit ? "left center" : "center",
                                        wordBreak: "break-word", overflowWrap: "break-word",
                                        fontStyle: isInterimTranscript ? "italic" : "normal",
                                    }}
                                >
                                    {currentPrompt}
                                    {isInterimTranscript && (
                                        <span
                                            style={{
                                                display: "inline-block",
                                                width: 8,
                                                height: 8,
                                                borderRadius: "50%",
                                                background: "#f59e0b",
                                                marginLeft: 10,
                                                verticalAlign: "middle",
                                                boxShadow: "0 0 12px rgba(245,158,11,0.7)",
                                                animation: "dotBeat 1s ease-in-out infinite",
                                            }}
                                        />
                                    )}
                                </motion.p>
                            </AnimatePresence>
                        </div>
                        <AnimatePresence mode="wait">
                            {currentResponse && (
                                <motion.div key={phase === PHASES.PROCESSING ? "thinking" : "responding"} initial={{ opacity: 0, y: 15, filter: "blur(8px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -10, filter: "blur(4px)", transition: { duration: 0.15 } }} transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }} style={{ width: "100%", maxWidth: "min(720px, 92vw)" }}>
                                    <p style={{ margin: 0, fontSize: "clamp(15px, 2vw, 22px)", color: theme.textMuted, fontWeight: 400, lineHeight: 1.4, letterSpacing: "-0.01em", maxWidth: "100%", wordBreak: "break-word", overflowWrap: "break-word" }}>
                                        {phase === PHASES.RESPONDING && isAudioSynced ? (
                                            <>
                                                {currentResponse}
                                                {Boolean(currentResponse) && typing && (
                                                    <span style={{ display: "inline-block", width: 2, height: "0.85em", background: "currentColor", opacity: 0.75, marginLeft: 3, verticalAlign: "middle", animation: "blinkCursor 0.85s step-end infinite" }} />
                                                )}
                                            </>
                                        ) : typing && phase === PHASES.RESPONDING ? (
                                            <TypingText text={currentResponse} speed={52} onDone={handleTypingDone} />
                                        ) : (
                                            currentResponse
                                        )}
                                    </p>

                                    <div style={{ width: "100%", maxWidth: "100%", overflowX: "clip" }}>
                                        <AnimatePresence>
                                            {shouldRenderWidget && (
                                                <WidgetRenderer
                                                    key={`widget-${currentCard.type}-${cardSeq}`}
                                                    card={currentCard}
                                                    theme={theme}
                                                />
                                            )}
                                        </AnimatePresence>
                                    </div>

                                    {failedPrompt && phase === PHASES.RESPONDING && !typing && onRetryLast && (
                                        <div style={{ marginTop: 14, display: "flex", justifyContent: effectiveSplit ? "flex-start" : "center" }}>
                                            <motion.button
                                                type="button"
                                                whileTap={{ scale: 0.96 }}
                                                onClick={() => onRetryLast(failedPrompt)}
                                                className="voxa-liquid-btn voxa-liquid-glass-accent"
                                                style={{
                                                    padding: "9px 18px",
                                                    borderRadius: 999,
                                                    fontSize: 13,
                                                    fontWeight: 600,
                                                    cursor: "pointer",
                                                    fontFamily: "inherit",
                                                    outline: "none",
                                                }}
                                            >
                                                ↻ Try Again
                                            </motion.button>
                                        </div>
                                    )}

                                    {phase === PHASES.RESPONDING && !typing && currentResponse && !failedPrompt && (
                                        <div style={{ marginTop: 10, display: "flex", justifyContent: effectiveSplit ? "flex-start" : "center" }}>
                                            <button
                                                type="button"
                                                onClick={handleCopyResponse}
                                                className={`voxa-liquid-btn ${glassMode}`}
                                                style={{
                                                    padding: "5px 11px",
                                                    borderRadius: 999,
                                                    fontSize: 11,
                                                    fontWeight: 600,
                                                    color: copiedResp ? "#30D158" : theme.textMuted,
                                                    cursor: "pointer",
                                                    fontFamily: "inherit",
                                                    outline: "none",
                                                }}
                                            >
                                                {copiedResp ? "✓ Copied" : "Copy Answer"}
                                            </button>
                                        </div>
                                    )}

                                    <AnimatePresence>
                                        {shouldRenderFollowUps && !failedPrompt && (
                                            <motion.div
                                                key={`followups-${cardSeq}-${followUps[0]}`}
                                                initial={{ opacity: 0, y: 8 }}
                                                animate={{ opacity: 1, y: 0 }}
                                                exit={{ opacity: 0, y: 4, transition: { duration: 0.15 } }}
                                                transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
                                                style={{
                                                    display: "flex",
                                                    flexWrap: "wrap",
                                                    gap: 8,
                                                    marginTop: 18,
                                                    justifyContent: effectiveSplit ? "flex-start" : "center",
                                                }}
                                            >
                                                {followUps.map((chip) => (
                                                    <motion.button
                                                        key={chip}
                                                        type="button"
                                                        whileTap={{ scale: 0.97 }}
                                                        onClick={() => onFollowUpSelect(chip)}
                                                        className={`voxa-liquid-btn ${glassMode}`}
                                                        style={{
                                                            padding: "8px 14px",
                                                            borderRadius: 999,
                                                            fontSize: "clamp(12px, 1.3vw, 13px)",
                                                            fontWeight: 500,
                                                            letterSpacing: "-0.005em",
                                                            cursor: "pointer",
                                                            fontFamily: "inherit",
                                                            outline: "none",
                                                            maxWidth: "100%",
                                                            textAlign: "left",
                                                        }}
                                                    >
                                                        {chip}
                                                    </motion.button>
                                                ))}
                                            </motion.div>
                                        )}
                                    </AnimatePresence>

                                </motion.div>
                            )}
                        </AnimatePresence>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
});

export default ChatDisplay;