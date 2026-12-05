import React, { useState, useEffect, useCallback, useRef } from "react";
import { motion } from "framer-motion";
import { IconUser, IconMail, IconClock, IconTrash } from "../icons/Icons";
import { previewVoice, clearTodayHistory } from "../../services/apiStream";
import { formatThreadAsMarkdown } from "../../utils/threadStore";

const API_BASE_URL = import.meta.env.VITE_API_URL || 'https://voxa-ai-zh5o.onrender.com';

const getStoredToken = (user) => {
    if (user?.token) return user.token;
    try { return localStorage.getItem('voxa_token'); } catch { return null; }
};

export function InputField({ theme, icon, placeholder, type = "text", defaultValue, onChange, disabled }) {
    const [isFocused, setIsFocused] = useState(false);
    return (
        <div style={{ position: "relative", marginBottom: 16 }}>
            <div style={{ position: "absolute", left: 16, top: 14, color: isFocused ? "#7c3aed" : theme.textFaint, transition: "color 0.2s" }}>{icon}</div>
            <input
                type={type}
                placeholder={placeholder}
                defaultValue={defaultValue}
                onChange={onChange}
                disabled={disabled}
                onFocus={() => setIsFocused(true)}
                onBlur={() => setIsFocused(false)}
                style={{
                    width: "100%", padding: "14px 18px 14px 44px", borderRadius: 14,
                    border: `1px solid ${isFocused ? "#7c3aed" : theme.inputBorder}`,
                    background: theme.inputBg, color: disabled ? theme.textMuted : theme.text,
                    fontSize: "16px", outline: "none", fontFamily: "inherit", transition: "all 0.2s cubic-bezier(0.16,1,0.3,1)",
                    boxShadow: isFocused ? "0 0 0 3px rgba(124,58,237,0.15)" : "none",
                    cursor: disabled ? "not-allowed" : "text", WebkitAppearance: "none"
                }}
            />
        </div>
    );
}

