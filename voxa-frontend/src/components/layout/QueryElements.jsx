import React, { memo, useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { SAMPLE_QUERIES } from "../../config/constants";

export const QuerySlider = memo(function QuerySlider({ theme, onSelect }) {
    const [idx, setIdx] = useState(0);

    useEffect(() => {
        const t = setInterval(() => setIdx((prev) => (prev + 1) % SAMPLE_QUERIES.length), 4500);
        return () => clearInterval(t);
    }, []);

    return (
        <div className="query-slider-container" style={{ position: "relative", overflow: "hidden", width: "100%", cursor: "pointer", padding: "0 10px" }} onClick={() => onSelect(SAMPLE_QUERIES[idx])}>
            <AnimatePresence mode="wait">
                <motion.p key={idx} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }} transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }} style={{ position: "absolute", top: 0, left: 0, width: "100%", margin: 0, textAlign: "center", fontSize: "clamp(13px, 1.5vw, 15px)", color: theme.textMuted, fontWeight: 400, letterSpacing: "-0.01em", lineHeight: 1.4, transition: "color 0.2s" }} onMouseEnter={(e) => e.target.style.color = theme.text} onMouseLeave={(e) => e.target.style.color = theme.textMuted}>
                    "{SAMPLE_QUERIES[idx]}"
                </motion.p>
            </AnimatePresence>
        </div>
    );
});

export const TypingText = memo(function TypingText({ text, speed = 38, onDone }) {
    const [shown, setShown] = useState("");
    const [isDone, setIsDone] = useState(false);
    const timeoutRef = useRef(null);
    const onDoneRef = useRef(onDone);

    useEffect(() => {
        onDoneRef.current = onDone;
    });

    useEffect(() => {
        if (timeoutRef.current) clearTimeout(timeoutRef.current);

        if (!text) {
            onDoneRef.current?.();
            return;
        }

        let currentIdx = 0;
        let cancelled = false;

        const step = () => {
            if (cancelled) return;
            if (currentIdx >= text.length) {
                setIsDone(true);
                onDoneRef.current?.();
                return;
            }
            const ch = text[currentIdx];
            currentIdx += 1;
            setShown(text.slice(0, currentIdx));
            setIsDone(false);
            const ms = ch === " " ? speed * 1.3 : speed;
            timeoutRef.current = setTimeout(step, ms);
        };

        timeoutRef.current = setTimeout(step, 0);

        return () => {
            cancelled = true;
            if (timeoutRef.current) clearTimeout(timeoutRef.current);
        };
    }, [text, speed]);

    return (
        <>{shown}{Boolean(text) && !isDone && <span style={{ display: "inline-block", width: 2, height: "0.85em", background: "currentColor", opacity: 0.75, marginLeft: 3, verticalAlign: "middle", animation: "blinkCursor 0.85s step-end infinite" }} />}</>
    );
});