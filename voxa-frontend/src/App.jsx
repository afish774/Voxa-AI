import { useState, useEffect, useRef, useCallback, useMemo, lazy, Suspense } from "react";
import { motion, AnimatePresence, useMotionValue } from "framer-motion";

import { PHASES, THEMES } from "./config/constants";
import { streamChatResponse, transcribeAudio, deleteMemoryById, fetchDueReminders, completeReminder, extractDocument } from "./services/apiStream";
import { playListenStartCue, playReplyReadyCue, playCallEndCue, playPreCloseWarningCue, playReminderAlertCue } from "./services/soundCues";
import { getFollowUpSuggestions, isExplicitHangupPhrase } from "./utils/followUps";
import { loadThreads, upsertThread, deleteThreadById } from "./utils/threadStore";
import GlobalStyles from "./components/layout/GlobalStyles";
import WaveCanvas from "./components/visuals/WaveCanvas";
import Navbar from "./components/layout/Navbar";
import ChatDisplay from "./components/layout/ChatDisplay";
import ActionDock from "./components/layout/ActionDock";

import './index.css';

const SpatialCameraWindow = lazy(() => import("./components/camera/SpatialCameraWindow"));
const ModalManager = lazy(() => import("./components/modals/ModalManager"));
const OnboardingModal = lazy(() => import("./components/modals/OnboardingModal"));
const LandingPage = lazy(() => import("./LandingPage"));
const AuthPage = lazy(() => import("./AuthPage"));

const isNightTimeNow = () => {
  const h = new Date().getHours();
  return h < 6 || h >= 19;
};

const RouteFallback = () => (
  <div style={{ position: "fixed", inset: 0, background: isNightTimeNow() ? "#05050a" : "#fdfdfd" }} />
);

const blobToDataUrl = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onloadend = () => resolve(reader.result);
  reader.onerror = () => reject(new Error('Failed to read audio blob'));
  reader.readAsDataURL(blob);
});

const buildWeightedTimeline = (text = '') => {
  const weights = new Float64Array(text.length);
  let total = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    let w = 1.0;
    if (ch === '\n' || ch === '.' || ch === '!' || ch === '?') w = 6.5;
    else if (ch === ',' || ch === ';' || ch === ':') w = 3.5;
    else if (ch === ' ') w = 0.6;
    total += w;
    weights[i] = total;
  }
  return { weights, total };
};

