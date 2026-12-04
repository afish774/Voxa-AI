import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";

const themeColors = {
    primary: "#7c3aed",
    secondary: "#db2777",
    gradient: "linear-gradient(135deg, #7c3aed, #db2777)",
    bgDark: "#05050a",
};
const customEase = [0.16, 1, 0.3, 1];

const SLIDES = [
    {
        title: "Your voice, amplified.",
        desc: "Experience the next generation of web interaction. Log in to access your personal AI assistant.",
    },
    {
        title: "Summarize effortlessly.",
        desc: "Condense complex documents instantly with AI. Let Voxa read the fine print for you.",
    },
    {
        title: "Absolute privacy.",
        desc: "Enjoy secure, end-to-end encrypted conversations. Your data remains entirely yours.",
    },
];

const API_BASE = `${import.meta.env.VITE_API_URL || 'https://voxa-ai-zh5o.onrender.com'}/api/auth`;

// ── SVG Icon Components ────────────────────────────────────────────────────────

const VoxaLogo = ({ size = 32, isDark = false }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect x="3" y="8" width="3" height="8" rx="1.5" fill={isDark ? "url(#logo_grad_auth)" : "#09090b"} />
        <rect x="10.5" y="4" width="3" height="16" rx="1.5" fill={isDark ? "url(#logo_grad_auth)" : "#09090b"} />
        <rect x="18" y="9" width="3" height="6" rx="1.5" fill={isDark ? "url(#logo_grad_auth)" : "#09090b"} />
        {isDark && (
            <defs>
                <linearGradient id="logo_grad_auth" x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse">
                    <stop stopColor={themeColors.primary} />
                    <stop offset="1" stopColor={themeColors.secondary} />
                </linearGradient>
            </defs>
        )}
    </svg>
);

const IconMail = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="4" width="20" height="16" rx="2" /><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" /></svg>;
const IconLock = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>;
const IconUser = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>;
const IconArrowLeft = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6" /></svg>;
const IconShieldCheck = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="m9 12 2 2 4-4" /></svg>;
const IconEye = () => <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" /><circle cx="12" cy="12" r="3" /></svg>;
const IconEyeOff = () => <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" /><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" /><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" /><line x1="2" x2="22" y1="2" y2="22" /></svg>;
const IconGoogle = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" /><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" /><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" /><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" /></svg>;
const IconGitHub = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg"><path d="M12 0C5.374 0 0 5.373 0 12c0 5.302 3.438 9.8 8.207 11.387.6.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23A11.509 11.509 0 0112 5.803c1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576C20.566 21.797 24 17.3 24 12c0-6.627-5.373-12-12-12z" /></svg>;
const IconFacebook = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="#1877F2" xmlns="http://www.w3.org/2000/svg"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.469h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.469h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" /></svg>;

// ── Ambient Background Orbs ────────────────────────────────────────────────────