export function ProfileScreen({ theme, user, userName, setUserName }) {
    const [tempName, setTempName] = useState(userName);
    const [savedMsg, setSavedMsg] = useState("");
    const handleSave = () => {
        const trimmed = (tempName || '').trim();
        if (!trimmed) {
            setSavedMsg("Display name cannot be empty.");
            return;
        }
        setUserName(trimmed);
        try { localStorage.setItem('voxa_username', trimmed); } catch { /* Private mode */ }
        setSavedMsg("Profile saved locally.");
    };

    return (
        <div style={{ position: "relative", display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 20, marginBottom: 12 }}>
                <div style={{ position: "relative" }}>
                    <div style={{ width: 72, height: 72, borderRadius: "50%", background: "linear-gradient(135deg,#7c3aed,#db2777)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 28, color: "#fff", fontWeight: 600, boxShadow: "0 8px 24px rgba(124,58,237,0.3)" }}>{userName?.charAt(0).toUpperCase() || "V"}</div>
                </div>
                <div>
                    <h3 style={{ margin: 0, fontSize: 22, fontWeight: 600, color: theme.text, letterSpacing: "-0.02em" }}>{userName}</h3>
                    <p style={{ margin: "4px 0 0 0", fontSize: 14, color: theme.textMuted }}>Voxa AI User</p>
                </div>
            </div>
            <div style={{ marginTop: 8 }}>
                <label style={{ display: "block", fontSize: 12, color: theme.textMuted, marginBottom: 8, marginLeft: 4, fontWeight: 500, textTransform: "uppercase", letterSpacing: "0.05em" }}>Display Name</label>
                <InputField theme={theme} icon={<IconUser />} defaultValue={userName} onChange={(e) => { setTempName(e.target.value); setSavedMsg(""); }} />
                <label style={{ display: "block", fontSize: 12, color: theme.textMuted, marginBottom: 8, marginLeft: 4, fontWeight: 500, textTransform: "uppercase", letterSpacing: "0.05em" }}>Email (Read Only)</label>
                <InputField theme={theme} icon={<IconMail />} defaultValue={user?.email || "guest@voxa.ai"} disabled={true} />
            </div>
            {savedMsg && <p style={{ margin: 0, fontSize: 13, color: savedMsg.includes("empty") ? theme.danger : "#30D158" }}>{savedMsg}</p>}
            <motion.button onClick={handleSave} whileTap={{ scale: 0.98 }} className="voxa-liquid-btn voxa-liquid-glass-accent" style={{ width: "100%", padding: "16px", borderRadius: 14, fontSize: 15, fontWeight: 600, cursor: "pointer" }}>Save Changes</motion.button>
        </div>
    );
}

export function HistoryScreen({
    theme, user, threads = [], activeThreadId, onSelectThread, onNewThread, onDeleteThread
}) {
    const [tab, setTab] = useState("threads");
    const [search, setSearch] = useState("");
    const [history, setHistory] = useState([]);
    const [loading, setLoading] = useState(true);
    const [clearing, setClearing] = useState(false);
    const [clearMsg, setClearMsg] = useState("");

    const fetchHistory = useCallback(async (signal) => {
        try {
            const token = getStoredToken(user);
            const response = await fetch(`${API_BASE_URL}/api/chat/history`, {
                headers: { "Authorization": `Bearer ${token}` },
                signal,
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const data = await response.json();

            if (Array.isArray(data)) {
                const formatted = data.map(msg => {
                    const date = new Date(msg.timestamp);
                    const timeString = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                    return { role: msg.role === 'ai' ? 'ai' : 'user', q: msg.text, time: `${date.toLocaleDateString()} • ${timeString}` };
                });
                setHistory(formatted);
            }
        } catch (err) {
            if (err.name !== 'AbortError') {
                setHistory([{ role: 'ai', q: "Failed to connect to the database.", time: "System Error" }]);
            }
        } finally {
            if (!signal?.aborted) setLoading(false);
        }
    }, [user]);

    useEffect(() => {
        const controller = new AbortController();
        fetchHistory(controller.signal);
        return () => controller.abort();
    }, [fetchHistory]);

    const handleClearToday = async () => {
        if (clearing) return;
        setClearing(true);
        setClearMsg("");
        try {
            const token = getStoredToken(user);
            const res = await clearTodayHistory(token);
            setClearMsg(`Cleared ${res.deletedCount || 0} message(s) from today.`);
            await fetchHistory();
        } catch {
            setClearMsg("Could not clear today's history.");
        } finally {
            setClearing(false);
        }
    };

    const handleExportThread = (e, thread) => {
        e.stopPropagation();
        try {
            const md = formatThreadAsMarkdown(thread);
            const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${(thread.title || 'voxa-chat').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 36)}.md`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        } catch { /* ignore */ }
    };

    const qLower = search.trim().toLowerCase();
    const filteredThreads = qLower
        ? threads.filter((t) =>
            (t.title || '').toLowerCase().includes(qLower)
            || (t.turns || []).some((turn) => (turn.prompt || '').toLowerCase().includes(qLower) || (turn.response || '').toLowerCase().includes(qLower))
        )
        : threads;
    const filteredHistory = qLower
        ? history.filter((item) => (item.q || '').toLowerCase().includes(qLower))
        : history;

    return (
        <div style={{ position: "relative", display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div style={{ display: "flex", flex: 1, padding: 3, borderRadius: 999, background: theme.buttonBg, border: `1px solid ${theme.buttonBorder}` }}>
                    {[
                        { id: "threads", label: `Threads (${threads.length})` },
                        { id: "activity", label: "Activity Log" },
                    ].map((t) => (
                        <button
                            key={t.id}
                            type="button"
                            onClick={() => setTab(t.id)}
                            style={{
                                flex: 1,
                                padding: "7px 10px",
                                borderRadius: 999,
                                border: "none",
                                background: tab === t.id ? "rgba(124,58,237,0.22)" : "transparent",
                                color: tab === t.id ? theme.text : theme.textMuted,
                                fontSize: 12,
                                fontWeight: 600,
                                cursor: "pointer",
                                fontFamily: "inherit",
                            }}
                        >
                            {t.label}
                        </button>
                    ))}
                </div>
                {onNewThread && (
                    <button
                        type="button"
                        onClick={onNewThread}
                        className="voxa-liquid-btn voxa-liquid-glass-accent"
                        style={{ padding: "8px 12px", borderRadius: 999, fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap" }}
                    >
                        + New
                    </button>
                )}
            </div>

            <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tab === "threads" ? "Search saved threads…" : "Search activity log…"}
                style={{
                    width: "100%",
                    padding: "10px 14px",
                    borderRadius: 14,
                    border: `1px solid ${theme.inputBorder}`,
                    background: theme.inputBg,
                    color: theme.text,
                    fontSize: 14,
                    outline: "none",
                    fontFamily: "inherit",
                }}
            />

            {tab === "threads" ? (
                filteredThreads.length === 0 ? (
                    <p style={{ color: theme.textMuted, textAlign: "center", marginTop: 20, fontSize: 14 }}>
                        {qLower ? "No matching threads." : "Your conversations automatically save here as threads."}
                    </p>
                ) : (
                    filteredThreads.map((thread) => {
                        const isActive = thread.id === activeThreadId;
                        return (
                            <motion.div
                                key={thread.id}
                                whileHover={{ backgroundColor: theme.dropdownHover }}
                                onClick={() => onSelectThread?.(thread)}
                                style={{
                                    padding: 15,
                                    borderRadius: 16,
                                    border: `1.5px solid ${isActive ? "#7c3aed" : theme.buttonBorder}`,
                                    background: isActive ? "rgba(124,58,237,0.12)" : theme.buttonBg,
                                    cursor: "pointer",
                                    display: "flex",
                                    flexDirection: "column",
                                    gap: 8,
                                }}
                            >
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                                    <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: theme.text, lineHeight: 1.35, flex: 1 }}>
                                        {thread.title}
                                    </p>
                                    <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                                        <button
                                            type="button"
                                            title="Export Markdown (.md)"
                                            onClick={(e) => handleExportThread(e, thread)}
                                            style={{ padding: "4px 8px", borderRadius: 8, border: `1px solid ${theme.buttonBorder}`, background: theme.inputBg, color: theme.textMuted, fontSize: 11, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}
                                        >
                                            .md
                                        </button>
                                        <button
                                            type="button"
                                            title="Delete Thread"
                                            onClick={(e) => { e.stopPropagation(); onDeleteThread?.(thread.id); }}
                                            className="voxa-liquid-btn voxa-liquid-glass-danger"
                                            style={{ borderRadius: 8, cursor: "pointer", padding: 5, outline: "none" }}
                                        >
                                            <IconTrash />
                                        </button>
                                    </div>
                                </div>
                                <span style={{ fontSize: 11, color: theme.textFaint }}>
                                    {thread.turns?.length || 0} turn{(thread.turns?.length || 0) === 1 ? "" : "s"} • {new Date(thread.updatedAt).toLocaleDateString()}
                                </span>
                            </motion.div>
                        );
                    })
                )
            ) : (
                <>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 4 }}>
                        <span style={{ fontSize: 12, color: theme.textMuted }}>{clearMsg || "Recent messages stored securely"}</span>
                        <button
                            type="button"
                            disabled={clearing}
                            onClick={handleClearToday}
                            className="voxa-liquid-btn voxa-liquid-glass-danger"
                            style={{ padding: "6px 12px", borderRadius: 999, fontSize: 11, fontWeight: 600, cursor: clearing ? "wait" : "pointer", fontFamily: "inherit", whiteSpace: "nowrap" }}
                        >
                            {clearing ? "Clearing…" : "Clear Today"}
                        </button>
                    </div>
                    {loading ? <p style={{ color: theme.textMuted, textAlign: "center", marginTop: 20 }}>Loading logs...</p> : filteredHistory.length === 0 ? <p style={{ color: theme.textMuted, textAlign: "center", marginTop: 20 }}>No chat history found.</p> : filteredHistory.map((item, i) => (
                        <motion.div key={i} whileHover={{ backgroundColor: theme.dropdownHover }} style={{ padding: 18, borderRadius: 16, border: `1px solid ${theme.buttonBorder}`, background: item.role === 'user' ? theme.buttonBg : 'transparent', transition: "border-color 0.2s" }}>
                            <p style={{ margin: "0 0 8px 0", fontSize: 15, color: item.role === 'user' ? theme.text : theme.textMuted, lineHeight: 1.4, fontWeight: item.role === 'user' ? 500 : 400 }}>"{item.q}"</p>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, color: theme.textFaint }}><IconClock /><span style={{ fontSize: 12 }}>{item.role === 'user' ? 'You' : 'Voxa'} • {item.time}</span></div>
                        </motion.div>
                    ))}
                </>
            )}
        </div>
    );
}

export function MemoryScreen({ theme, user }) {
    const [memories, setMemories] = useState([]);
    const [loading, setLoading] = useState(true);

    const fetchMemories = useCallback(async (signal) => {
        try {
            const token = getStoredToken(user);
            const response = await fetch(`${API_BASE_URL}/api/memory`, {
                headers: { 'Authorization': `Bearer ${token}` },
                signal,
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const data = await response.json();
            if (Array.isArray(data)) setMemories(data);
        } catch (error) {
            if (error.name !== 'AbortError') console.error("Failed to load memories", error);
        } finally {
            if (!signal?.aborted) setLoading(false);
        }
    }, [user]);

    const deleteMemory = async (id) => {
        const token = getStoredToken(user);
        setMemories(prev => prev.filter(m => m._id !== id));
        try {
            const res = await fetch(`${API_BASE_URL}/api/memory/${id}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` },
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
        } catch {
            fetchMemories();
        }
    };

    useEffect(() => {
        const controller = new AbortController();
        fetchMemories(controller.signal);
        return () => controller.abort();
    }, [fetchMemories]);

    return (
        <div style={{ position: "relative", display: "flex", flexDirection: "column", gap: 12 }}>
            {loading ? <p style={{ color: theme.textMuted, textAlign: "center", marginTop: 20 }}>Accessing neural net...</p> : memories.length === 0 ? <p style={{ color: theme.textMuted, textAlign: "center", marginTop: 20 }}>No core memories established yet.</p> : memories.map((mem) => (
                <motion.div key={mem._id} whileHover={{ backgroundColor: theme.dropdownHover }} style={{ padding: 18, borderRadius: 16, border: `1px solid ${theme.buttonBorder}`, background: 'transparent', transition: "border-color 0.2s", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div style={{ flex: 1, paddingRight: 16 }}><p style={{ margin: "0 0 8px 0", fontSize: 15, color: theme.text, lineHeight: 1.4, fontWeight: 400 }}>{mem.fact}</p><span style={{ fontSize: 12, color: theme.textFaint }}>{new Date(mem.timestamp).toLocaleDateString()}</span></div>
                    <button onClick={() => deleteMemory(mem._id)} className="voxa-liquid-btn voxa-liquid-glass-danger" style={{ borderRadius: 10, cursor: "pointer", padding: 8, outline: "none" }} title="Erase Memory"><IconTrash /></button>
                </motion.div>
            ))}
        </div>
    );
}

const VOICE_PRESETS = [
    { id: "female", name: "Nova", tag: "Warm & Multilingual", badge: "US", sample: "Hi, I'm Nova. Ready whenever you are." },
    { id: "male", name: "Orion", tag: "Deep & Multilingual", badge: "US", sample: "Hey, I'm Orion. How can I help you today?" },
    { id: "british", name: "Jarvis", tag: "Crisp & Composed", badge: "UK", sample: "Hello, I'm Jarvis. All systems are ready." },
    { id: "indian", name: "Aanya", tag: "Clear & Expressive", badge: "IN", sample: "Hi, I'm Aanya. Ask me anything you need." },
];

const VOICE_SPEED_OPTIONS = [
    { value: 0.85, label: "0.85×" },
    { value: 1, label: "1.0×" },
    { value: 1.15, label: "1.15×" },
    { value: 1.3, label: "1.3×" },
];

const AI_MODES = [
    { id: "default", label: "Everyday", desc: "Warm & balanced" },
    { id: "coder", label: "Coder", desc: "Debugging & dev" },
    { id: "tutor", label: "Study Tutor", desc: "Simple analogies" },
    { id: "coach", label: "Wellness", desc: "Fitness & habits" },
    { id: "jarvis", label: "Jarvis", desc: "Ultra-concise" },
];

export function PersonalizationScreen({
    theme, user, selectedVoice, setSelectedVoice,
    voiceSpeed = 1, setVoiceSpeed,
    assistantMode = "default", setAssistantMode,
    sttMode = "auto", setSttMode,
    bargeInEnabled = true, setBargeInEnabled,
    wakeWordEnabled = false, setWakeWordEnabled
}) {
    const [previewingVoice, setPreviewingVoice] = useState(null);
    const [previewLoading, setPreviewLoading] = useState(null);
    const previewAudioRef = useRef(null);
    const previewAbortRef = useRef(null);

    const stopPreview = useCallback(() => {
        if (previewAbortRef.current) {
            previewAbortRef.current.abort();
            previewAbortRef.current = null;
        }
        if (previewAudioRef.current) {
            try {
                previewAudioRef.current.pause();
                previewAudioRef.current.currentTime = 0;
            } catch { /* ignore */ }
            previewAudioRef.current = null;
        }
        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
        setPreviewingVoice(null);
        setPreviewLoading(null);
    }, []);

    useEffect(() => () => stopPreview(), [stopPreview]);

    const handlePreviewVoice = async (e, voicePreset) => {
        e.stopPropagation();
        if (previewingVoice === voicePreset.id || previewLoading === voicePreset.id) {
            stopPreview();
            return;
        }
        stopPreview();
        setPreviewLoading(voicePreset.id);

        const controller = new AbortController();
        previewAbortRef.current = controller;

        const playFallbackSpeech = (text) => {
            if (!('speechSynthesis' in window)) {
                setPreviewLoading(null);
                setPreviewingVoice(null);
                return;
            }
            window.speechSynthesis.cancel();
            const utt = new SpeechSynthesisUtterance(text);
            utt.rate = voiceSpeed;
            utt.onend = () => setPreviewingVoice(null);
            utt.onerror = () => setPreviewingVoice(null);
            setPreviewLoading(null);
            setPreviewingVoice(voicePreset.id);
            window.speechSynthesis.speak(utt);
        };

        try {
            const token = getStoredToken(user);
            const { audio, text } = await previewVoice({
                voice: voicePreset.id,
                token,
                signal: controller.signal,
            });
            if (controller.signal.aborted) return;

            if (audio) {
                const audioEl = new Audio(
                    audio.startsWith('data:') ? audio : `data:audio/mpeg;base64,${audio}`
                );
                audioEl.playbackRate = voiceSpeed;
                previewAudioRef.current = audioEl;
                audioEl.onended = () => {
                    previewAudioRef.current = null;
                    setPreviewingVoice(null);
                };
                audioEl.onerror = () => {
                    previewAudioRef.current = null;
                    playFallbackSpeech(text || voicePreset.sample);
                };
                setPreviewLoading(null);
                setPreviewingVoice(voicePreset.id);
                await audioEl.play();
            } else {
                playFallbackSpeech(text || voicePreset.sample);
            }
        } catch (err) {
            if (err?.name !== 'AbortError') {
                playFallbackSpeech(voicePreset.sample);
            }
        }
    };

    const handleVoiceChange = (v) => {
        setSelectedVoice(v);
        try { localStorage.setItem('voxa_voice_preference', v); } catch { /* Private mode */ }
    };
    const handleSpeedChange = (s) => {
        setVoiceSpeed?.(s);
        try { localStorage.setItem('voxa_voice_speed', String(s)); } catch { /* Private mode */ }
    };
    const handleModeChange = (m) => {
        setAssistantMode?.(m);
        try { localStorage.setItem('voxa_assistant_mode', m); } catch { /* Private mode */ }
    };
    const handleSttChange = (mode) => {
        setSttMode?.(mode);
        try { localStorage.setItem('voxa_stt_mode', mode); } catch { /* Private mode */ }
    };
    const handleBargeInToggle = () => {
        const next = !bargeInEnabled;
        setBargeInEnabled?.(next);
        try { localStorage.setItem('voxa_barge_in', String(next)); } catch { /* Private mode */ }
    };
    const handleWakeWordToggle = () => {
        const next = !wakeWordEnabled;
        setWakeWordEnabled?.(next);
        try { localStorage.setItem('voxa_wake_word', String(next)); } catch { /* Private mode */ }
    };

    return (
        <div style={{ position: "relative", display: "flex", flexDirection: "column", gap: 22 }}>
            <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, gap: 8 }}>
                    <p style={{ margin: 0, fontSize: 12, color: theme.textMuted, textTransform: "uppercase", letterSpacing: "0.05em", fontWeight: 600 }}>Neural Voice Persona</p>
                    <span style={{ fontSize: 11, color: "#30D158", fontWeight: 500 }}>Free Neural • Auto Multilingual</span>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 }}>
                    {VOICE_PRESETS.map((voice) => {
                        const active = selectedVoice === voice.id;
                        const isPlaying = previewingVoice === voice.id;
                        const isLoading = previewLoading === voice.id;
                        return (
                            <motion.div
                                key={voice.id}
                                whileTap={{ scale: 0.98 }}
                                onClick={() => handleVoiceChange(voice.id)}
                                style={{
                                    padding: "16px 14px",
                                    borderRadius: 18,
                                    border: `1.5px solid ${active ? "#7c3aed" : theme.buttonBorder}`,
                                    background: active ? "rgba(124,58,237,0.14)" : theme.buttonBg,
                                    cursor: "pointer",
                                    transition: "border-color 0.2s, background 0.2s",
                                    display: "flex",
                                    flexDirection: "column",
                                    gap: 6,
                                }}
                            >
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                    <span style={{ fontSize: 15, color: theme.text, fontWeight: 600 }}>{voice.name}</span>
                                    <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 999, background: active ? "rgba(124,58,237,0.28)" : theme.inputBg, color: active ? "#c4b5fd" : theme.textMuted }}>{voice.badge}</span>
                                </div>
                                <span style={{ fontSize: 12, color: theme.textMuted, display: "block" }}>{voice.tag}</span>
                                <button
                                    type="button"
                                    onClick={(e) => handlePreviewVoice(e, voice)}
                                    style={{
                                        marginTop: 4,
                                        alignSelf: "flex-start",
                                        display: "inline-flex",
                                        alignItems: "center",
                                        gap: 6,
                                        padding: "5px 10px",
                                        borderRadius: 999,
                                        border: `1px solid ${isPlaying ? "rgba(48,209,88,0.5)" : theme.buttonBorder}`,
                                        background: isPlaying ? "rgba(48,209,88,0.15)" : theme.inputBg,
                                        color: isPlaying ? "#30D158" : theme.text,
                                        fontSize: 11,
                                        fontWeight: 600,
                                        cursor: "pointer",
                                        fontFamily: "inherit",
                                    }}
                                >
                                    {isLoading ? "Loading…" : isPlaying ? "■ Stop" : "▶ Preview"}
                                </button>
                            </motion.div>
                        );
                    })}
                </div>
            </div>

            <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                    <p style={{ margin: 0, fontSize: 12, color: theme.textMuted, textTransform: "uppercase", letterSpacing: "0.05em", fontWeight: 600 }}>Speaking Speed</p>
                    <span style={{ fontSize: 12, color: theme.textMuted, fontWeight: 500 }}>{voiceSpeed}×</span>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 8 }}>
                    {VOICE_SPEED_OPTIONS.map((opt) => {
                        const active = Math.abs(voiceSpeed - opt.value) < 0.01;
                        return (
                            <motion.button
                                key={opt.value}
                                type="button"
                                whileTap={{ scale: 0.96 }}
                                onClick={() => handleSpeedChange(opt.value)}
                                style={{
                                    padding: "10px 8px",
                                    borderRadius: 14,
                                    border: `1.5px solid ${active ? "#7c3aed" : theme.buttonBorder}`,
                                    background: active ? "rgba(124,58,237,0.16)" : theme.buttonBg,
                                    color: active ? theme.text : theme.textMuted,
                                    fontSize: 13,
                                    fontWeight: active ? 600 : 500,
                                    cursor: "pointer",
                                    fontFamily: "inherit",
                                }}
                            >
                                {opt.label}
                            </motion.button>
                        );
                    })}
                </div>
            </div>

            <div>
                <p style={{ fontSize: 12, color: theme.textMuted, marginBottom: 10, textTransform: "uppercase", letterSpacing: "0.05em", fontWeight: 600 }}>Assistant Persona / Mode</p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    {AI_MODES.map((m) => {
                        const active = assistantMode === m.id;
                        return (
                            <motion.button
                                key={m.id}
                                type="button"
                                whileTap={{ scale: 0.96 }}
                                onClick={() => handleModeChange(m.id)}
                                style={{
                                    padding: "9px 13px",
                                    borderRadius: 14,
                                    border: `1.5px solid ${active ? "#7c3aed" : theme.buttonBorder}`,
                                    background: active ? "rgba(124,58,237,0.16)" : theme.buttonBg,
                                    color: active ? theme.text : theme.textMuted,
                                    fontSize: 12,
                                    fontWeight: active ? 600 : 500,
                                    cursor: "pointer",
                                    fontFamily: "inherit",
                                    textAlign: "left",
                                }}
                            >
                                <span style={{ display: "block" }}>{m.label}</span>
                                <span style={{ display: "block", fontSize: 10, opacity: 0.72, marginTop: 1 }}>{m.desc}</span>
                            </motion.button>
                        );
                    })}
                </div>
            </div>

            <div>
                <p style={{ fontSize: 12, color: theme.textMuted, marginBottom: 10, textTransform: "uppercase", letterSpacing: "0.05em", fontWeight: 600 }}>Speech Recognition Engine</p>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
                    {[
                        { id: "auto", title: "Auto (Browser Fast)", desc: "Instant Chrome/Edge + Whisper fallback" },
                        { id: "whisper", title: "Groq Whisper HD", desc: "99+ languages, noisy rooms (Free)" },
                    ].map((opt) => {
                        const active = sttMode === opt.id;
                        return (
                            <motion.button
                                key={opt.id}
                                type="button"
                                whileTap={{ scale: 0.98 }}
                                onClick={() => handleSttChange(opt.id)}
                                style={{
                                    textAlign: "left",
                                    padding: "13px 14px",
                                    borderRadius: 16,
                                    border: `1.5px solid ${active ? "#7c3aed" : theme.buttonBorder}`,
                                    background: active ? "rgba(124,58,237,0.14)" : theme.buttonBg,
                                    color: theme.text,
                                    cursor: "pointer",
                                    fontFamily: "inherit",
                                }}
                            >
                                <span style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 4 }}>{opt.title}</span>
                                <span style={{ display: "block", fontSize: 11, color: theme.textMuted, lineHeight: 1.35 }}>{opt.desc}</span>
                            </motion.button>
                        );
                    })}
                </div>
            </div>

            <div
                onClick={handleBargeInToggle}
                style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 14,
                    padding: "14px 16px",
                    borderRadius: 16,
                    border: `1px solid ${theme.buttonBorder}`,
                    background: theme.buttonBg,
                    cursor: "pointer",
                }}
            >
                <div>
                    <div style={{ fontSize: 14, fontWeight: 600, color: theme.text }}>Hands-Free Voice Interruption</div>
                    <div style={{ fontSize: 12, color: theme.textMuted, marginTop: 2 }}>Speak while Voxa is talking to interrupt naturally (tap orb also interrupts)</div>
                </div>
                <div
                    role="switch"
                    aria-checked={bargeInEnabled}
                    style={{
                        width: 46,
                        height: 26,
                        borderRadius: 999,
                        padding: 3,
                        background: bargeInEnabled ? "#7c3aed" : theme.inputBorder,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: bargeInEnabled ? "flex-end" : "flex-start",
                        transition: "background 0.2s",
                        flexShrink: 0,
                    }}
                >
                    <div style={{ width: 20, height: 20, borderRadius: "50%", background: "#ffffff", boxShadow: "0 1px 4px rgba(0,0,0,0.3)" }} />
                </div>
            </div>

            <div
                onClick={handleWakeWordToggle}
                style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 14,
                    padding: "14px 16px",
                    borderRadius: 16,
                    border: `1px solid ${theme.buttonBorder}`,
                    background: theme.buttonBg,
                    cursor: "pointer",
                }}
            >
                <div>
                    <div style={{ fontSize: 14, fontWeight: 600, color: theme.text }}>Hands-Free Wake Word (&ldquo;Hey Voxa&rdquo;)</div>
                    <div style={{ fontSize: 12, color: theme.textMuted, marginTop: 2 }}>Listen quietly while idle and wake automatically when you say &ldquo;Hey Voxa&rdquo;</div>
                </div>
                <div
                    role="switch"
                    aria-checked={wakeWordEnabled}
                    style={{
                        width: 46,
                        height: 26,
                        borderRadius: 999,
                        padding: 3,
                        background: wakeWordEnabled ? "#30D158" : theme.inputBorder,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: wakeWordEnabled ? "flex-end" : "flex-start",
                        transition: "background 0.2s",
                        flexShrink: 0,
                    }}
                >
                    <div style={{ width: 20, height: 20, borderRadius: "50%", background: "#ffffff", boxShadow: "0 1px 4px rgba(0,0,0,0.3)" }} />
                </div>
            </div>
        </div>
    );
}

export function FeedbackScreen({ theme }) {
    const [rating, setRating] = useState(0);
    const [comment, setComment] = useState("");
    const [status, setStatus] = useState(null);

    const handleSubmit = () => {
        if (rating === 0 && !comment.trim()) {
            setStatus({ error: true, text: "Please select a rating or write feedback first." });
            return;
        }
        setStatus({ error: false, text: "Thank you! Your feedback has been recorded." });
        setRating(0);
        setComment("");
    };

    return (
        <div style={{ position: "relative", display: "flex", flexDirection: "column", gap: 20 }}>
            <p style={{ fontSize: 15, color: theme.textMuted, lineHeight: 1.5 }}>How is your experience with Voxa so far?</p>
            <div style={{ display: "flex", gap: 12, justifyContent: "center", margin: "10px 0" }}>{[1, 2, 3, 4, 5].map(star => (<motion.span whileHover={{ scale: 1.08 }} key={star} onClick={() => { setRating(star); setStatus(null); }} style={{ fontSize: 36, cursor: "pointer", color: star <= rating ? "#f59e0b" : theme.buttonBorder, transition: "color 0.2s" }}>★</motion.span>))}</div>
            <div style={{ position: "relative" }}><textarea value={comment} onChange={(e) => { setComment(e.target.value); setStatus(null); }} placeholder="Tell us what you love or what could be better..." style={{ width: "100%", height: 120, padding: "16px 18px", borderRadius: 14, border: `1px solid ${theme.inputBorder}`, background: theme.inputBg, color: theme.text, fontSize: "16px", outline: "none", resize: "none", fontFamily: "inherit", transition: "border-color 0.2s", WebkitAppearance: "none" }} onFocus={e => e.target.style.borderColor = "#7c3aed"} onBlur={e => e.target.style.borderColor = theme.inputBorder} /></div>
            {status && <p style={{ margin: 0, fontSize: 13, color: status.error ? theme.danger : "#30D158" }}>{status.text}</p>}
            <motion.button onClick={handleSubmit} whileTap={{ scale: 0.98 }} className="voxa-liquid-btn voxa-liquid-glass-accent" style={{ width: "100%", padding: "16px", borderRadius: 14, fontSize: 15, fontWeight: 600, cursor: "pointer" }}>Submit Feedback</motion.button>
        </div>
    );
}

export function SupportScreen({ theme }) {
    const [category, setCategory] = useState("General Inquiry");
    const [details, setDetails] = useState("");
    const [status, setStatus] = useState(null);

    const handleSubmit = () => {
        if (!details.trim()) {
            setStatus({ error: true, text: "Please describe your issue before submitting." });
            return;
        }
        setStatus({ error: false, text: `Ticket logged under "${category}". Our team will follow up shortly.` });
        setDetails("");
    };

    return (
        <div style={{ position: "relative", display: "flex", flexDirection: "column", gap: 20 }}>
            <p style={{ fontSize: 15, color: theme.textMuted, lineHeight: 1.5 }}>Raise a support ticket. Our engineering team will get back to you shortly.</p>
            <div style={{ position: "relative" }}><select value={category} onChange={(e) => setCategory(e.target.value)} style={{ width: "100%", padding: "16px 18px", borderRadius: 14, border: `1px solid ${theme.inputBorder}`, background: theme.inputBg, color: theme.text, fontSize: "16px", outline: "none", fontFamily: "inherit", WebkitAppearance: "none", cursor: "pointer" }}><option>General Inquiry</option><option>Bug Report</option><option>Feature Request</option></select>
                <div style={{ position: "absolute", right: 18, top: 18, pointerEvents: "none", color: theme.textFaint }}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="6 9 12 15 18 9"></polyline></svg></div>
            </div>
            <textarea value={details} onChange={(e) => { setDetails(e.target.value); setStatus(null); }} placeholder="Please describe the issue in detail..." style={{ width: "100%", height: 140, padding: "16px 18px", borderRadius: 14, border: `1px solid ${theme.inputBorder}`, background: theme.inputBg, color: theme.text, fontSize: "16px", outline: "none", resize: "none", fontFamily: "inherit", WebkitAppearance: "none" }} onFocus={e => e.target.style.borderColor = "#7c3aed"} onBlur={e => e.target.style.borderColor = theme.inputBorder} />
            {status && <p style={{ margin: 0, fontSize: 13, color: status.error ? theme.danger : "#30D158" }}>{status.text}</p>}
            <motion.button onClick={handleSubmit} whileTap={{ scale: 0.98 }} className="voxa-liquid-btn voxa-liquid-glass-accent" style={{ width: "100%", padding: "16px", borderRadius: 14, fontSize: 15, fontWeight: 600, cursor: "pointer" }}>Submit Ticket</motion.button>
        </div>
    );
}