const getSyncedDisplaySlice = (fullText, timeline, ratio01) => {
  if (!fullText) return '';
  if (ratio01 >= 0.995) return fullText;
  if (ratio01 <= 0) return '';
  const { weights, total } = timeline || {};
  if (!weights || !total) {
    return fullText.slice(0, Math.round(fullText.length * ratio01));
  }
  const target = ratio01 * total;
  let lo = 0;
  let hi = weights.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (weights[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  return fullText.slice(0, lo + 1);
};

// ═══════════════════════════════════════════════════════════════════════════════
// 🛡️ TITANIUM AUTH — App.jsx
// ═══════════════════════════════════════════════════════════════════════════════

export function VoxaRoot({ initialUser, initialError, initialAuthIntent }) {
  const [user, setUser] = useState(initialUser);
  const [authIntent, setAuthIntent] = useState(initialAuthIntent || null);
  const [authMode, setAuthMode] = useState(initialAuthIntent?.mode || null);
  const [rootBanner, setRootBanner] = useState(() => (initialError ? `Login failed: ${initialError}` : null));

  useEffect(() => {
    if (!rootBanner) return;
    const t = setTimeout(() => setRootBanner(null), 6000);
    return () => clearTimeout(t);
  }, [rootBanner]);

  const handleAuthSuccess = useCallback((userData) => {
    try { localStorage.setItem('voxa_user', JSON.stringify(userData)); } catch { /* Private mode */ }
    setUser(userData);
    setAuthIntent(null);
    setAuthMode(null);
  }, []);

  const handleLogout = useCallback(() => {
    try { localStorage.removeItem('voxa_token'); } catch { /* Private mode */ }
    try { localStorage.removeItem('voxa_user'); } catch { /* Private mode */ }
    setUser(null);
    setAuthIntent(null);
    setAuthMode(null);
  }, []);

  const handleLaunch = useCallback((mode = "login") => {
    setAuthIntent(null);
    setAuthMode(mode === "signup" ? "signup" : "login");
  }, []);
  const handleBack = useCallback(() => {
    setAuthIntent(null);
    setAuthMode(null);
  }, []);
  const handleClearAuthIntent = useCallback(() => setAuthIntent(null), []);

  return (
    <>
      {rootBanner && (
        <div
          className="voxa-liquid-glass-dark"
          style={{
            position: "fixed",
            top: 20,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 200,
            display: "flex",
            alignItems: "center",
            gap: 12,
            padding: "10px 16px",
            borderRadius: 999,
            border: "1px solid rgba(244,63,94,0.45)",
            color: "#fecdd3",
            fontSize: 13,
            fontWeight: 500,
            maxWidth: "min(92vw, 480px)",
            boxShadow: "0 14px 36px rgba(0,0,0,0.45)",
          }}
        >
          <span>{rootBanner}</span>
          <button
            type="button"
            onClick={() => setRootBanner(null)}
            aria-label="Dismiss error"
            style={{ background: "none", border: "none", color: "#fecdd3", cursor: "pointer", fontSize: 13, padding: 0 }}
          >
            ✕
          </button>
        </div>
      )}
      <App
        user={user}
        authMode={authMode}
        authIntent={authIntent}
        onAuthSuccess={handleAuthSuccess}
        onLogout={handleLogout}
        onLaunch={handleLaunch}
        onBack={handleBack}
        onClearAuthIntent={handleClearAuthIntent}
      />
    </>
  );
}

export default function App({ user, authMode, authIntent, showAuth, onAuthSuccess, onLogout, onLaunch, onBack, onClearAuthIntent }) {
  const hasAuthIntent = Boolean(authIntent && (authIntent.mode === 'verify' || authIntent.mode === 'reset'));
  if (user && !hasAuthIntent) {
    return <VoiceAssistant user={user} onLogout={onLogout} />;
  }
  const activeAuthMode = authIntent?.mode || authMode || (showAuth ? "login" : null);
  return (
    <Suspense fallback={<RouteFallback />}>
      {activeAuthMode
        ? (
          <AuthPage
            key={authIntent?.token || activeAuthMode}
            initialMode={activeAuthMode}
            authIntent={authIntent}
            onClearAuthIntent={onClearAuthIntent}
            onAuthSuccess={onAuthSuccess}
            onBack={onBack}
          />
        )
        : <LandingPage onLaunch={onLaunch} />}
    </Suspense>
  );
}

// ─────────────────────────────────────────────
// VOICE ASSISTANT COMPONENT
// ─────────────────────────────────────────────
function VoiceAssistant({ user, onLogout }) {
  const [isDark, setIsDark] = useState(() => { try { return localStorage.getItem('voxa_theme') !== 'light'; } catch { return true; } });
  const [userName, setUserName] = useState(() => { try { return user?.name || localStorage.getItem('voxa_username') || "Guest"; } catch { return user?.name || "Guest"; } });
  const [selectedVoice, setSelectedVoice] = useState(() => { try { return localStorage.getItem('voxa_voice_preference') || "female"; } catch { return "female"; } });
  const [voiceSpeed, setVoiceSpeed] = useState(() => {
    try {
      const saved = parseFloat(localStorage.getItem('voxa_voice_speed') || '1');
      return [0.85, 1, 1.15, 1.3].includes(saved) ? saved : 1;
    } catch {
      return 1;
    }
  });
  const [assistantMode, setAssistantMode] = useState(() => {
    try {
      const saved = localStorage.getItem('voxa_assistant_mode') || 'default';
      return ['default', 'coder', 'tutor', 'coach', 'jarvis'].includes(saved) ? saved : 'default';
    } catch {
      return 'default';
    }
  });
  const [showOnboarding, setShowOnboarding] = useState(() => {
    try { return localStorage.getItem('voxa_onboarding_done') !== 'true'; } catch { return false; }
  });
  const [dueReminders, setDueReminders] = useState([]);
  const [sttMode, setSttMode] = useState(() => { try { return localStorage.getItem('voxa_stt_mode') === 'whisper' ? 'whisper' : 'auto'; } catch { return 'auto'; } });
  const [bargeInEnabled, setBargeInEnabled] = useState(() => { try { return localStorage.getItem('voxa_barge_in') !== 'false'; } catch { return true; } });
  const [wakeWordEnabled, setWakeWordEnabled] = useState(() => { try { return localStorage.getItem('voxa_wake_word') === 'true'; } catch { return false; } });
  const [isScreenShareMode, setIsScreenShareMode] = useState(false);
  const [attachedDoc, setAttachedDoc] = useState(null);
  const [threads, setThreads] = useState(() => loadThreads());
  const [activeThreadId, setActiveThreadId] = useState(null);
  const [pwaInstallPrompt, setPwaInstallPrompt] = useState(null);

  const [phase, setPhase] = useState(PHASES.IDLE);
  const [currentPrompt, setCurrentPrompt] = useState("");
  const [isInterimTranscript, setIsInterimTranscript] = useState(false);
  const [currentResponse, setCurrentResponse] = useState("");
  const [currentCard, setCurrentCard] = useState(null);
  const [cardSeq, setCardSeq] = useState(0);
  const [sessionTurns, setSessionTurns] = useState([]);
  const [failedPrompt, setFailedPrompt] = useState(null);
  const [toast, setToast] = useState(null);
  const [typing, setTyping] = useState(false);
  const [isAudioSynced, setIsAudioSynced] = useState(false);
  const [inputValue, setInputValue] = useState("");
  const [showInput, setShowInput] = useState(false);
  const [isCameraMode, setIsCameraMode] = useState(false);
  const [hasOpenedCamera, setHasOpenedCamera] = useState(false);
  const [activeModal, setActiveModal] = useState(null);
  const [hasOpenedModal, setHasOpenedModal] = useState(false);
  const [isDockHovered, setIsDockHovered] = useState(false);
  const [isTouchDevice, setIsTouchDevice] = useState(() => {
    if (typeof window === 'undefined') return false;
    return Boolean(window.matchMedia?.('(hover: none), (pointer: coarse)')?.matches || navigator.maxTouchPoints > 0);
  });

  const [uploadedImage, setUploadedImage] = useState(null);
  const fileInputRef = useRef(null);
  const [userMood, setUserMood] = useState("neutral");

  const [showGreeting, setShowGreeting] = useState(true);
  const [showQuery, setShowQuery] = useState(false);
  const [ribbonSplit, setRibbonSplit] = useState(false);
  const [greetingText] = useState(() => {
    const hour = new Date().getHours();
    return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  });

  const loopRef = useRef({ isVoiceCall: false, isBotSpeaking: false, pendingHangup: false, silenceTimer: null, preCloseTimer: null, audioPlayer: null });
  const toastTimerRef = useRef(null);
  const lastCompletedTurnRef = useRef(null);
  const voiceSpeedRef = useRef(voiceSpeed);
  const assistantModeRef = useRef(assistantMode);
  const micRef = useRef(null);
  const videoRef = useRef(null);
  const cameraModeRef = useRef(false);
  const availableVoicesRef = useRef([]);
  const activeAbortRef = useRef(null);
  const audioEndTimerRef = useRef(null);
  const captureCanvasRef = useRef(null);
  const screenCaptureCanvasRef = useRef(null);
  const screenVideoRef = useRef(null);
  const screenStreamRef = useRef(null);
  const inputValueRef = useRef("");

  // 🛠️ SURGICAL FIX: [V-05] Concurrency guard — prevents double-fire race conditions
  const busyRef = useRef(false);

  // 🛠️ SURGICAL FIX: [V-07] Ref mirrors for state used inside callbacks.
  const uploadedImageRef = useRef(null);
  const attachedDocRef = useRef(null);
  const activeThreadIdRef = useRef(null);
  const sessionTurnsRef = useRef([]);
  const fillerTimerRef = useRef(null);
  const fillerSpokenRef = useRef(false);
  const wakeRecRef = useRef(null);
  const userMoodRef = useRef("neutral");
  const selectedVoiceRef = useRef(selectedVoice);
  const sttModeRef = useRef(sttMode);
  const bargeInEnabledRef = useRef(bargeInEnabled);
  const screenShareModeRef = useRef(false);
  const isAppMutedRef = useRef(false);
  const runQueryRef = useRef(null);
  const startWhisperCaptureRef = useRef(null);
  const interruptRef = useRef(null);

  const audioQueueRef = useRef([]);
  const isPlayingAudioRef = useRef(false);
  const streamFinishedRef = useRef(false);
  const audioStartedRef = useRef(false);
  const fullResponseTextRef = useRef("");
  const responseTimelineRef = useRef(null);
  const pendingCardRef = useRef(null);
  const cardRevealedRef = useRef(false);
  const heldFallbackRevealedRef = useRef(false);
  const activeChunkRef = useRef(null);
  const audioSyncRafRef = useRef(null);
  const syncHoldTimerRef = useRef(null);
  const speechFallbackTimerRef = useRef(null);
  const lastSyncedLenRef = useRef(0);
  const whisperStateRef = useRef({
    recorder: null, stream: null, audioCtx: null, rafId: null,
    maxTimer: null, silenceStart: null, hasSpoken: false, active: false, discard: false,
  });
  const bargeInRef = useRef({
    stream: null, audioCtx: null, rafId: null, speechSince: null, startedAt: 0, active: false,
  });
  const micMeterRef = useRef({ stream: null, audioCtx: null, rafId: null, active: false });
  const outputMeterRef = useRef({ rafId: null, active: false });
  const audioLevelMV = useMotionValue(0);

  const canScreenShare = typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getDisplayMedia);
  const shouldUseWhisper = useCallback(
    () => !(typeof window !== 'undefined' && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition)) || sttModeRef.current === 'whisper',
    []
  );

  const theme = isDark ? THEMES.dark : THEMES.light;
  const isDockExpanded = isDockHovered || showInput || isTouchDevice;
  const isAppMuted = activeModal !== null;
  const effectiveSplit = ribbonSplit || isCameraMode;

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(hover: none), (pointer: coarse)');
    const update = () => setIsTouchDevice(mq.matches || navigator.maxTouchPoints > 0);
    mq.addEventListener?.('change', update);
    return () => mq.removeEventListener?.('change', update);
  }, []);

  const handleToggleTheme = useCallback(() => {
    setIsDark(prev => {
      const newTheme = !prev;
      try { localStorage.setItem('voxa_theme', newTheme ? 'dark' : 'light'); } catch { /* Private mode */ }
      return newTheme;
    });
  }, []);

  const handleOpenModal = useCallback((modalName) => {
    if (modalName) setHasOpenedModal(true);
    setActiveModal(modalName);
  }, []);

  const handleCloseModal = useCallback(() => {
    setActiveModal(null);
  }, []);

  const handleOpenCamera = useCallback(() => {
    setHasOpenedCamera(true);
    setIsCameraMode(true);
  }, []);

  const handleCloseCamera = useCallback(() => {
    setIsCameraMode(false);
  }, []);

  const handleDocumentScanned = useCallback((b64) => {
    setUploadedImage(b64);
    setIsCameraMode(false);
    setShowInput(true);
  }, []);

  useEffect(() => { cameraModeRef.current = isCameraMode; }, [isCameraMode]);
  useEffect(() => { uploadedImageRef.current = uploadedImage; }, [uploadedImage]);
  useEffect(() => { attachedDocRef.current = attachedDoc; }, [attachedDoc]);
  useEffect(() => { activeThreadIdRef.current = activeThreadId; }, [activeThreadId]);
  useEffect(() => { sessionTurnsRef.current = sessionTurns; }, [sessionTurns]);
  useEffect(() => { userMoodRef.current = userMood; }, [userMood]);
  useEffect(() => { selectedVoiceRef.current = selectedVoice; }, [selectedVoice]);
  useEffect(() => { voiceSpeedRef.current = voiceSpeed; }, [voiceSpeed]);
  useEffect(() => { assistantModeRef.current = assistantMode; }, [assistantMode]);
  useEffect(() => { sttModeRef.current = sttMode; }, [sttMode]);
  useEffect(() => { bargeInEnabledRef.current = bargeInEnabled; }, [bargeInEnabled]);
  useEffect(() => { screenShareModeRef.current = isScreenShareMode; }, [isScreenShareMode]);
  useEffect(() => { isAppMutedRef.current = isAppMuted; }, [isAppMuted]);
  useEffect(() => { inputValueRef.current = inputValue; }, [inputValue]);

  useEffect(() => {
    if ('speechSynthesis' in window) {
      const loadVoices = () => { availableVoicesRef.current = window.speechSynthesis.getVoices(); };
      loadVoices();
      if (window.speechSynthesis.onvoiceschanged !== undefined) {
        window.speechSynthesis.onvoiceschanged = loadVoices;
      }
      return () => {
        if (window.speechSynthesis.onvoiceschanged === loadVoices) {
          window.speechSynthesis.onvoiceschanged = null;
        }
      };
    }
  }, []);

  // 📲 Capture native PWA install prompt when available
  useEffect(() => {
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setPwaInstallPrompt(e);
    };
    const onInstalled = () => setPwaInstallPrompt(null);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const handleInstallPwa = useCallback(async () => {
    if (!pwaInstallPrompt) return;
    try {
      pwaInstallPrompt.prompt();
      await pwaInstallPrompt.userChoice;
    } catch { /* ignore */ }
    setPwaInstallPrompt(null);
  }, [pwaInstallPrompt]);

  const showToast = useCallback((message, tone = 'info', action = null) => {
    if (!message) return;
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message, tone, action });
    toastTimerRef.current = setTimeout(() => {
      toastTimerRef.current = null;
      setToast(null);
    }, action ? 7000 : 4500);
  }, []);

  const handleFileChange = useCallback(async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.type?.startsWith('image/')) {
      const reader = new FileReader();
      reader.onloadend = () => setUploadedImage(reader.result);
      reader.readAsDataURL(file);
      return;
    }

    const isPdf = /pdf/i.test(file.type || '') || /\.pdf$/i.test(file.name);
    const isTextLike = /\.(txt|md|csv|json|js|ts|py|html|css)$/i.test(file.name) || /^text\//i.test(file.type || '');
    if (!isPdf && !isTextLike) {
      showToast('Please upload an image, PDF, or text/CSV/Markdown document.', 'warning');
      return;
    }

    if (file.size > 4 * 1024 * 1024) {
      showToast('File is too large. Please keep uploads under 4MB.', 'warning');
      return;
    }

    if (isTextLike && !isPdf) {
      const reader = new FileReader();
      reader.onloadend = () => {
        const text = String(reader.result || '').trim().slice(0, 14000);
        if (!text) {
          showToast('That file appears to be empty.', 'warning');
          return;
        }
        setAttachedDoc({ name: file.name, text });
        setShowInput(true);
        showToast(`Attached ${file.name} — ask anything about it!`, 'info');
      };
      reader.readAsText(file);
      return;
    }

    showToast(`Reading ${file.name}…`, 'info');
    try {
      const dataUrl = await blobToDataUrl(file);
      let token = user?.token || null;
      if (!token) {
        try { token = localStorage.getItem('voxa_token'); } catch { token = null; }
      }
      const extracted = await extractDocument({
        fileName: file.name,
        mimeType: file.type || 'application/pdf',
        fileBase64: dataUrl,
        token,
      });
      setAttachedDoc({ name: extracted.fileName || file.name, text: extracted.text });
      setShowInput(true);
      showToast(`Attached ${file.name} (${extracted.charCount} chars extracted)`, 'info');
    } catch (err) {
      showToast(err.message || 'Could not extract text from PDF.', 'error');
    }
  }, [showToast, user]);

  const stopBargeInMonitor = useCallback(() => {
    const bi = bargeInRef.current;
    bi.active = false;
    bi.speechSince = null;
    if (bi.rafId) { cancelAnimationFrame(bi.rafId); bi.rafId = null; }
    if (bi.stream) { bi.stream.getTracks().forEach((t) => t.stop()); bi.stream = null; }
    if (bi.audioCtx) { try { bi.audioCtx.close(); } catch { /* ignore */ } bi.audioCtx = null; }
  }, []);

  const stopAudioTextSync = useCallback(() => {
    if (audioSyncRafRef.current) {
      cancelAnimationFrame(audioSyncRafRef.current);
      audioSyncRafRef.current = null;
    }
    if (syncHoldTimerRef.current) {
      clearTimeout(syncHoldTimerRef.current);
      syncHoldTimerRef.current = null;
    }
    if (speechFallbackTimerRef.current) {
      clearTimeout(speechFallbackTimerRef.current);
      speechFallbackTimerRef.current = null;
    }
  }, []);

  const revealPendingCardOnce = useCallback(() => {
    if (cardRevealedRef.current) return;
    cardRevealedRef.current = true;
    const card = pendingCardRef.current;
    if (card && card.type?.toLowerCase() !== 'system_action') {
      setCurrentCard(card);
      setCardSeq((s) => s + 1);
    }
  }, []);

  const startChunkTextSyncLoop = useCallback((chunkMeta) => {
    if (audioSyncRafRef.current) {
      cancelAnimationFrame(audioSyncRafRef.current);
      audioSyncRafRef.current = null;
    }
    const fullText = fullResponseTextRef.current;
    if (!fullText) return;

    const totalChars = Math.max(1, Number(chunkMeta?.totalChars) || fullText.length);
    const startRatio = Math.max(0, Math.min(1, (Number(chunkMeta?.startChar) || 0) / totalChars));
    const endRatio = Math.max(startRatio, Math.min(1, (Number(chunkMeta?.endChar) || totalChars) / totalChars));

    const tick = () => {
      const player = loopRef.current.audioPlayer;
      if (!player || !isPlayingAudioRef.current || activeChunkRef.current !== chunkMeta) {
        audioSyncRafRef.current = null;
        return;
      }
      const duration = Number.isFinite(player.duration) && player.duration > 0 ? player.duration : 0;
      if (duration > 0 && !heldFallbackRevealedRef.current) {
        const effectiveDuration = Math.max(0.25, duration - 0.22);
        const localProgress = Math.max(0, Math.min(1, (player.currentTime - 0.04) / effectiveDuration));
        const globalRatio = startRatio + localProgress * (endRatio - startRatio);
        const slice = getSyncedDisplaySlice(fullText, responseTimelineRef.current, globalRatio);
        if (slice.length > lastSyncedLenRef.current) {
          lastSyncedLenRef.current = slice.length;
          setCurrentResponse(slice);
        }
      }
      audioSyncRafRef.current = requestAnimationFrame(tick);
    };

    audioSyncRafRef.current = requestAnimationFrame(tick);
  }, []);

  const stopMicMeter = useCallback(() => {
    const mm = micMeterRef.current;
    mm.active = false;
    if (mm.rafId) { cancelAnimationFrame(mm.rafId); mm.rafId = null; }
    if (mm.stream) { mm.stream.getTracks().forEach((t) => t.stop()); mm.stream = null; }
    if (mm.audioCtx) { try { mm.audioCtx.close(); } catch { /* ignore */ } mm.audioCtx = null; }
    audioLevelMV.set(0);
  }, [audioLevelMV]);

  const startMicMeter = useCallback(async () => {
    const mm = micMeterRef.current;
    if (mm.active || !loopRef.current.isVoiceCall || loopRef.current.isBotSpeaking || !navigator.mediaDevices?.getUserMedia) {
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (!loopRef.current.isVoiceCall || loopRef.current.isBotSpeaking) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const audioCtx = new AudioCtx();
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.fftSize);

      mm.stream = stream;
      mm.audioCtx = audioCtx;
      mm.active = true;

      const tick = () => {
        if (!mm.active || !loopRef.current.isVoiceCall || loopRef.current.isBotSpeaking) {
          stopMicMeter();
          return;
        }
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / data.length);
        audioLevelMV.set(Math.min(1, rms * 5.2));
        mm.rafId = requestAnimationFrame(tick);
      };
      mm.rafId = requestAnimationFrame(tick);
    } catch {
      // Non-critical visual meter — ignore if unavailable
    }
  }, [audioLevelMV, stopMicMeter]);

  const stopOutputAudioMeter = useCallback(() => {
    const om = outputMeterRef.current;
    om.active = false;
    if (om.rafId) { cancelAnimationFrame(om.rafId); om.rafId = null; }
    audioLevelMV.set(0);
  }, [audioLevelMV]);

  const startOutputAudioMeter = useCallback((player) => {
    if (!player) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;

      if (!player._voxaMeter) {
        const audioCtx = new AudioCtx();
        const source = audioCtx.createMediaElementSource(player);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        analyser.connect(audioCtx.destination);
        player._voxaMeter = { audioCtx, analyser, data: new Uint8Array(analyser.fftSize) };
      }

      const { audioCtx, analyser, data } = player._voxaMeter;
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }

      const om = outputMeterRef.current;
      if (om.rafId) cancelAnimationFrame(om.rafId);
      om.active = true;

      const tick = () => {
        if (!om.active || !isPlayingAudioRef.current) {
          stopOutputAudioMeter();
          return;
        }
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / data.length);
        audioLevelMV.set(Math.min(1, rms * 3.8));
        om.rafId = requestAnimationFrame(tick);
      };
      om.rafId = requestAnimationFrame(tick);
    } catch {
      // Non-critical visual meter — audio playback continues normally
    }
  }, [audioLevelMV, stopOutputAudioMeter]);

  const clearThinkingFiller = useCallback(() => {
    if (fillerTimerRef.current) {
      clearTimeout(fillerTimerRef.current);
      fillerTimerRef.current = null;
    }
    if (fillerSpokenRef.current && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    fillerSpokenRef.current = false;
  }, []);

  const stopAudioPlayback = useCallback(() => {
    clearThinkingFiller();
    stopAudioTextSync();
    stopOutputAudioMeter();
    activeChunkRef.current = null;
    if (audioEndTimerRef.current) {
      clearTimeout(audioEndTimerRef.current);
      audioEndTimerRef.current = null;
    }
    audioQueueRef.current = [];
    isPlayingAudioRef.current = false;
    if (loopRef.current.audioPlayer) {
      try {
        loopRef.current.audioPlayer.pause();
        loopRef.current.audioPlayer.currentTime = 0;
        loopRef.current.audioPlayer.removeAttribute('src');
      } catch { /* ignore */ }
    }
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  }, [clearThinkingFiller, stopAudioTextSync, stopOutputAudioMeter]);

  const stopWhisperCapture = useCallback((discard = false) => {
    const ws = whisperStateRef.current;
    ws.discard = discard;
    ws.active = false;
    if (ws.rafId) { cancelAnimationFrame(ws.rafId); ws.rafId = null; }
    if (ws.maxTimer) { clearTimeout(ws.maxTimer); ws.maxTimer = null; }
    if (ws.audioCtx) { try { ws.audioCtx.close(); } catch { /* ignore */ } ws.audioCtx = null; }
    if (ws.recorder && ws.recorder.state !== 'inactive') {
      try { ws.recorder.stop(); } catch { /* ignore */ }
    } else if (ws.stream) {
      ws.stream.getTracks().forEach((t) => t.stop());
      ws.stream = null;
    }
  }, []);

  const stopScreenShare = useCallback(() => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    if (screenVideoRef.current) {
      screenVideoRef.current.srcObject = null;
    }
    setIsScreenShareMode(false);
  }, []);

  const handleCloseOnboarding = useCallback(() => {
    setShowOnboarding(false);
    try { localStorage.setItem('voxa_onboarding_done', 'true'); } catch { /* Private mode */ }
  }, []);

  const handleDismissReminder = useCallback(async (remId) => {
    setDueReminders((prev) => prev.filter((r) => r._id !== remId));
    try {
      const token = user?.token || localStorage.getItem('voxa_token');
      if (token) await completeReminder(remId, token);
    } catch { /* ignore */ }
  }, [user]);

  // 🔔 Proactive Due Reminder Poller (every 20s while visible & authenticated)
  useEffect(() => {
    let active = true;
    const checkDue = async () => {
      if (!active || document.visibilityState === 'hidden') return;
      let token = user?.token || null;
      if (!token) {
        try { token = localStorage.getItem('voxa_token'); } catch { token = null; }
      }
      if (!token) return;
      try {
        const fired = await fetchDueReminders(token);
        if (!active || !fired.length) return;
        setDueReminders((prev) => {
          const existing = new Set(prev.map((r) => r._id));
          const fresh = fired.filter((r) => !existing.has(r._id));
          if (!fresh.length) return prev;
          if (!isAppMutedRef.current) playReminderAlertCue();
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            fresh.forEach((r) => {
              try { new Notification('Voxa Reminder', { body: r.task }); } catch { /* ignore */ }
            });
          }
          return [...prev, ...fresh];
        });
      } catch { /* ignore poll errors */ }
    };

    checkDue();
    const intervalId = setInterval(checkDue, 20000);
    return () => {
      active = false;
      clearInterval(intervalId);
    };
  }, [user]);

  const clearSilenceTimers = useCallback(() => {
    if (loopRef.current.silenceTimer) {
      clearTimeout(loopRef.current.silenceTimer);
      loopRef.current.silenceTimer = null;
    }
    if (loopRef.current.preCloseTimer) {
      clearTimeout(loopRef.current.preCloseTimer);
      loopRef.current.preCloseTimer = null;
    }
  }, []);

  const toggleScreenShare = useCallback(async () => {
    if (screenShareModeRef.current) {
      stopScreenShare();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      showToast('Screen sharing is not supported in this browser.', 'warning');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          cursor: 'always',
          width: { ideal: 1920, max: 1920 },
          height: { ideal: 1080, max: 1080 },
          frameRate: { ideal: 10, max: 15 },
        },
        audio: false,
      });
      const [videoTrack] = stream.getVideoTracks();
      if (videoTrack) {
        if ('contentHint' in videoTrack) {
          try { videoTrack.contentHint = 'detail'; } catch { /* ignore */ }
        }
        videoTrack.onended = () => stopScreenShare();
      }
      screenStreamRef.current = stream;
      if (screenVideoRef.current) {
        screenVideoRef.current.srcObject = stream;
        screenVideoRef.current.play().catch(() => {});
      }
      setIsScreenShareMode(true);
      showToast('Screen sharing active — ask Voxa about your screen.', 'info');
    } catch (err) {
      if (err?.name !== 'AbortError' && err?.name !== 'NotAllowedError') {
        console.error('Screen share failed:', err);
        showToast('Could not start screen sharing.', 'error');
      }
    }
  }, [showToast, stopScreenShare]);

  const endCall = useCallback(() => {
    const wasVoiceCall = loopRef.current.isVoiceCall;
    loopRef.current.isVoiceCall = false;
    loopRef.current.isBotSpeaking = false;
    loopRef.current.pendingHangup = false;
    busyRef.current = false;
    if (activeAbortRef.current) {
      activeAbortRef.current.abort();
      activeAbortRef.current = null;
    }
    stopBargeInMonitor();
    stopMicMeter();
    stopWhisperCapture(true);
    stopAudioPlayback();
    clearSilenceTimers();
    if (micRef.current) { try { micRef.current.stop(); } catch { /* ignore */ } }
    if (wasVoiceCall && !isAppMutedRef.current) playCallEndCue();
    lastCompletedTurnRef.current = null;
    setPhase(PHASES.IDLE);
    setIsInterimTranscript(false);
    setFailedPrompt(null);
    setSessionTurns([]);
    setCurrentCard(null);
    setShowQuery(false);
    setShowGreeting(true);
    setRibbonSplit(false);
    setIsCameraMode(false);
  }, [clearSilenceTimers, stopAudioPlayback, stopBargeInMonitor, stopMicMeter, stopWhisperCapture]);

  useEffect(() => {
    return () => {
      activeAbortRef.current?.abort();
      stopBargeInMonitor();
      stopMicMeter();
      stopOutputAudioMeter();
      stopWhisperCapture(true);
      stopScreenShare();
      clearSilenceTimers();
      if (audioEndTimerRef.current) clearTimeout(audioEndTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [clearSilenceTimers, stopBargeInMonitor, stopMicMeter, stopOutputAudioMeter, stopScreenShare, stopWhisperCapture]);

  const startSilenceTimer = useCallback(() => {
    clearSilenceTimers();
    loopRef.current.preCloseTimer = setTimeout(() => {
      loopRef.current.preCloseTimer = null;
      if (loopRef.current.isVoiceCall && !loopRef.current.isBotSpeaking && !busyRef.current) {
        if (!isAppMutedRef.current) playPreCloseWarningCue();
        setCurrentPrompt((prev) => (prev === "Listening..." ? "Still listening..." : prev));
      }
    }, 28000);
    loopRef.current.silenceTimer = setTimeout(() => { endCall(); }, 35000);
  }, [clearSilenceTimers, endCall]);

  const startListeningInput = useCallback(() => {
    if (shouldUseWhisper()) {
      startWhisperCaptureRef.current?.();
      return;
    }
    if (micRef.current) {
      try {
        micRef.current.start();
      } catch (err) {
        if (!/already started/i.test(String(err?.message || ''))) {
          console.error("❌ Failed to start microphone:", err);
        }
      }
      startMicMeter();
    }
  }, [shouldUseWhisper, startMicMeter]);

  const triggerVoiceContinuation = useCallback(() => {
    stopBargeInMonitor();
    stopOutputAudioMeter();
    loopRef.current.isBotSpeaking = false;
    if (loopRef.current.pendingHangup) {
      endCall();
    } else if (loopRef.current.isVoiceCall) {
      setPhase(PHASES.LISTENING);
      setIsInterimTranscript(false);
      setCurrentPrompt("Listening...");
      setCurrentResponse("");
      startListeningInput();
      startSilenceTimer();
    } else {
      setPhase(PHASES.IDLE);
    }
  }, [endCall, startListeningInput, startSilenceTimer, stopBargeInMonitor, stopOutputAudioMeter]);

  const startBargeInMonitor = useCallback(async () => {
    const bi = bargeInRef.current;
    if (
      bi.active
      || !loopRef.current.isVoiceCall
      || !bargeInEnabledRef.current
      || !loopRef.current.isBotSpeaking
      || !navigator.mediaDevices?.getUserMedia
    ) {
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (!loopRef.current.isVoiceCall || !loopRef.current.isBotSpeaking) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const audioCtx = new AudioCtx();
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      const data = new Uint8Array(analyser.fftSize);

      bi.stream = stream;
      bi.audioCtx = audioCtx;
      bi.startedAt = Date.now();
      bi.speechSince = null;
      bi.active = true;

      const tick = () => {
        if (!bi.active || !loopRef.current.isVoiceCall || !loopRef.current.isBotSpeaking || !bargeInEnabledRef.current) {
          stopBargeInMonitor();
          return;
        }
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / data.length);
        if (Date.now() - bi.startedAt > 700) {
          if (rms > 0.065) {
            bi.speechSince = bi.speechSince || Date.now();
            if (Date.now() - bi.speechSince >= 280) {
              stopBargeInMonitor();
              interruptRef.current?.();
              return;
            }
          } else {
            bi.speechSince = null;
          }
        }
        bi.rafId = requestAnimationFrame(tick);
      };
      bi.rafId = requestAnimationFrame(tick);
    } catch {
      // Permission denied or mic unavailable — manual tap-to-interrupt still works
    }
  }, [stopBargeInMonitor]);

  const playNextAudioChunk = useCallback(() => {
    if (audioSyncRafRef.current) {
      cancelAnimationFrame(audioSyncRafRef.current);
      audioSyncRafRef.current = null;
    }

    const finishedChunk = activeChunkRef.current;
    activeChunkRef.current = null;
    const fullText = fullResponseTextRef.current;

    if (finishedChunk && fullText && !heldFallbackRevealedRef.current) {
      const totalChars = Math.max(1, Number(finishedChunk.totalChars) || fullText.length);
      const endRatio = Math.max(0, Math.min(1, (Number(finishedChunk.endChar) || totalChars) / totalChars));
      const snapped = getSyncedDisplaySlice(fullText, responseTimelineRef.current, endRatio);
      if (snapped.length > lastSyncedLenRef.current) {
        lastSyncedLenRef.current = snapped.length;
        setCurrentResponse(snapped);
      }
    }

    const player = loopRef.current.audioPlayer;
    if (isAppMutedRef.current || !player) {
      audioQueueRef.current = [];
      isPlayingAudioRef.current = false;
      stopAudioTextSync();
      stopBargeInMonitor();
      if (fullText) {
        lastSyncedLenRef.current = fullText.length;
        setCurrentResponse(fullText);
        setTyping(false);
      }
      if (streamFinishedRef.current) triggerVoiceContinuation();
      return;
    }

    const nextItem = audioQueueRef.current.shift();
    if (!nextItem) {
      isPlayingAudioRef.current = false;
      if (streamFinishedRef.current) {
        if (fullText) {
          lastSyncedLenRef.current = fullText.length;
          setCurrentResponse(fullText);
        }
        setTyping(false);
        stopBargeInMonitor();
        if (audioEndTimerRef.current) clearTimeout(audioEndTimerRef.current);
        audioEndTimerRef.current = setTimeout(() => {
          audioEndTimerRef.current = null;
          triggerVoiceContinuation();
        }, 250);
      }
      return;
    }

    activeChunkRef.current = nextItem;
    isPlayingAudioRef.current = true;
    player.src = nextItem.audio.startsWith('data:') ? nextItem.audio : `data:audio/mpeg;base64,${nextItem.audio}`;
    player.playbackRate = voiceSpeedRef.current || 1;
    player.play().then(() => {
      if (syncHoldTimerRef.current) {
        clearTimeout(syncHoldTimerRef.current);
        syncHoldTimerRef.current = null;
      }
      setPhase(PHASES.RESPONDING);
      revealPendingCardOnce();
      if (!heldFallbackRevealedRef.current) {
        setIsAudioSynced(true);
        setTyping(true);
        startChunkTextSyncLoop(nextItem);
      }
      startOutputAudioMeter(player);
      if (loopRef.current.isVoiceCall && bargeInEnabledRef.current) {
        startBargeInMonitor();
      }
    }).catch(() => {
      audioQueueRef.current = [];
      isPlayingAudioRef.current = false;
      activeChunkRef.current = null;
      stopAudioTextSync();
      stopOutputAudioMeter();
      stopBargeInMonitor();
      if (fullText) {
        lastSyncedLenRef.current = fullText.length;
        setIsAudioSynced(false);
        setPhase(PHASES.RESPONDING);
        revealPendingCardOnce();
        setCurrentResponse(fullText);
        setTyping(false);
      }
      triggerVoiceContinuation();
    });
  }, [revealPendingCardOnce, startBargeInMonitor, startChunkTextSyncLoop, startOutputAudioMeter, stopAudioTextSync, stopBargeInMonitor, stopOutputAudioMeter, triggerVoiceContinuation]);

  const enqueueAudioChunk = useCallback((base64Audio, meta = {}) => {
    if (!base64Audio || isAppMutedRef.current) return;
    audioStartedRef.current = true;
    audioQueueRef.current.push({
      audio: base64Audio,
      index: meta.index ?? 0,
      total: meta.total ?? 1,
      startChar: meta.startChar ?? 0,
      endChar: meta.endChar ?? 1,
      totalChars: meta.totalChars ?? 1,
    });
    if (!isPlayingAudioRef.current) {
      playNextAudioChunk();
    }
  }, [playNextAudioChunk]);

  const interruptBotAndListen = useCallback(() => {
    loopRef.current.pendingHangup = false;
    loopRef.current.isBotSpeaking = false;
    busyRef.current = false;
    if (activeAbortRef.current) {
      activeAbortRef.current.abort();
      activeAbortRef.current = null;
    }
    stopBargeInMonitor();
    stopAudioPlayback();

    if (loopRef.current.isVoiceCall) {
      if (!isAppMutedRef.current) playListenStartCue();
      setPhase(PHASES.LISTENING);
      setIsInterimTranscript(false);
      setIsAudioSynced(false);
      setTyping(false);
      setCurrentPrompt("Listening...");
      setCurrentResponse("");
      startListeningInput();
      startSilenceTimer();
    } else {
      if (fullResponseTextRef.current) {
        setCurrentResponse(fullResponseTextRef.current);
      }
      setIsAudioSynced(false);
      setTyping(false);
      setPhase(PHASES.IDLE);
    }
  }, [startListeningInput, startSilenceTimer, stopAudioPlayback, stopBargeInMonitor]);

  useEffect(() => { interruptRef.current = interruptBotAndListen; }, [interruptBotAndListen]);

  const startWhisperCapture = useCallback(async () => {
    const ws = whisperStateRef.current;
    if (ws.active || !loopRef.current.isVoiceCall || loopRef.current.isBotSpeaking || busyRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showToast("Audio recording is not supported in this browser.", "error");
      endCall();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (!loopRef.current.isVoiceCall || loopRef.current.isBotSpeaking) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const chosenMime = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';
      const recorder = chosenMime ? new MediaRecorder(stream, { mimeType: chosenMime }) : new MediaRecorder(stream);
      const chunks = [];

      ws.stream = stream;
      ws.recorder = recorder;
      ws.hasSpoken = false;
      ws.silenceStart = null;
      ws.discard = false;
      ws.active = true;

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        const audioCtx = new AudioCtx();
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);
        const data = new Uint8Array(analyser.fftSize);
        ws.audioCtx = audioCtx;

        const monitorSilence = () => {
          if (!ws.active) return;
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) {
            const v = (data[i] - 128) / 128;
            sum += v * v;
          }
          const rms = Math.sqrt(sum / data.length);
          audioLevelMV.set(Math.min(1, rms * 5.2));
          if (rms > 0.025) {
            ws.hasSpoken = true;
            ws.silenceStart = null;
            startSilenceTimer();
          } else if (ws.hasSpoken) {
            ws.silenceStart = ws.silenceStart || Date.now();
            if (Date.now() - ws.silenceStart >= 1350) {
              stopWhisperCapture(false);
              return;
            }
          }
          ws.rafId = requestAnimationFrame(monitorSilence);
        };
        ws.rafId = requestAnimationFrame(monitorSilence);
      }

      ws.maxTimer = setTimeout(() => {
        if (ws.active) stopWhisperCapture(false);
      }, 14000);

      recorder.ondataavailable = (evt) => {
        if (evt.data && evt.data.size > 0) chunks.push(evt.data);
      };

      recorder.onstop = async () => {
        ws.active = false;
        audioLevelMV.set(0);
        if (ws.rafId) { cancelAnimationFrame(ws.rafId); ws.rafId = null; }
        if (ws.maxTimer) { clearTimeout(ws.maxTimer); ws.maxTimer = null; }
        if (ws.audioCtx) { try { ws.audioCtx.close(); } catch { /* ignore */ } ws.audioCtx = null; }
        if (ws.stream) { ws.stream.getTracks().forEach((t) => t.stop()); ws.stream = null; }

        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        if (ws.discard || !ws.hasSpoken || blob.size < 1500) {
          if (!ws.discard && loopRef.current.isVoiceCall && !loopRef.current.isBotSpeaking && !busyRef.current) {
            startWhisperCaptureRef.current?.();
          }
          return;
        }

        let token = null;
        try { token = localStorage.getItem('voxa_token'); } catch { /* ignore */ }
        setPhase(PHASES.PROCESSING);
        setCurrentPrompt("Transcribing...");
        try {
          const dataUrl = await blobToDataUrl(blob);
          const { text } = await transcribeAudio({
            audioBase64: dataUrl,
            mimeType: blob.type || 'audio/webm',
            token,
          });
          if (text && loopRef.current.isVoiceCall && !busyRef.current) {
            runQueryRef.current?.(text);
          } else if (loopRef.current.isVoiceCall && !busyRef.current) {
            setPhase(PHASES.LISTENING);
            setCurrentPrompt("Listening...");
            startWhisperCaptureRef.current?.();
          }
        } catch (err) {
          console.error('Whisper transcription error:', err);
          if (loopRef.current.isVoiceCall && !busyRef.current) {
            setPhase(PHASES.LISTENING);
            setCurrentPrompt("Listening...");
            startWhisperCaptureRef.current?.();
          }
        }
      };

      recorder.start(250);
    } catch (err) {
      ws.active = false;
      console.error('Whisper mic start failed:', err);
      if (err?.name === 'NotAllowedError') {
        showToast("Microphone access denied. Allow mic permission in your browser's address bar.", "error");
      }
      endCall();
    }
  }, [audioLevelMV, endCall, showToast, startSilenceTimer, stopWhisperCapture]);

  useEffect(() => { startWhisperCaptureRef.current = startWhisperCapture; }, [startWhisperCapture]);

  useEffect(() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      console.error("🚨 Speech Recognition is NOT supported in this browser!");
      return;
    }
    let disposed = false;
    let restartTimer = null;
    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = 'en-US';

    rec.onstart = () => {
      if (!disposed && loopRef.current.isVoiceCall && !loopRef.current.isBotSpeaking) {
        setPhase(PHASES.LISTENING);
        setIsInterimTranscript(false);
        setCurrentPrompt("Listening...");
        startSilenceTimer();
      }
    };

    rec.onresult = (e) => {
      if (loopRef.current.isBotSpeaking) return;
      let finalChunk = "";
      let interimChunk = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const piece = e.results[i]?.[0]?.transcript || "";
        if (e.results[i].isFinal) finalChunk += piece;
        else interimChunk += piece;
      }
      finalChunk = finalChunk.trim();
      interimChunk = interimChunk.trim();

      if (finalChunk) {
        startSilenceTimer();
        setIsInterimTranscript(false);
        setCurrentPrompt(finalChunk);
        if (runQueryRef.current) runQueryRef.current(finalChunk);
      } else if (interimChunk) {
        startSilenceTimer();
        setIsInterimTranscript(true);
        setCurrentPrompt(interimChunk);
      }
    };

    rec.onerror = (event) => {
      console.error("🎤 Microphone Error:", event.error);
      if (event.error === 'not-allowed') {
        showToast("Microphone blocked. Click the lock icon in your address bar to allow access.", "error");
      }
    };

    rec.onend = () => {
      if (!disposed && loopRef.current.isVoiceCall && !loopRef.current.isBotSpeaking && sttModeRef.current !== 'whisper') {
        restartTimer = setTimeout(() => {
          if (disposed || !loopRef.current.isVoiceCall || loopRef.current.isBotSpeaking || sttModeRef.current === 'whisper') return;
          try { rec.start(); } catch (err) { console.error("Mic restart error:", err); }
        }, 200);
      }
    };

    micRef.current = rec;
    return () => {
      disposed = true;
      if (restartTimer) clearTimeout(restartTimer);
      rec.onstart = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try { rec.abort(); } catch { /* ignore */ }
      if (micRef.current === rec) micRef.current = null;
    };
  }, [showToast, startSilenceTimer]);

  // 🎙️ Optional Hands-Free Wake Word ("Hey Voxa") when idle & armed
  useEffect(() => {
    const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
    if (!wakeWordEnabled || !SR || activeModal !== null || phase !== PHASES.IDLE) {
      if (wakeRecRef.current) {
        try { wakeRecRef.current.abort(); } catch { /* ignore */ }
        wakeRecRef.current = null;
      }
      return;
    }

    let disposed = false;
    let restartTimer = null;
    const wakeRec = new SR();
    wakeRec.continuous = true;
    wakeRec.interimResults = true;
    wakeRec.lang = 'en-US';

    wakeRec.onresult = (e) => {
      if (disposed || loopRef.current.isVoiceCall || loopRef.current.isBotSpeaking || busyRef.current) return;
      let transcript = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        transcript += ` ${e.results[i]?.[0]?.transcript || ''}`;
      }
      const match = transcript.match(/\b(?:hey|hi|ok|okay)\s+voxa\b[\s,]*(.*)/i);
      if (!match) return;

      const trailing = (match[1] || '').trim();
      const lastRes = e.results[e.results.length - 1];
      if (trailing && !lastRes?.isFinal) return;

      disposed = true;
      try { wakeRec.abort(); } catch { /* ignore */ }
      wakeRecRef.current = null;

      loopRef.current.isVoiceCall = true;
      loopRef.current.isBotSpeaking = false;
      loopRef.current.pendingHangup = false;
      if (!isAppMutedRef.current) playListenStartCue();
      setShowGreeting(false);
      setRibbonSplit(true);
      setShowQuery(true);
      setFailedPrompt(null);

      if (trailing.length >= 2) {
        runQueryRef.current?.(trailing);
      } else {
        setPhase(PHASES.LISTENING);
        setIsInterimTranscript(false);
        setCurrentPrompt("Listening...");
        setCurrentResponse("");
        setCurrentCard(null);
        startListeningInput();
        startSilenceTimer();
      }
    };

    wakeRec.onend = () => {
      if (!disposed && wakeWordEnabled && !loopRef.current.isVoiceCall && !busyRef.current) {
        restartTimer = setTimeout(() => {
          if (disposed) return;
          try { wakeRec.start(); } catch { /* ignore */ }
        }, 400);
      }
    };

    wakeRec.onerror = (ev) => {
      if (ev.error === 'not-allowed') {
        setWakeWordEnabled(false);
        try { localStorage.setItem('voxa_wake_word', 'false'); } catch { /* ignore */ }
        showToast('Microphone permission needed for "Hey Voxa" wake word.', 'warning');
      }
    };

    wakeRecRef.current = wakeRec;
    try { wakeRec.start(); } catch { /* ignore */ }

    return () => {
      disposed = true;
      if (restartTimer) clearTimeout(restartTimer);
      wakeRec.onresult = null;
      wakeRec.onend = null;
      wakeRec.onerror = null;
      try { wakeRec.abort(); } catch { /* ignore */ }
      if (wakeRecRef.current === wakeRec) wakeRecRef.current = null;
    };
  }, [activeModal, phase, showToast, startListeningInput, startSilenceTimer, wakeWordEnabled]);

  const handleSelectThread = useCallback((thread) => {
    if (!thread) return;
    stopBargeInMonitor();
    stopMicMeter();
    stopAudioPlayback();
    clearSilenceTimers();
    loopRef.current.isVoiceCall = false;
    loopRef.current.isBotSpeaking = false;
    busyRef.current = false;

    const allTurns = Array.isArray(thread.turns) ? thread.turns : [];
    const lastTurn = allTurns[allTurns.length - 1] || null;
    const earlierTurns = allTurns.slice(0, -1);

    setActiveThreadId(thread.id);
    activeThreadIdRef.current = thread.id;
    lastCompletedTurnRef.current = lastTurn
      ? { id: lastTurn.id, prompt: lastTurn.prompt, response: lastTurn.response, card: lastTurn.card || null }
      : null;
    setSessionTurns(earlierTurns);
    setShowGreeting(!lastTurn);
    setShowQuery(Boolean(lastTurn));
    setRibbonSplit(Boolean(lastTurn));
    setPhase(lastTurn ? PHASES.RESPONDING : PHASES.IDLE);
    setIsAudioSynced(false);
    setTyping(false);
    setFailedPrompt(null);
    setCurrentCard(lastTurn?.card || null);
    if (lastTurn?.card) setCardSeq((s) => s + 1);
    setCurrentPrompt(lastTurn?.prompt || "");
    setCurrentResponse(lastTurn?.response || "");
  }, [clearSilenceTimers, stopAudioPlayback, stopBargeInMonitor, stopMicMeter]);

  const handleRestoreTurn = useCallback((turn) => {
    if (!turn || busyRef.current) return;
    stopBargeInMonitor();
    stopAudioPlayback();
    clearSilenceTimers();
    loopRef.current.isBotSpeaking = false;

    const currentSnapshot = lastCompletedTurnRef.current;
    setSessionTurns((prev) => {
      const withoutClicked = prev.filter((item) => item.id !== turn.id);
      if (
        currentSnapshot?.prompt
        && currentSnapshot?.response
        && currentSnapshot.id !== turn.id
      ) {
        const snapshotId = currentSnapshot.id || `turn-${Date.now()}`;
        return [...withoutClicked.filter((item) => item.id !== snapshotId).slice(-11), { ...currentSnapshot, id: snapshotId }];
      }
      return withoutClicked;
    });

    lastCompletedTurnRef.current = {
      id: turn.id,
      prompt: turn.prompt,
      response: turn.response,
      card: turn.card || null,
    };
    setShowGreeting(false);
    setShowQuery(true);
    setRibbonSplit(true);
    setPhase(PHASES.RESPONDING);
    setIsInterimTranscript(false);
    setIsAudioSynced(false);
    setTyping(false);
    setFailedPrompt(null);
    setCurrentPrompt(turn.prompt || "");
    setCurrentResponse(turn.response || "");
    setCurrentCard(turn.card || null);
    if (turn.card) setCardSeq((s) => s + 1);
  }, [clearSilenceTimers, stopAudioPlayback, stopBargeInMonitor]);

  const handleNewThread = useCallback(() => {
    setActiveThreadId(null);
    activeThreadIdRef.current = null;
    setAttachedDoc(null);
    endCall();
  }, [endCall]);

  const handleDeleteThread = useCallback((threadId) => {
    const next = deleteThreadById(threadId);
    setThreads(next);
    if (activeThreadIdRef.current === threadId) {
      setActiveThreadId(null);
      activeThreadIdRef.current = null;
    }
  }, []);

  const handleOrbTap = useCallback(() => {
    if (loopRef.current.isBotSpeaking || busyRef.current) {
      interruptBotAndListen();
      return;
    }
    if (whisperStateRef.current.active && whisperStateRef.current.hasSpoken) {
      stopWhisperCapture(false);
      return;
    }
    if (loopRef.current.isVoiceCall) {
      endCall();
    } else {
      const useWhisper = shouldUseWhisper();
      if (!useWhisper && !micRef.current) {
        showToast("Microphone voice input is unavailable in this browser.", "error");
        return;
      }

      loopRef.current.isVoiceCall = true;
      loopRef.current.isBotSpeaking = false;
      loopRef.current.pendingHangup = false;
      if (!isAppMutedRef.current) playListenStartCue();
      setPhase(PHASES.LISTENING);
      setIsInterimTranscript(false);
      setFailedPrompt(null);
      setShowGreeting(false);
      setRibbonSplit(true);
      setShowQuery(true);
      setCurrentPrompt("Listening...");
      setCurrentResponse("");
      setCurrentCard(null);
      stopAudioPlayback();
      startListeningInput();
      startSilenceTimer();
    }
  }, [endCall, interruptBotAndListen, shouldUseWhisper, showToast, startListeningInput, startSilenceTimer, stopAudioPlayback, stopWhisperCapture]);

  const runQuery = async (q) => {
    if (busyRef.current) return;
    busyRef.current = true;

    if (lastCompletedTurnRef.current?.prompt && lastCompletedTurnRef.current?.response) {
      const prevTurn = lastCompletedTurnRef.current;
      lastCompletedTurnRef.current = null;
      setSessionTurns((prev) => [...prev.slice(-11), { id: `${Date.now()}-${prev.length}`, ...prevTurn }]);
    }

    loopRef.current.isBotSpeaking = true;
    clearSilenceTimers();
    stopMicMeter();
    stopWhisperCapture(true);
    stopAudioPlayback();
    if (micRef.current) { try { micRef.current.abort(); } catch { /* ignore */ } }

    if (q && typeof q === 'string' && isExplicitHangupPhrase(q)) {
      loopRef.current.pendingHangup = true;
    }

    const promptLabel = q || "Analyze this image";
    setPhase(PHASES.PROCESSING);
    setIsInterimTranscript(false);
    setFailedPrompt(null);
    setShowGreeting(false);
    setRibbonSplit(true);
    setShowQuery(true);
    setTyping(false);
    setCurrentPrompt(promptLabel);
    setCurrentResponse("Thinking...");
    setCurrentCard(null);

    let finalImage = uploadedImageRef.current;
    if (finalImage) {
      setUploadedImage(null);
      uploadedImageRef.current = null;
    }

    // Capture crisp frame from Webcam if Spatial Camera mode is open
    if (!finalImage && cameraModeRef.current) {
      try {
        const videoElement = videoRef.current || document.getElementById("voxa-camera-feed");
        if (videoElement && videoElement.videoWidth) {
          if (!captureCanvasRef.current) {
            captureCanvasRef.current = document.createElement("canvas");
          }
          const canvas = captureCanvasRef.current;
          const MAX_WIDTH = 800;
          const scale = Math.min(1, MAX_WIDTH / videoElement.videoWidth);
          const nextW = Math.round(videoElement.videoWidth * scale);
          const nextH = Math.round(videoElement.videoHeight * scale);
          if (canvas.width !== nextW) canvas.width = nextW;
          if (canvas.height !== nextH) canvas.height = nextH;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = "high";
            ctx.drawImage(videoElement, 0, 0, canvas.width, canvas.height);
          }
          finalImage = canvas.toDataURL("image/jpeg", 0.75);
        }
      } catch (err) { console.error("Image capture failed:", err); }
    }

    // Capture crisp detail-preserving frame from Shared Screen if Screen Share mode is active
    if (!finalImage && screenShareModeRef.current && screenVideoRef.current?.videoWidth) {
      try {
        const vid = screenVideoRef.current;
        if (!screenCaptureCanvasRef.current) {
          screenCaptureCanvasRef.current = document.createElement("canvas");
        }
        const canvas = screenCaptureCanvasRef.current;
        const MAX_WIDTH = 1280;
        const scale = Math.min(1, MAX_WIDTH / vid.videoWidth);
        const nextW = Math.round(vid.videoWidth * scale);
        const nextH = Math.round(vid.videoHeight * scale);
        if (canvas.width !== nextW) canvas.width = nextW;
        if (canvas.height !== nextH) canvas.height = nextH;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = "high";
          ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
        }
        finalImage = canvas.toDataURL("image/jpeg", 0.8);
      } catch (err) { console.error("Screen capture failed:", err); }
    }

    let currentToken = null;
    try { currentToken = localStorage.getItem('voxa_token'); } catch { /* Private browsing mode */ }

    const queryController = new AbortController();
    activeAbortRef.current = queryController;

    audioQueueRef.current = [];
    isPlayingAudioRef.current = false;
    streamFinishedRef.current = false;
    audioStartedRef.current = false;
    fullResponseTextRef.current = "";
    responseTimelineRef.current = null;
    pendingCardRef.current = null;
    cardRevealedRef.current = false;
    heldFallbackRevealedRef.current = false;
    activeChunkRef.current = null;
    lastSyncedLenRef.current = 0;
    setIsAudioSynced(false);
    stopAudioTextSync();
    let streamErrored = false;
    let latestResponseText = "";

    try {
      await streamChatResponse(
        {
          prompt: q,
          image: finalImage,
          voice: selectedVoiceRef.current,
          mood: userMoodRef.current,
          mode: assistantModeRef.current,
          documentContext: attachedDocRef.current,
          token: currentToken,
          signal: queryController.signal,
        },
        {
          onStatus: (text) => {
            let cleanStream = text.replace("SYSTEM_DIRECTIVE_DO_NOT_PARAPHRASE: ", "");
            if (cleanStream.includes('||CARD:')) cleanStream = cleanStream.split('||CARD:')[0];
            if (cleanStream.includes('{"league"')) cleanStream = cleanStream.split('{"league"')[0];
            setCurrentResponse(cleanStream);

            if (
              !isAppMutedRef.current
              && !audioStartedRef.current
              && !fillerTimerRef.current
              && !fillerSpokenRef.current
              && /fetching|scanning|contacting|checking|searching|finding|preparing|analyzing/i.test(cleanStream)
              && 'speechSynthesis' in window
            ) {
              fillerTimerRef.current = setTimeout(() => {
                fillerTimerRef.current = null;
                if (audioStartedRef.current || fullResponseTextRef.current || queryController.signal.aborted || isAppMutedRef.current) return;
                try {
                  const cues = ['Let me check...', 'One second...', 'Checking that now...'];
                  const line = cues[Math.floor(Math.random() * cues.length)];
                  const utt = new SpeechSynthesisUtterance(line);
                  utt.rate = Math.min(1.25, (voiceSpeedRef.current || 1) * 1.05);
                  utt.volume = 0.72;
                  fillerSpokenRef.current = true;
                  window.speechSynthesis.speak(utt);
                } catch { /* ignore */ }
              }, 1150);
            }
          },
          onText: (text, card) => {
            clearThinkingFiller();
            const isSystemAction = card?.type?.toLowerCase() === 'system_action';
            if (isSystemAction && card.command?.toLowerCase() === 'camera_off') {
              setIsCameraMode(false);
            }
            if (
              card?.type?.toLowerCase() === 'receipt'
              && /Reminder Saved/i.test(String(card.message || ''))
              && typeof Notification !== 'undefined'
              && Notification.permission === 'default'
            ) {
              Notification.requestPermission().catch(() => {});
            }
            const finalText = isSystemAction
              ? (text || "Alright.")
              : (text || (card ? "Here is the information you requested." : ""));

            latestResponseText = finalText;
            fullResponseTextRef.current = finalText;
            if (finalText) {
              const turnCard = isSystemAction ? null : (card || null);
              const turnId = `${Date.now()}`;
              const completedTurn = { id: turnId, prompt: promptLabel, response: finalText, card: turnCard };
              lastCompletedTurnRef.current = completedTurn;
              const fullList = [...sessionTurnsRef.current, completedTurn];
              const saved = upsertThread({ threadId: activeThreadIdRef.current, turns: fullList });
              if (saved.threadId) {
                activeThreadIdRef.current = saved.threadId;
                setActiveThreadId(saved.threadId);
              }
              setThreads(saved.threads);
            }
            responseTimelineRef.current = buildWeightedTimeline(finalText);
            pendingCardRef.current = isSystemAction ? null : (card || null);
            cardRevealedRef.current = false;
            heldFallbackRevealedRef.current = false;
            lastSyncedLenRef.current = 0;
            revealPendingCardOnce();

            if (isAppMutedRef.current || !finalText) {
              setPhase(PHASES.RESPONDING);
              setIsAudioSynced(false);
              setCurrentResponse(finalText);
              revealPendingCardOnce();
              setTyping(Boolean(finalText));
              return;
            }

            playReplyReadyCue();
            if (syncHoldTimerRef.current) clearTimeout(syncHoldTimerRef.current);
            syncHoldTimerRef.current = setTimeout(() => {
              syncHoldTimerRef.current = null;
              if (!audioStartedRef.current && !queryController.signal.aborted) {
                heldFallbackRevealedRef.current = true;
                setPhase(PHASES.RESPONDING);
                setIsAudioSynced(false);
                setCurrentResponse(finalText);
                revealPendingCardOnce();
                setTyping(true);
              }
            }, 2200);
          },
          onAudioChunk: (audio, meta) => {
            enqueueAudioChunk(audio, meta);
          },
          onAudio: (audio) => {
            enqueueAudioChunk(audio);
          },
          onMemory: ({ id, fact }) => {
            if (!id || !fact) return;
            const shortFact = fact.length > 54 ? `${fact.slice(0, 54).trim()}…` : fact;
            showToast(`Remembered: ${shortFact}`, 'info', {
              label: 'Undo',
              onClick: async () => {
                try {
                  const token = currentToken || localStorage.getItem('voxa_token');
                  if (token) await deleteMemoryById(id, token);
                  showToast('Memory removed.', 'info');
                } catch {
                  showToast('Could not remove memory.', 'error');
                }
              },
            });
          },
          onError: (text) => {
            streamErrored = true;
            lastCompletedTurnRef.current = null;
            stopAudioTextSync();
            setIsAudioSynced(false);
            setPhase(PHASES.RESPONDING);
            setCurrentResponse(text);
            setFailedPrompt(q || null);
            setTyping(false);
            triggerVoiceContinuation();
          },
          onUnauthorized: () => {
            onLogout?.();
          }
        }
      );

      streamFinishedRef.current = true;

      if (audioStartedRef.current) {
        if (!isPlayingAudioRef.current && audioQueueRef.current.length === 0 && !queryController.signal.aborted) {
          if (fullResponseTextRef.current) {
            lastSyncedLenRef.current = fullResponseTextRef.current.length;
            setCurrentResponse(fullResponseTextRef.current);
          }
          setTyping(false);
          triggerVoiceContinuation();
        }
      } else if (!streamErrored && !queryController.signal.aborted) {
        if (syncHoldTimerRef.current) {
          clearTimeout(syncHoldTimerRef.current);
          syncHoldTimerRef.current = null;
        }
        setPhase(PHASES.RESPONDING);
        revealPendingCardOnce();

        if (!isAppMutedRef.current && latestResponseText && 'speechSynthesis' in window) {
          try {
            window.speechSynthesis.cancel();
            const utterance = new SpeechSynthesisUtterance(latestResponseText);
            utterance.rate = voiceSpeedRef.current || 1;
            const voices = availableVoicesRef.current || [];
            const enVoices = voices.filter((v) => /^en/i.test(v.lang));
            if (enVoices.length > 0) {
              const pref = selectedVoiceRef.current;
              const wantMale = pref === 'male' || pref === 'british';
              const ranked = [...enVoices].sort((a, b) => {
                const scoreVoice = (v) => {
                  let s = 0;
                  if (/natural|neural|google|microsoft/i.test(v.name)) s += 4;
                  const isMaleVoice = /male|david|mark|daniel|george|guy|ryan|andrew|alex/i.test(v.name);
                  const isFemaleVoice = /female|samantha|victoria|zira|karen|aria|jenny|ava|neerja/i.test(v.name);
                  if (wantMale ? isMaleVoice : isFemaleVoice) s += 3;
                  if (pref === 'british' && /en-GB|British|Ryan|George|Daniel/i.test(`${v.lang} ${v.name}`)) s += 2;
                  if (pref === 'indian' && /en-IN|India|Neerja|Ravi/i.test(`${v.lang} ${v.name}`)) s += 2;
                  return s;
                };
                return scoreVoice(b) - scoreVoice(a);
              });
              utterance.voice = ranked[0] || enVoices[0];
            }

            let boundaryFired = false;
            if (!heldFallbackRevealedRef.current) {
              setIsAudioSynced(true);
              setCurrentResponse('');
              setTyping(true);
            }

            utterance.onboundary = (event) => {
              if (heldFallbackRevealedRef.current || typeof event.charIndex !== 'number') return;
              boundaryFired = true;
              if (speechFallbackTimerRef.current) {
                clearTimeout(speechFallbackTimerRef.current);
                speechFallbackTimerRef.current = null;
              }
              const sliceEnd = Math.min(
                latestResponseText.length,
                event.charIndex + (event.charLength || 1)
              );
              if (sliceEnd > lastSyncedLenRef.current) {
                lastSyncedLenRef.current = sliceEnd;
                setCurrentResponse(latestResponseText.slice(0, sliceEnd));
              }
            };

            speechFallbackTimerRef.current = setTimeout(() => {
              speechFallbackTimerRef.current = null;
              if (!boundaryFired && !heldFallbackRevealedRef.current && !queryController.signal.aborted) {
                heldFallbackRevealedRef.current = true;
                setIsAudioSynced(false);
                setCurrentResponse(latestResponseText);
                setTyping(true);
              }
            }, 450);

            let finished = false;
            const done = () => {
              if (finished) return;
              finished = true;
              if (speechFallbackTimerRef.current) {
                clearTimeout(speechFallbackTimerRef.current);
                speechFallbackTimerRef.current = null;
              }
              lastSyncedLenRef.current = latestResponseText.length;
              setCurrentResponse(latestResponseText);
              setTyping(false);
              triggerVoiceContinuation();
            };
            utterance.onend = done;
            utterance.onerror = done;
            window.speechSynthesis.speak(utterance);
          } catch {
            setIsAudioSynced(false);
            setCurrentResponse(latestResponseText);
            setTyping(false);
            triggerVoiceContinuation();
          }
        } else {
          setIsAudioSynced(false);
          setCurrentResponse(latestResponseText);
          setTyping(Boolean(latestResponseText));
          triggerVoiceContinuation();
        }
      }
    } finally {
      if (activeAbortRef.current === queryController) {
        activeAbortRef.current = null;
      }
      busyRef.current = false;
    }
  };

  useEffect(() => { runQueryRef.current = runQuery; });

  const handleTextSubmit = useCallback(() => {
    const q = inputValueRef.current.trim();
    if ((!q && !uploadedImageRef.current && !attachedDocRef.current) || loopRef.current.isBotSpeaking || busyRef.current) return;
    const effectiveQ = q || (attachedDocRef.current ? `Summarize ${attachedDocRef.current.name}` : "");
    setInputValue("");
    inputValueRef.current = "";
    setShowInput(false);
    loopRef.current.isVoiceCall = false;
    loopRef.current.pendingHangup = false;
    clearSilenceTimers();
    if (micRef.current) { try { micRef.current.stop(); } catch { /* ignore */ } }
    runQueryRef.current?.(effectiveQ);
  }, [clearSilenceTimers]);

  const handleRandomQuerySelect = useCallback((query) => { setInputValue(query); setShowInput(true); }, []);
  const handleTypingDone = useCallback(() => { setTyping(false); }, []);
  const handleAudioRef = useCallback((node) => { if (node) loopRef.current.audioPlayer = node; }, []);
  const handleAudioEnd = useCallback(() => {
    playNextAudioChunk();
  }, [playNextAudioChunk]);

  const followUps = useMemo(() => {
    if (phase !== PHASES.RESPONDING || typing) return [];
    return getFollowUpSuggestions({
      card: currentCard,
      prompt: currentPrompt,
      response: currentResponse,
    });
  }, [phase, typing, currentCard, currentPrompt, currentResponse]);

  const handleFollowUpSelect = useCallback((chipText) => {
    const q = String(chipText || '').trim();
    if (!q || busyRef.current) return;
    stopBargeInMonitor();
    stopMicMeter();
    stopAudioPlayback();
    loopRef.current.isBotSpeaking = false;
    loopRef.current.pendingHangup = false;
    clearSilenceTimers();
    if (micRef.current) { try { micRef.current.stop(); } catch { /* ignore */ } }
    runQueryRef.current?.(q);
  }, [clearSilenceTimers, stopAudioPlayback, stopBargeInMonitor, stopMicMeter]);

  const handleRetryLast = useCallback((retryText) => {
    setFailedPrompt(null);
    handleFollowUpSelect(retryText);
  }, [handleFollowUpSelect]);

  // ⌨️ Desktop Power Shortcuts: Space (talk/interrupt), Esc (interrupt/close), / (type)
  useEffect(() => {
    const isEditableTarget = (el) => {
      if (!el) return false;
      const tag = el.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
    };

    const onKeyDown = (e) => {
      if (activeModal !== null || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape') {
        if (loopRef.current.isBotSpeaking || busyRef.current) {
          e.preventDefault();
          interruptBotAndListen();
        } else if (loopRef.current.isVoiceCall) {
          e.preventDefault();
          endCall();
        } else if (showInput) {
          e.preventDefault();
          setShowInput(false);
        }
        return;
      }
      if (isEditableTarget(e.target)) return;

      if (e.key === '/') {
        e.preventDefault();
        setShowInput(true);
      } else if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        handleOrbTap();
      }
    };

    const onKeyUp = (e) => {
      if (activeModal !== null || isEditableTarget(e.target)) return;
      if (e.code === 'Space' && whisperStateRef.current.active && whisperStateRef.current.hasSpoken) {
        stopWhisperCapture(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [activeModal, endCall, handleOrbTap, interruptBotAndListen, showInput, stopWhisperCapture]);

  return (
    <div style={{ position: "fixed", inset: 0, width: "100vw", height: "100dvh", background: "#000", overflow: "hidden", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif", WebkitFontSmoothing: "antialiased", MozOsxFontSmoothing: "grayscale", WebkitTextSizeAdjust: "100%" }}>
      <GlobalStyles />
      <audio ref={handleAudioRef} style={{ display: "none" }} onEnded={handleAudioEnd} />
      <video ref={screenVideoRef} autoPlay muted playsInline style={{ display: "none" }} />

      <AnimatePresence>
        {toast && (
          <motion.div
            key="voxa-toast"
            initial={{ opacity: 0, y: -14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.96 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className={isDark ? "voxa-liquid-glass-dark" : "voxa-liquid-glass-light"}
            style={{
              position: "fixed",
              top: "calc(env(safe-area-inset-top, 12px) + 64px)",
              left: "50%",
              transform: "translateX(-50%)",
              zIndex: 120,
              display: "flex",
              alignItems: "center",
              gap: 12,
              padding: "10px 16px",
              borderRadius: 999,
              border: toast.tone === 'error'
                ? "1px solid rgba(244,63,94,0.5)"
                : toast.tone === 'warning'
                  ? "1px solid rgba(245,158,11,0.5)"
                  : `1px solid ${theme.navBorder}`,
              color: theme.text,
              fontSize: 13,
              fontWeight: 500,
              maxWidth: "min(92vw, 480px)",
              boxShadow: "0 14px 36px rgba(0,0,0,0.32)",
            }}
          >
            <span>{toast.message}</span>
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  const fn = toast.action.onClick;
                  setToast(null);
                  fn?.();
                }}
                style={{
                  background: "rgba(124,58,237,0.22)",
                  border: "1px solid rgba(167,139,250,0.45)",
                  color: "#c4b5fd",
                  borderRadius: 999,
                  padding: "3px 10px",
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: "pointer",
                  fontFamily: "inherit",
                  whiteSpace: "nowrap",
                }}
              >
                {toast.action.label}
              </button>
            )}
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
              style={{ background: "none", border: "none", color: theme.textMuted, cursor: "pointer", fontSize: 13, padding: 0 }}
            >
              ✕
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {dueReminders.length > 0 && (
          <motion.div
            key="voxa-reminder-alert"
            initial={{ opacity: 0, y: -18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.96 }}
            className={isDark ? "voxa-liquid-glass-dark" : "voxa-liquid-glass-light"}
            style={{
              position: "fixed",
              top: "calc(env(safe-area-inset-top, 12px) + 114px)",
              left: "50%",
              transform: "translateX(-50%)",
              zIndex: 118,
              display: "flex",
              flexDirection: "column",
              gap: 8,
              padding: "12px 16px",
              borderRadius: 22,
              border: "1px solid rgba(167,139,250,0.55)",
              boxShadow: "0 18px 44px rgba(0,0,0,0.38)",
              width: "min(92vw, 420px)",
            }}
          >
            {dueReminders.map((rem) => (
              <div key={rem._id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "#a78bfa" }}>
                    🔔 Reminder Due
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 500, color: theme.text, marginTop: 2, wordBreak: "break-word" }}>
                    {rem.task}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDismissReminder(rem._id)}
                  className="voxa-liquid-btn voxa-liquid-glass-accent"
                  style={{ padding: "6px 12px", borderRadius: 999, fontSize: 12, fontWeight: 600, cursor: "pointer", flexShrink: 0, fontFamily: "inherit" }}
                >
                  Done
                </button>
              </div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {showOnboarding && (
        <Suspense fallback={null}>
          <OnboardingModal isOpen={showOnboarding} onClose={handleCloseOnboarding} isDark={isDark} theme={theme} />
        </Suspense>
      )}

      {(hasOpenedCamera || isCameraMode) && (
        <Suspense fallback={null}>
          <SpatialCameraWindow isActive={isCameraMode} onClose={handleCloseCamera} videoRef={videoRef} onEmotionDetected={setUserMood} onDocumentScanned={handleDocumentScanned} />
        </Suspense>
      )}

      {activeModal && (
        <div
          onClick={handleCloseModal}
          style={{ position: "fixed", inset: 0, zIndex: 50, cursor: "pointer", background: "rgba(0,0,0,0.25)" }}
        />
      )}

      {(hasOpenedModal || activeModal) && (
        <Suspense fallback={null}>
          <ModalManager
            activeModal={activeModal}
            setActiveModal={handleOpenModal}
            isDark={isDark}
            theme={theme}
            user={user}
            userName={userName}
            setUserName={setUserName}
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
            threads={threads}
            activeThreadId={activeThreadId}
            onSelectThread={handleSelectThread}
            onNewThread={handleNewThread}
            onDeleteThread={handleDeleteThread}
          />
        </Suspense>
      )}

      <motion.div animate={{ scale: isAppMuted ? 0.90 : 1, y: isAppMuted ? -15 : 0, opacity: activeModal ? 0.35 : 1, filter: activeModal ? "blur(12px)" : "blur(0px)", borderRadius: isAppMuted ? 44 : 0 }} transition={{ type: "spring", stiffness: 220, damping: 30 }} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", zIndex: 10, background: theme.bg, overflow: "hidden", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", pointerEvents: isAppMuted ? "none" : "auto" }}>
        <div style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 1, background: `radial-gradient(ellipse 80% 60% at 50% 70%, ${theme.radialGlow} 0%, transparent 72%)`, transition: "background 0.7s" }} />

        <WaveCanvas phase={phase} ribbonSplit={effectiveSplit} isAppMuted={isAppMuted} />

        <Navbar theme={theme} isDark={isDark} onToggleTheme={handleToggleTheme} ribbonSplit={effectiveSplit} isAppMuted={isAppMuted} isCameraMode={isCameraMode} onOpenModal={handleOpenModal} onOpenGuide={() => setShowOnboarding(true)} canInstallPwa={Boolean(pwaInstallPrompt)} onInstallPwa={handleInstallPwa} activeModal={activeModal} onLogout={onLogout} />

        <ChatDisplay
          theme={theme}
          showGreeting={showGreeting}
          isCameraMode={isCameraMode}
          greetingText={greetingText}
          userName={userName}
          handleRandomQuerySelect={handleRandomQuerySelect}
          showQuery={showQuery}
          effectiveSplit={effectiveSplit}
          currentPrompt={currentPrompt}
          isInterimTranscript={isInterimTranscript}
          currentResponse={currentResponse}
          phase={phase}
          typing={typing}
          handleTypingDone={handleTypingDone}
          currentCard={currentCard}
          cardSeq={cardSeq}
          isAudioSynced={isAudioSynced}
          followUps={followUps}
          onFollowUpSelect={handleFollowUpSelect}
          sessionTurns={sessionTurns}
          onRestoreTurn={handleRestoreTurn}
          failedPrompt={failedPrompt}
          onRetryLast={handleRetryLast}
        />

        <ActionDock
          theme={theme}
          showInput={showInput}
          isCameraMode={isCameraMode}
          uploadedImage={uploadedImage}
          setUploadedImage={setUploadedImage}
          attachedDoc={attachedDoc}
          setAttachedDoc={setAttachedDoc}
          fileInputRef={fileInputRef}
          handleFileChange={handleFileChange}
          inputValue={inputValue}
          setInputValue={setInputValue}
          handleTextSubmit={handleTextSubmit}
          setIsDockHovered={setIsDockHovered}
          isDockExpanded={isDockExpanded}
          setShowInput={setShowInput}
          phase={phase}
          handleOrbTap={handleOrbTap}
          onOpenCamera={handleOpenCamera}
          isAppMuted={isAppMuted}
          isScreenShareMode={isScreenShareMode}
          onToggleScreenShare={toggleScreenShare}
          canScreenShare={canScreenShare}
          audioLevel={audioLevelMV}
          isTouchDevice={isTouchDevice}
        />
      </motion.div>
    </div>
  );
}