function AmbientOrbs() {
    return (
        <div style={{ position: "absolute", inset: 0, zIndex: 0, overflow: "hidden", pointerEvents: "none" }}>
            <div style={{ position: "absolute", inset: 0, opacity: 0.15, mixBlendMode: "overlay", backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")` }} />
            <motion.div animate={{ rotate: 360, scale: [1, 1.1, 1], x: [0, 30, 0] }} transition={{ duration: 25, repeat: Infinity, ease: "linear" }} style={{ position: "absolute", top: "-10%", left: "-10%", width: "60%", height: "60%", background: themeColors.primary, borderRadius: "50%", filter: "blur(120px)", opacity: 0.3 }} />
            <motion.div animate={{ rotate: -360, scale: [1, 1.2, 1], y: [0, -40, 0] }} transition={{ duration: 30, repeat: Infinity, ease: "linear" }} style={{ position: "absolute", bottom: "-10%", right: "-10%", width: "70%", height: "70%", background: themeColors.secondary, borderRadius: "50%", filter: "blur(140px)", opacity: 0.25 }} />
            <motion.div animate={{ scale: [0.8, 1.2, 0.8], x: [0, -50, 0] }} transition={{ duration: 20, repeat: Infinity, ease: "easeInOut" }} style={{ position: "absolute", top: "30%", right: "10%", width: "40%", height: "40%", background: themeColors.primary, borderRadius: "50%", filter: "blur(100px)", opacity: 0.2 }} />
        </div>
    );
}

// ── Reusable Input Field ───────────────────────────────────────────────────────

const InputField = ({ icon, type, placeholder, value, onChange, showToggle = false, disabled = false, autoComplete }) => {
    const [isFocused, setIsFocused] = useState(false);
    const [revealed, setRevealed] = useState(false);
    const effectiveType = showToggle && type === "password" ? (revealed ? "text" : "password") : type;

    return (
        <div style={{ position: "relative", width: "100%", marginBottom: 16 }}>
            <div style={{ position: "absolute", left: 16, top: "50%", transform: "translateY(-50%)", color: isFocused ? themeColors.primary : "#a1a1aa", transition: "color 0.2s ease", display: "flex", pointerEvents: "none" }}>
                {icon}
            </div>
            <input
                type={effectiveType}
                required
                disabled={disabled}
                autoComplete={autoComplete}
                placeholder={placeholder}
                value={value}
                onChange={onChange}
                onFocus={() => setIsFocused(true)}
                onBlur={() => setIsFocused(false)}
                style={{
                    width: "100%",
                    padding: showToggle ? "16px 46px 16px 46px" : "16px 16px 16px 46px",
                    borderRadius: 14,
                    border: `1px solid ${isFocused ? themeColors.primary : "#e5e5e5"}`,
                    background: isFocused ? "#ffffff" : "#fafafa",
                    color: "#09090b",
                    fontSize: "16px",
                    outline: "none",
                    boxSizing: "border-box",
                    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Inter', sans-serif",
                    transition: "all 0.2s cubic-bezier(0.16, 1, 0.3, 1)",
                    boxShadow: isFocused ? "0 0 0 4px rgba(124, 58, 237, 0.12)" : "none",
                    WebkitAppearance: "none",
                    opacity: disabled ? 0.65 : 1,
                }}
            />
            {showToggle && (
                <button
                    type="button"
                    onClick={() => setRevealed((p) => !p)}
                    aria-label={revealed ? "Hide password" : "Show password"}
                    style={{
                        position: "absolute",
                        right: 12,
                        top: "50%",
                        transform: "translateY(-50%)",
                        background: "none",
                        border: "none",
                        color: "#71717a",
                        cursor: "pointer",
                        padding: 6,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                    }}
                >
                    {revealed ? <IconEyeOff /> : <IconEye />}
                </button>
            )}
        </div>
    );
};

// ── 6-Digit OTP Code Input ─────────────────────────────────────────────────────

const OtpCodeInput = ({ value, onChange, disabled = false }) => {
    const inputRefs = useRef([]);
    const digits = Array.from({ length: 6 }, (_, i) => value[i] || "");

    const updateDigits = (nextArr) => {
        onChange(nextArr.join("").slice(0, 6));
    };

    const handleChange = (index, rawVal) => {
        const cleaned = rawVal.replace(/\D/g, "");
        if (!cleaned) {
            const next = [...digits];
            next[index] = "";
            updateDigits(next);
            return;
        }
        const next = [...digits];
        let cursor = index;
        for (let i = 0; i < cleaned.length && cursor < 6; i++) {
            next[cursor] = cleaned[i];
            cursor += 1;
        }
        updateDigits(next);
        const focusTarget = Math.min(5, cursor);
        inputRefs.current[focusTarget]?.focus();
    };

    const handleKeyDown = (index, e) => {
        if (e.key === "Backspace") {
            if (digits[index]) {
                const next = [...digits];
                next[index] = "";
                updateDigits(next);
            } else if (index > 0) {
                const next = [...digits];
                next[index - 1] = "";
                updateDigits(next);
                inputRefs.current[index - 1]?.focus();
            }
        } else if (e.key === "ArrowLeft" && index > 0) {
            e.preventDefault();
            inputRefs.current[index - 1]?.focus();
        } else if (e.key === "ArrowRight" && index < 5) {
            e.preventDefault();
            inputRefs.current[index + 1]?.focus();
        }
    };

    const handlePaste = (e) => {
        const pasted = (e.clipboardData?.getData("text") || "").replace(/\D/g, "").slice(0, 6);
        if (!pasted) return;
        e.preventDefault();
        onChange(pasted);
        const focusIdx = Math.min(5, pasted.length);
        inputRefs.current[focusIdx]?.focus();
    };

    return (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(6, minmax(0, 1fr))", gap: 8, marginBottom: 18 }}>
            {digits.map((digit, idx) => (
                <input
                    key={idx}
                    ref={(el) => { inputRefs.current[idx] = el; }}
                    type="text"
                    inputMode="numeric"
                    autoComplete={idx === 0 ? "one-time-code" : "off"}
                    maxLength={6}
                    disabled={disabled}
                    aria-label={`Digit ${idx + 1} of 6`}
                    value={digit}
                    onChange={(e) => handleChange(idx, e.target.value)}
                    onKeyDown={(e) => handleKeyDown(idx, e)}
                    onPaste={handlePaste}
                    onFocus={(e) => e.target.select()}
                    style={{
                        width: "100%",
                        height: 52,
                        textAlign: "center",
                        fontSize: 20,
                        fontWeight: 700,
                        fontVariantNumeric: "tabular-nums",
                        borderRadius: 12,
                        border: `1.5px solid ${digit ? themeColors.primary : "#e4e4e7"}`,
                        background: digit ? "#ffffff" : "#fafafa",
                        color: "#09090b",
                        outline: "none",
                        transition: "border-color 0.2s ease, box-shadow 0.2s ease, background 0.2s ease",
                    }}
                />
            ))}
        </div>
    );
};

// ── Inline Status Banner ───────────────────────────────────────────────────────

const StatusBanner = ({ banner }) => {
    if (!banner?.text) return null;
    const paletteMap = {
        error: { bg: "rgba(244, 63, 94, 0.08)", border: "rgba(244, 63, 94, 0.24)", color: "#be123c" },
        success: { bg: "rgba(16, 185, 129, 0.09)", border: "rgba(16, 185, 129, 0.28)", color: "#047857" },
        info: { bg: "rgba(124, 58, 237, 0.07)", border: "rgba(124, 58, 237, 0.22)", color: "#5b21b6" },
    };
    const style = paletteMap[banner.type] || paletteMap.info;

    return (
        <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: customEase }}
            role="status"
            style={{
                padding: "11px 14px",
                borderRadius: 12,
                background: style.bg,
                border: `1px solid ${style.border}`,
                color: style.color,
                fontSize: 13.5,
                lineHeight: 1.45,
                fontWeight: 500,
                marginBottom: 16,
            }}
        >
            {banner.text}
        </motion.div>
    );
};

// ── Social OAuth Button ────────────────────────────────────────────────────────

const SocialButton = ({ icon, ariaLabel, onClick }) => (
    <motion.button
        type="button"
        title={ariaLabel}
        aria-label={ariaLabel}
        className="voxa-liquid-btn voxa-liquid-glass-light"
        whileTap={{ scale: 0.98 }}
        onClick={onClick}
        style={{
            flex: 1, aspectRatio: "1 / 1", maxWidth: "70px", borderRadius: 16,
            display: "flex", alignItems: "center", justifyContent: "center",
            cursor: "pointer", outline: "none", padding: 0,
        }}
    >
        <div style={{ transform: "scale(1.25)", display: "flex" }}>{icon}</div>
    </motion.button>
);

// ── Main Auth Page Component ───────────────────────────────────────────────────

export default function AuthPage({ onBack, onAuthSuccess, initialMode = "login", authIntent = null, onClearAuthIntent }) {
    const initialView = authIntent?.mode === "verify" || authIntent?.mode === "reset"
        ? authIntent.mode
        : (initialMode === "signup" ? "signup" : "login");

    const [view, setView] = useState(initialView);
    const [currentSlide, setCurrentSlide] = useState(0);
    const [isLoading, setIsLoading] = useState(false);
    const [isVerifyingLink, setIsVerifyingLink] = useState(
        Boolean(authIntent?.mode === "verify" && authIntent?.token && authIntent?.email)
    );

    const [name, setName] = useState("");
    const [email, setEmail] = useState(authIntent?.email || "");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [otpCode, setOtpCode] = useState("");
    const [resetToken, setResetToken] = useState(authIntent?.mode === "reset" ? (authIntent?.token || "") : "");
    const [cooldown, setCooldown] = useState(0);
    const [banner, setBanner] = useState(() => {
        if (authIntent?.mode === "reset" && authIntent?.token) {
            return { type: "info", text: "Verified reset link detected. Choose a new password below." };
        }
        return null;
    });

    const onAuthSuccessRef = useRef(onAuthSuccess);
    useEffect(() => {
        onAuthSuccessRef.current = onAuthSuccess;
    });

    // Auto-advance the marketing carousel
    useEffect(() => {
        const timer = setInterval(() => {
            setCurrentSlide(prev => (prev + 1) % SLIDES.length);
        }, 4000);
        return () => clearInterval(timer);
    }, []);

    // Cooldown countdown for resending verification / reset codes
    useEffect(() => {
        if (cooldown <= 0) return undefined;
        const timer = setInterval(() => {
            setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
        }, 1000);
        return () => clearInterval(timer);
    }, [cooldown]);

    // Handle OAuth hash-fragment login redirects on mount
    useEffect(() => {
        let params = null;

        if (window.location.hash && window.location.hash.length > 1) {
            params = new URLSearchParams(window.location.hash.substring(1));
        }

        if (!params?.get('token') && window.location.search) {
            params = new URLSearchParams(window.location.search);
        }

        if (!params) return;

        const token = params.get('token');
        const userB64 = params.get('user');

        if (!token || !userB64) return;

        window.history.replaceState(null, '', window.location.pathname);

        try {
            const decoded = decodeURIComponent(userB64).replace(/-/g, '+').replace(/_/g, '/');
            const binStr = atob(decoded);
            const bytes = Uint8Array.from(binStr, (c) => c.charCodeAt(0));
            const userJson = new TextDecoder().decode(bytes);
            const userObj = JSON.parse(userJson);

            if (!userObj?._id || !userObj?.name) {
                console.error('OAuth callback: decoded user object is missing required fields', userObj);
                return;
            }

            try { localStorage.setItem('voxa_token', token); } catch { /* Private mode */ }
            try { localStorage.setItem('voxa_user', JSON.stringify(userObj)); } catch { /* Private mode */ }

            onAuthSuccessRef.current(userObj);
        } catch (err) {
            console.error('OAuth callback parse error:', err.message);
        }
    }, []);

    // Auto-verify magic link if user landed from #verify-email=...&email=...
    const autoVerifyFiredRef = useRef(false);
    useEffect(() => {
        if (view !== "verify" || authIntent?.mode !== "verify" || !authIntent?.token || !authIntent?.email) {
            return;
        }
        if (autoVerifyFiredRef.current) return;
        autoVerifyFiredRef.current = true;

        const verifyViaLink = async () => {
            setIsVerifyingLink(true);
            setBanner({ type: "info", text: "Verifying your email link…" });
            try {
                const res = await fetch(`${API_BASE}/verify-email`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ email: authIntent.email, token: authIntent.token }),
                });
                let data = {};
                try { data = await res.json(); } catch { /* non-JSON */ }

                if (res.ok && data.token) {
                    const userObj = { _id: data._id, name: data.name, email: data.email };
                    try { localStorage.setItem('voxa_token', data.token); } catch { /* Private mode */ }
                    try { localStorage.setItem('voxa_user', JSON.stringify(userObj)); } catch { /* Private mode */ }
                    setBanner({ type: "success", text: data.message || "Email verified! Signing you in…" });
                    onAuthSuccessRef.current(userObj);
                } else {
                    setBanner({ type: "error", text: data.message || "Verification link expired or invalid. Request a new code below." });
                    setIsVerifyingLink(false);
                    onClearAuthIntent?.();
                }
            } catch {
                setBanner({ type: "error", text: "Could not reach the server. Please enter your 6-digit code or try again." });
                setIsVerifyingLink(false);
                onClearAuthIntent?.();
            }
        };

        verifyViaLink();
    }, [view, authIntent, onClearAuthIntent]);

    const switchView = (nextView, nextBanner = null) => {
        setView(nextView);
        setBanner(nextBanner);
        if (nextView === "login" || nextView === "signup") {
            setOtpCode("");
            setConfirmPassword("");
            setResetToken("");
            onClearAuthIntent?.();
        }
    };

    const persistAndCompleteAuth = (data) => {
        const userObj = { _id: data._id, name: data.name, email: data.email };
        try { localStorage.setItem('voxa_token', data.token); } catch { /* Private mode */ }
        try { localStorage.setItem('voxa_user', JSON.stringify(userObj)); } catch { /* Private mode */ }
        onAuthSuccess(userObj);
    };

    // ── Login / Register Submit ────────────────────────────────────────────────

    const handleAuthSubmit = async (e) => {
        e.preventDefault();
        setBanner(null);

        const isLoginView = view === "login";
        if (!isLoginView && !name.trim()) {
            setBanner({ type: "error", text: "Please enter your full name." });
            return;
        }
        if (password.length < 6) {
            setBanner({ type: "error", text: "Password must be at least 6 characters." });
            return;
        }
        if (password.length > 72) {
            setBanner({ type: "error", text: "Password is too long. Please use fewer than 72 characters." });
            return;
        }

        setIsLoading(true);
        try {
            const endpoint = isLoginView ? `${API_BASE}/login` : `${API_BASE}/register`;
            const payload = isLoginView
                ? { email: email.trim(), password }
                : { name: name.trim(), email: email.trim(), password };

            const response = await fetch(endpoint, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });

            let data = {};
            try { data = await response.json(); } catch { /* non-JSON */ }

            if (response.ok) {
                if (data.requiresVerification) {
                    setEmail(data.email || email.trim().toLowerCase());
                    setOtpCode("");
                    setCooldown(60);
                    setView("verify");
                    setBanner({
                        type: "success",
                        text: data.message || "Check your email for the 6-digit verification code or link.",
                    });
                } else if (data.token) {
                    persistAndCompleteAuth(data);
                }
            } else if (response.status === 403 && data.code === "EMAIL_NOT_VERIFIED") {
                setEmail(data.email || email.trim().toLowerCase());
                setOtpCode("");
                setView("verify");
                setBanner({
                    type: "info",
                    text: "Your email is not verified yet. Enter your 6-digit code or tap Resend code.",
                });
            } else {
                setBanner({ type: "error", text: data.message || "Authentication failed." });
            }
        } catch (error) {
            console.error("Auth error:", error);
            setBanner({ type: "error", text: "Could not connect to the backend server. Please try again shortly." });
        } finally {
            setIsLoading(false);
        }
    };

    // ── Email Verification (OTP) ───────────────────────────────────────────────

    const handleVerifyOtp = async (e) => {
        e.preventDefault();
        setBanner(null);

        if (otpCode.length !== 6) {
            setBanner({ type: "error", text: "Please enter the full 6-digit verification code." });
            return;
        }

        setIsLoading(true);
        try {
            const res = await fetch(`${API_BASE}/verify-email`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: email.trim(), code: otpCode }),
            });
            let data = {};
            try { data = await res.json(); } catch { /* non-JSON */ }

            if (res.ok && data.token) {
                persistAndCompleteAuth(data);
            } else {
                setBanner({ type: "error", text: data.message || "Verification failed. Please check the code." });
            }
        } catch {
            setBanner({ type: "error", text: "Could not connect to the backend server." });
        } finally {
            setIsLoading(false);
        }
    };

    const handleResendVerification = async () => {
        if (cooldown > 0 || isLoading) return;
        setBanner(null);
        setIsLoading(true);
        try {
            const res = await fetch(`${API_BASE}/resend-verification`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: email.trim() }),
            });
            let data = {};
            try { data = await res.json(); } catch { /* non-JSON */ }

            if (res.ok) {
                setCooldown(60);
                setOtpCode("");
                setBanner({ type: "success", text: data.message || "A fresh 6-digit code has been sent to your email." });
            } else {
                if (data.retryAfterSeconds) setCooldown(data.retryAfterSeconds);
                setBanner({ type: "error", text: data.message || "Could not resend verification email." });
            }
        } catch {
            setBanner({ type: "error", text: "Could not connect to the backend server." });
        } finally {
            setIsLoading(false);
        }
    };

    // ── Forgot / Reset Password ────────────────────────────────────────────────

    const handleForgotSubmit = async (e) => {
        e.preventDefault();
        setBanner(null);

        if (!email.trim()) {
            setBanner({ type: "error", text: "Please enter your account email address." });
            return;
        }

        setIsLoading(true);
        try {
            const res = await fetch(`${API_BASE}/forgot-password`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: email.trim() }),
            });
            let data = {};
            try { data = await res.json(); } catch { /* non-JSON */ }

            if (res.ok) {
                setResetToken("");
                setOtpCode("");
                setPassword("");
                setConfirmPassword("");
                setCooldown(60);
                setView("reset");
                setBanner({
                    type: "info",
                    text: data.message || "Check your email for a 6-digit reset code or link.",
                });
            } else {
                setBanner({ type: "error", text: data.message || "Could not process reset request." });
            }
        } catch {
            setBanner({ type: "error", text: "Could not connect to the backend server." });
        } finally {
            setIsLoading(false);
        }
    };

    const handleResendResetCode = async () => {
        if (cooldown > 0 || isLoading) return;
        setBanner(null);
        setIsLoading(true);
        try {
            const res = await fetch(`${API_BASE}/forgot-password`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: email.trim() }),
            });
            let data = {};
            try { data = await res.json(); } catch { /* non-JSON */ }

            if (res.ok) {
                setCooldown(60);
                setOtpCode("");
                setBanner({ type: "success", text: data.message || "A new reset code and link have been sent." });
            } else {
                setBanner({ type: "error", text: data.message || "Please wait before requesting again." });
            }
        } catch {
            setBanner({ type: "error", text: "Could not connect to the backend server." });
        } finally {
            setIsLoading(false);
        }
    };

    const handleResetPasswordSubmit = async (e) => {
        e.preventDefault();
        setBanner(null);

        if (!resetToken && otpCode.length !== 6) {
            setBanner({ type: "error", text: "Please enter the 6-digit reset code sent to your email." });
            return;
        }
        if (password.length < 6 || password.length > 72) {
            setBanner({ type: "error", text: "New password must be between 6 and 72 characters." });
            return;
        }
        if (password !== confirmPassword) {
            setBanner({ type: "error", text: "Passwords do not match. Please re-enter them." });
            return;
        }

        setIsLoading(true);
        try {
            const payload = resetToken
                ? { email: email.trim(), token: resetToken, password }
                : { email: email.trim(), code: otpCode, password };

            const res = await fetch(`${API_BASE}/reset-password`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });
            let data = {};
            try { data = await res.json(); } catch { /* non-JSON */ }

            if (res.ok) {
                setPassword("");
                setConfirmPassword("");
                setOtpCode("");
                setResetToken("");
                onClearAuthIntent?.();
                setView("login");
                setBanner({
                    type: "success",
                    text: data.message || "Password updated successfully! Sign in with your new password.",
                });
            } else {
                setBanner({ type: "error", text: data.message || "Could not reset password." });
            }
        } catch {
            setBanner({ type: "error", text: "Could not connect to the backend server." });
        } finally {
            setIsLoading(false);
        }
    };

    // ── OAuth Redirect Triggers ────────────────────────────────────────────────

    const handleGoogleLogin = () => { window.location.href = `${API_BASE}/google`; };
    const handleGitHubLogin = () => { window.location.href = `${API_BASE}/github`; };
    const handleFacebookLogin = () => { window.location.href = `${API_BASE}/facebook`; };

    // ── Heading Copy per View ──────────────────────────────────────────────────

    const headingMeta = {
        login: { title: "Welcome back", subtitle: "Please enter your details to sign in." },
        signup: { title: "Create an account", subtitle: "Start building with Voxa today." },
        verify: {
            title: "Verify your email",
            subtitle: email ? `Enter the 6-digit code sent to ${email}` : "Enter your 6-digit verification code.",
        },
        forgot: {
            title: "Forgot password?",
            subtitle: "Enter your email and we'll send a 6-digit code and reset link.",
        },
        reset: {
            title: "Set new password",
            subtitle: resetToken
                ? `Choose a strong password for ${email || "your account"}.`
                : `Enter the 6-digit code sent to ${email || "your email"} and your new password.`,
        },
    }[view];

    return (
        <div style={{ display: "flex", minHeight: "100dvh", fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Inter', sans-serif", backgroundColor: "#ffffff" }}>
            <style>{`
                html, body { margin: 0; padding: 0; background: #ffffff; overscroll-behavior-y: none; }
                * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
                .mobile-logo { display: none; }
                .split-right { overflow-y: auto; }
                @media (max-width: 900px) {
                    .split-left  { display: none !important; }
                    .split-right { width: 100% !important; flex: none !important; padding: 24px !important; justify-content: flex-start !important; padding-top: max(10vh, 40px) !important; }
                    .mobile-logo { display: flex !important; align-items: center; gap: 10px; margin-bottom: 40px; justify-content: center; }
                    .back-btn    { top: 16px !important; right: 16px !important; padding: 8px 14px !important; }
                }
            `}</style>

            {/* ── LEFT PANEL — Marketing carousel ─────────────────────────────── */}
            <div className="split-left" style={{ flex: 1, position: "relative", backgroundColor: themeColors.bgDark, overflow: "hidden", display: "flex", flexDirection: "column", padding: "60px", color: "#ffffff" }}>
                <AmbientOrbs />

                <div style={{ position: "relative", zIndex: 10, display: "flex", alignItems: "center", gap: 12 }}>
                    <VoxaLogo size={32} isDark={true} />
                    <span style={{ fontSize: 22, fontWeight: 700, letterSpacing: "-0.02em", color: "#fff" }}>Voxa AI</span>
                </div>

                <div style={{ flex: 1, position: "relative", zIndex: 10, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "flex-start", paddingRight: "40px" }}>
                    <AnimatePresence mode="wait">
                        <motion.div
                            key={currentSlide}
                            initial={{ opacity: 0, y: 20, filter: "blur(4px)" }}
                            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                            exit={{ opacity: 0, y: -20, filter: "blur(4px)" }}
                            transition={{ duration: 0.5, ease: customEase }}
                            style={{ minHeight: "160px" }}
                        >
                            <h1 style={{ fontSize: "clamp(40px, 4.5vw, 56px)", fontWeight: 800, letterSpacing: "-0.03em", lineHeight: 1.1, margin: "0 0 20px 0", maxWidth: 500, color: "#fff" }}>
                                {SLIDES[currentSlide].title.includes(',') ? (
                                    <>
                                        {SLIDES[currentSlide].title.split(',')[0]},
                                        <br />
                                        <span style={{ background: themeColors.gradient, WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>
                                            {SLIDES[currentSlide].title.split(',')[1]}
                                        </span>
                                    </>
                                ) : (
                                    <span style={{ background: themeColors.gradient, WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>
                                        {SLIDES[currentSlide].title}
                                    </span>
                                )}
                            </h1>
                            <p style={{ fontSize: 18, color: "rgba(255,255,255,0.7)", lineHeight: 1.6, maxWidth: 450, margin: 0 }}>
                                {SLIDES[currentSlide].desc}
                            </p>
                        </motion.div>
                    </AnimatePresence>

                    <div style={{ display: "flex", gap: 12, marginTop: 40 }}>
                        {SLIDES.map((_, idx) => (
                            <button
                                key={idx}
                                type="button"
                                aria-label={`Slide ${idx + 1}`}
                                onClick={() => setCurrentSlide(idx)}
                                style={{
                                    width: currentSlide === idx ? 32 : 8,
                                    height: 8, borderRadius: 4,
                                    background: currentSlide === idx ? themeColors.primary : "rgba(255,255,255,0.2)",
                                    border: "none", cursor: "pointer", padding: 0,
                                    transition: "all 0.4s cubic-bezier(0.16, 1, 0.3, 1)", outline: "none",
                                }}
                            />
                        ))}
                    </div>
                </div>
            </div>

            {/* ── RIGHT PANEL — Auth forms ────────────────────────────────────── */}
            <div className="split-right" style={{ flex: 1, position: "relative", backgroundColor: "#ffffff", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", padding: "40px" }}>

                <motion.button
                    type="button"
                    className="back-btn voxa-liquid-btn voxa-liquid-glass-light"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: 0.2 }}
                    onClick={onBack}
                    style={{ position: "absolute", top: 40, right: 40, display: "flex", alignItems: "center", gap: 8, cursor: "pointer", zIndex: 10, fontSize: 14, fontWeight: 500, outline: "none", padding: "10px 16px", borderRadius: 999 }}
                    whileTap={{ scale: 0.98 }}
                >
                    <IconArrowLeft /> Back to home
                </motion.button>

                <motion.div
                    layout
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.5, ease: customEase }}
                    style={{ width: "100%", maxWidth: 400, paddingTop: "40px", paddingBottom: "40px" }}
                >
                    <div className="mobile-logo">
                        <VoxaLogo size={28} isDark={false} />
                        <span style={{ fontSize: 20, fontWeight: 700, letterSpacing: "-0.02em", color: "#09090b" }}>Voxa AI</span>
                    </div>

                    <motion.div layout style={{ marginBottom: 24 }}>
                        <h2 style={{ fontSize: "clamp(26px, 4vw, 32px)", fontWeight: 700, color: "#09090b", margin: "0 0 8px 0", letterSpacing: "-0.03em" }}>
                            {headingMeta.title}
                        </h2>
                        <p style={{ fontSize: 15, color: "#71717a", margin: 0, lineHeight: 1.5, wordBreak: "break-word" }}>
                            {headingMeta.subtitle}
                        </p>
                    </motion.div>

                    <AnimatePresence mode="wait">
                        {banner && <StatusBanner key={banner.text} banner={banner} />}
                    </AnimatePresence>

                    {(view === "login" || view === "signup") && (
                        <>
                            <form onSubmit={handleAuthSubmit} style={{ display: "flex", flexDirection: "column" }}>
                                <AnimatePresence mode="popLayout">
                                    {view === "signup" && (
                                        <motion.div
                                            key="name-input"
                                            initial={{ opacity: 0, height: 0, filter: "blur(4px)" }}
                                            animate={{ opacity: 1, height: "auto", filter: "blur(0px)" }}
                                            exit={{ opacity: 0, height: 0, filter: "blur(4px)" }}
                                            transition={{ duration: 0.3, ease: customEase }}
                                            style={{ overflow: "hidden" }}
                                        >
                                            <InputField
                                                icon={<IconUser />}
                                                type="text"
                                                autoComplete="name"
                                                placeholder="Full Name"
                                                value={name}
                                                onChange={e => setName(e.target.value)}
                                            />
                                        </motion.div>
                                    )}
                                </AnimatePresence>

                                <motion.div layout>
                                    <InputField
                                        icon={<IconMail />}
                                        type="email"
                                        autoComplete="email"
                                        placeholder="Email Address"
                                        value={email}
                                        onChange={e => setEmail(e.target.value)}
                                    />
                                </motion.div>

                                <motion.div layout>
                                    <InputField
                                        icon={<IconLock />}
                                        type="password"
                                        autoComplete={view === "login" ? "current-password" : "new-password"}
                                        placeholder="Password"
                                        value={password}
                                        onChange={e => setPassword(e.target.value)}
                                        showToggle={true}
                                    />
                                </motion.div>

                                {view === "login" && (
                                    <motion.div layout style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 2, marginBottom: 8 }}>
                                        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, color: "#71717a", cursor: "pointer", userSelect: "none" }}>
                                            <input type="checkbox" style={{ accentColor: themeColors.primary, width: 16, height: 16, cursor: "pointer" }} />
                                            Remember me
                                        </label>
                                        <button
                                            type="button"
                                            onClick={() => switchView("forgot")}
                                            style={{ background: "none", border: "none", padding: 0, fontSize: 14, color: themeColors.primary, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}
                                        >
                                            Forgot password?
                                        </button>
                                    </motion.div>
                                )}

                                <motion.button
                                    layout
                                    type="submit"
                                    disabled={isLoading}
                                    className="voxa-liquid-btn voxa-liquid-glass-accent"
                                    whileTap={{ scale: isLoading ? 1 : 0.98 }}
                                    style={{
                                        padding: "16px", borderRadius: 14, fontSize: 16, fontWeight: 600,
                                        cursor: isLoading ? "not-allowed" : "pointer", marginTop: 14,
                                        opacity: isLoading ? 0.7 : 1,
                                        outline: "none",
                                    }}
                                >
                                    {isLoading ? "Authenticating..." : (view === "login" ? "Sign In" : "Create Account")}
                                </motion.button>
                            </form>

                            <div style={{ display: "flex", alignItems: "center", margin: "24px 0" }}>
                                <div style={{ flex: 1, height: 1, backgroundColor: "#f4f4f5" }} />
                                <span style={{ padding: "0 12px", fontSize: 13, color: "#a1a1aa", fontWeight: 500 }}>Or continue with</span>
                                <div style={{ flex: 1, height: 1, backgroundColor: "#f4f4f5" }} />
                            </div>

                            <motion.div layout style={{ display: "flex", flexDirection: "row", justifyContent: "center", gap: "16px", width: "100%" }}>
                                <SocialButton icon={<IconGoogle />} ariaLabel="Continue with Google" onClick={handleGoogleLogin} />
                                <SocialButton icon={<IconGitHub />} ariaLabel="Continue with GitHub" onClick={handleGitHubLogin} />
                                <SocialButton icon={<IconFacebook />} ariaLabel="Continue with Facebook" onClick={handleFacebookLogin} />
                            </motion.div>

                            <motion.div layout style={{ marginTop: 24, textAlign: "center", fontSize: 14, color: "#71717a" }}>
                                {view === "login" ? "Don't have an account? " : "Already have an account? "}
                                <button
                                    type="button"
                                    onClick={() => switchView(view === "login" ? "signup" : "login")}
                                    style={{ background: "none", border: "none", color: "#09090b", fontWeight: 700, cursor: "pointer", padding: 0, fontFamily: "inherit", fontSize: 14, textDecoration: "underline", textDecorationColor: "transparent", transition: "text-decoration-color 0.2s" }}
                                    onMouseEnter={e => e.target.style.textDecorationColor = "#09090b"}
                                    onMouseLeave={e => e.target.style.textDecorationColor = "transparent"}
                                >
                                    {view === "login" ? "Sign up" : "Log in"}
                                </button>
                            </motion.div>
                        </>
                    )}

                    {view === "verify" && (
                        <form onSubmit={handleVerifyOtp} style={{ display: "flex", flexDirection: "column" }}>
                            {isVerifyingLink ? (
                                <div style={{ padding: "24px 0", textAlign: "center", color: "#52525b", fontSize: 14 }}>
                                    Confirming your verification link…
                                </div>
                            ) : (
                                <>
                                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12, color: "#52525b", fontSize: 13.5, fontWeight: 600 }}>
                                        <IconShieldCheck />
                                        <span>6-Digit Verification Code</span>
                                    </div>
                                    <OtpCodeInput value={otpCode} onChange={setOtpCode} disabled={isLoading} />
                                    <motion.button
                                        type="submit"
                                        disabled={isLoading || otpCode.length !== 6}
                                        className="voxa-liquid-btn voxa-liquid-glass-accent"
                                        whileTap={{ scale: isLoading ? 1 : 0.98 }}
                                        style={{
                                            padding: "16px", borderRadius: 14, fontSize: 16, fontWeight: 600,
                                            cursor: (isLoading || otpCode.length !== 6) ? "not-allowed" : "pointer",
                                            opacity: (isLoading || otpCode.length !== 6) ? 0.65 : 1,
                                            outline: "none",
                                        }}
                                    >
                                        {isLoading ? "Verifying..." : "Verify Email"}
                                    </motion.button>

                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 18, fontSize: 14 }}>
                                        <button
                                            type="button"
                                            disabled={cooldown > 0 || isLoading}
                                            onClick={handleResendVerification}
                                            style={{
                                                background: "none",
                                                border: "none",
                                                padding: 0,
                                                fontFamily: "inherit",
                                                fontSize: 14,
                                                fontWeight: 600,
                                                color: cooldown > 0 ? "#a1a1aa" : themeColors.primary,
                                                cursor: (cooldown > 0 || isLoading) ? "not-allowed" : "pointer",
                                            }}
                                        >
                                            {cooldown > 0 ? `Resend code (${cooldown}s)` : "Resend code"}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => switchView("login")}
                                            style={{
                                                background: "none",
                                                border: "none",
                                                padding: 0,
                                                fontFamily: "inherit",
                                                fontSize: 14,
                                                fontWeight: 600,
                                                color: "#09090b",
                                                cursor: "pointer",
                                            }}
                                        >
                                            Back to sign in
                                        </button>
                                    </div>
                                </>
                            )}
                        </form>
                    )}

                    {view === "forgot" && (
                        <form onSubmit={handleForgotSubmit} style={{ display: "flex", flexDirection: "column" }}>
                            <InputField
                                icon={<IconMail />}
                                type="email"
                                autoComplete="email"
                                placeholder="Account Email Address"
                                value={email}
                                onChange={e => setEmail(e.target.value)}
                            />
                            <motion.button
                                type="submit"
                                disabled={isLoading}
                                className="voxa-liquid-btn voxa-liquid-glass-accent"
                                whileTap={{ scale: isLoading ? 1 : 0.98 }}
                                style={{
                                    padding: "16px", borderRadius: 14, fontSize: 16, fontWeight: 600,
                                    cursor: isLoading ? "not-allowed" : "pointer", marginTop: 6,
                                    opacity: isLoading ? 0.7 : 1,
                                    outline: "none",
                                }}
                            >
                                {isLoading ? "Sending..." : "Send Reset Code"}
                            </motion.button>
                            <div style={{ marginTop: 22, textAlign: "center" }}>
                                <button
                                    type="button"
                                    onClick={() => switchView("login")}
                                    style={{
                                        background: "none",
                                        border: "none",
                                        padding: 0,
                                        fontFamily: "inherit",
                                        fontSize: 14,
                                        fontWeight: 600,
                                        color: "#09090b",
                                        cursor: "pointer",
                                    }}
                                >
                                    Back to sign in
                                </button>
                            </div>
                        </form>
                    )}

                    {view === "reset" && (
                        <form onSubmit={handleResetPasswordSubmit} style={{ display: "flex", flexDirection: "column" }}>
                            {!resetToken && (
                                <>
                                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12, color: "#52525b", fontSize: 13.5, fontWeight: 600 }}>
                                        <IconShieldCheck />
                                        <span>6-Digit Reset Code</span>
                                    </div>
                                    <OtpCodeInput value={otpCode} onChange={setOtpCode} disabled={isLoading} />
                                </>
                            )}
                            <InputField
                                icon={<IconLock />}
                                type="password"
                                autoComplete="new-password"
                                placeholder="New Password"
                                value={password}
                                onChange={e => setPassword(e.target.value)}
                                showToggle={true}
                            />
                            <InputField
                                icon={<IconLock />}
                                type="password"
                                autoComplete="new-password"
                                placeholder="Confirm New Password"
                                value={confirmPassword}
                                onChange={e => setConfirmPassword(e.target.value)}
                                showToggle={true}
                            />
                            <motion.button
                                type="submit"
                                disabled={isLoading}
                                className="voxa-liquid-btn voxa-liquid-glass-accent"
                                whileTap={{ scale: isLoading ? 1 : 0.98 }}
                                style={{
                                    padding: "16px", borderRadius: 14, fontSize: 16, fontWeight: 600,
                                    cursor: isLoading ? "not-allowed" : "pointer", marginTop: 6,
                                    opacity: isLoading ? 0.7 : 1,
                                    outline: "none",
                                }}
                            >
                                {isLoading ? "Updating..." : "Update Password"}
                            </motion.button>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 18, fontSize: 14 }}>
                                {resetToken ? (
                                    <button
                                        type="button"
                                        onClick={() => { setResetToken(""); setBanner(null); }}
                                        style={{
                                            background: "none",
                                            border: "none",
                                            padding: 0,
                                            fontFamily: "inherit",
                                            fontSize: 14,
                                            fontWeight: 600,
                                            color: themeColors.primary,
                                            cursor: "pointer",
                                        }}
                                    >
                                        Use 6-digit code instead
                                    </button>
                                ) : (
                                    <button
                                        type="button"
                                        disabled={cooldown > 0 || isLoading}
                                        onClick={handleResendResetCode}
                                        style={{
                                            background: "none",
                                            border: "none",
                                            padding: 0,
                                            fontFamily: "inherit",
                                            fontSize: 14,
                                            fontWeight: 600,
                                            color: cooldown > 0 ? "#a1a1aa" : themeColors.primary,
                                            cursor: (cooldown > 0 || isLoading) ? "not-allowed" : "pointer",
                                        }}
                                    >
                                        {cooldown > 0 ? `Resend code (${cooldown}s)` : "Resend code"}
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => switchView("login")}
                                    style={{
                                        background: "none",
                                        border: "none",
                                        padding: 0,
                                        fontFamily: "inherit",
                                        fontSize: 14,
                                        fontWeight: 600,
                                        color: "#09090b",
                                        cursor: "pointer",
                                    }}
                                >
                                    Back to sign in
                                </button>
                            </div>
                        </form>
                    )}
                </motion.div>
            </div>
        </div>
    );
}
