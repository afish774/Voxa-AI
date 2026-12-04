import { useState, useEffect, useRef, useCallback, lazy, Suspense } from "react";
import { motion } from "framer-motion";

import { PHASES, THEMES } from "./config/constants";
import { streamChatResponse } from "./services/apiStream";
import GlobalStyles from "./components/layout/GlobalStyles";
import WaveCanvas from "./components/visuals/WaveCanvas";
import Navbar from "./components/layout/Navbar";
import ChatDisplay from "./components/layout/ChatDisplay";
import ActionDock from "./components/layout/ActionDock";

import './index.css';

const SpatialCameraWindow = lazy(() => import("./components/camera/SpatialCameraWindow"));
const ModalManager = lazy(() => import("./components/modals/ModalManager"));
const LandingPage = lazy(() => import("./LandingPage"));
const AuthPage = lazy(() => import("./AuthPage"));

const isNightTimeNow = () => {
  const h = new Date().getHours();
  return h < 6 || h >= 19;
};

const RouteFallback = () => (
  <div style={{ position: "fixed", inset: 0, background: isNightTimeNow() ? "#05050a" : "#fdfdfd" }} />
);

// ═══════════════════════════════════════════════════════════════════════════════
// 🛡️ TITANIUM AUTH — App.jsx
// ═══════════════════════════════════════════════════════════════════════════════

export function VoxaRoot({ initialUser, initialError, initialAuthIntent }) {
  const [user, setUser] = useState(initialUser);
  const [authIntent, setAuthIntent] = useState(initialAuthIntent || null);
  const [authMode, setAuthMode] = useState(initialAuthIntent?.mode || null);

  useEffect(() => {
    if (initialError) {
      const t = setTimeout(() => alert(`Login Failed: ${initialError}. Please check the backend logs.`), 0);
      return () => clearTimeout(t);
    }
  }, [initialError]);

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

  const [phase, setPhase] = useState(PHASES.IDLE);
  const [currentPrompt, setCurrentPrompt] = useState("");
  const [currentResponse, setCurrentResponse] = useState("");
  const [currentCard, setCurrentCard] = useState(null);
  const [cardSeq, setCardSeq] = useState(0);
  const [typing, setTyping] = useState(false);
  const [inputValue, setInputValue] = useState("");
  const [showInput, setShowInput] = useState(false);
  const [isCameraMode, setIsCameraMode] = useState(false);
  const [hasOpenedCamera, setHasOpenedCamera] = useState(false);
  const [activeModal, setActiveModal] = useState(null);
  const [hasOpenedModal, setHasOpenedModal] = useState(false);
  const [isDockHovered, setIsDockHovered] = useState(false);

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

  const loopRef = useRef({ isVoiceCall: false, isBotSpeaking: false, pendingHangup: false, silenceTimer: null, audioPlayer: null });
  const micRef = useRef(null);
  const videoRef = useRef(null);
  const cameraModeRef = useRef(false);
  const availableVoicesRef = useRef([]);
  const activeAbortRef = useRef(null);
  const audioEndTimerRef = useRef(null);
  const captureCanvasRef = useRef(null);
  const inputValueRef = useRef("");

  // 🛠️ SURGICAL FIX: [V-05] Concurrency guard — prevents double-fire race conditions
  const busyRef = useRef(false);

  // 🛠️ SURGICAL FIX: [V-07] Ref mirrors for state used inside callbacks.
  const uploadedImageRef = useRef(null);
  const userMoodRef = useRef("neutral");
  const selectedVoiceRef = useRef(selectedVoice);
  const isAppMutedRef = useRef(false);
  const runQueryRef = useRef(null);

  const theme = isDark ? THEMES.dark : THEMES.light;
  const isDockExpanded = isDockHovered || showInput;
  const isAppMuted = activeModal !== null;
  const effectiveSplit = ribbonSplit || isCameraMode;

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
  useEffect(() => { userMoodRef.current = userMood; }, [userMood]);
  useEffect(() => { selectedVoiceRef.current = selectedVoice; }, [selectedVoice]);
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

  const handleFileChange = useCallback((e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => setUploadedImage(reader.result);
    reader.readAsDataURL(file);
    e.target.value = '';
  }, []);

  const endCall = useCallback(() => {
    loopRef.current.isVoiceCall = false;
    loopRef.current.isBotSpeaking = false;
    loopRef.current.pendingHangup = false;
    busyRef.current = false;
    if (activeAbortRef.current) {
      activeAbortRef.current.abort();
      activeAbortRef.current = null;
    }
    if (audioEndTimerRef.current) {
      clearTimeout(audioEndTimerRef.current);
      audioEndTimerRef.current = null;
    }
    if (loopRef.current.silenceTimer) clearTimeout(loopRef.current.silenceTimer);
    if (micRef.current) { try { micRef.current.stop(); } catch { /* ignore */ } }
    if (loopRef.current.audioPlayer) {
      try {
        loopRef.current.audioPlayer.pause();
        loopRef.current.audioPlayer.currentTime = 0;
      } catch { /* ignore */ }
    }
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setPhase(PHASES.IDLE);
    setCurrentCard(null);
    setShowQuery(false);
    setShowGreeting(true);
    setRibbonSplit(false);
    setIsCameraMode(false);
  }, []);

  useEffect(() => {
    const loop = loopRef.current;
    return () => {
      activeAbortRef.current?.abort();
      if (audioEndTimerRef.current) clearTimeout(audioEndTimerRef.current);
      if (loop.silenceTimer) clearTimeout(loop.silenceTimer);
    };
  }, []);

  const startSilenceTimer = useCallback(() => {
    if (loopRef.current.silenceTimer) clearTimeout(loopRef.current.silenceTimer);
    loopRef.current.silenceTimer = setTimeout(() => { endCall(); }, 15000);
  }, [endCall]);

  const triggerVoiceContinuation = useCallback(() => {
    loopRef.current.isBotSpeaking = false;
    if (loopRef.current.pendingHangup) {
      endCall();
    } else if (loopRef.current.isVoiceCall) {
      setPhase(PHASES.LISTENING);
      setCurrentPrompt("Listening...");
      setCurrentResponse("");
      if (micRef.current) {
        try {
          micRef.current.start();
        } catch (err) {
          console.error("❌ Failed to restart microphone after TTS:", err);
        }
      }
      startSilenceTimer();
    }
  }, [endCall, startSilenceTimer]);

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
    rec.interimResults = false;
    rec.lang = 'en-US';

    rec.onstart = () => {
      if (!disposed && loopRef.current.isVoiceCall && !loopRef.current.isBotSpeaking) {
        setPhase(PHASES.LISTENING);
        setCurrentPrompt("Listening...");
        startSilenceTimer();
      }
    };

    rec.onresult = (e) => {
      const transcript = e.results[e.results.length - 1][0].transcript.trim();
      if (!transcript) return;
      startSilenceTimer();
      if (loopRef.current.isBotSpeaking) return;
      if (runQueryRef.current) runQueryRef.current(transcript);
    };

    rec.onerror = (event) => {
      console.error("🎤 Microphone Error:", event.error);
      if (event.error === 'not-allowed') {
        alert("Microphone access denied! Please click the lock icon in your URL bar and allow microphone access.");
      }
    };

    rec.onend = () => {
      if (!disposed && loopRef.current.isVoiceCall && !loopRef.current.isBotSpeaking) {
        restartTimer = setTimeout(() => {
          if (disposed || !loopRef.current.isVoiceCall || loopRef.current.isBotSpeaking) return;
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
  }, [startSilenceTimer]);

  const handleOrbTap = useCallback(() => {
    if (loopRef.current.isBotSpeaking) return;
    if (loopRef.current.isVoiceCall) {
      endCall();
    } else {
      if (!micRef.current) {
        alert("Your browser does not support Voice AI. Please use Google Chrome or Microsoft Edge.");
        return;
      }

      loopRef.current.isVoiceCall = true;
      loopRef.current.isBotSpeaking = false;
      loopRef.current.pendingHangup = false;
      setPhase(PHASES.LISTENING);
      setShowGreeting(false);
      setRibbonSplit(true);
      setShowQuery(true);
      setCurrentPrompt("Listening...");
      setCurrentResponse("");
      setCurrentCard(null);
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      if (loopRef.current.audioPlayer) {
        try {
          loopRef.current.audioPlayer.pause();
          loopRef.current.audioPlayer.currentTime = 0;
        } catch { /* ignore */ }
      }

      try {
        micRef.current.start();
        console.log("🎙️ Microphone successfully opened!");
      } catch (err) {
        console.error("❌ Failed to start microphone:", err);
      }
    }
  }, [endCall]);

  const runQuery = async (q) => {
    if (busyRef.current) return;
    busyRef.current = true;

    loopRef.current.isBotSpeaking = true;
    if (loopRef.current.silenceTimer) clearTimeout(loopRef.current.silenceTimer);
    if (micRef.current) { try { micRef.current.abort(); } catch { /* ignore */ } }

    if (q && typeof q === 'string') {
      const exitRegex = /\b(okay|ok)?\s*(goodbye|bye|see ya|see you|end conversation|close the chat|close chat|that'?s it|that'?s all|stop listening|stop|exit|cancel|quit|we are done|we'?re done|no more|good night|stop the mic)\b/i;
      if (exitRegex.test(q)) loopRef.current.pendingHangup = true;
    }

    setPhase(PHASES.PROCESSING);
    setShowGreeting(false);
    setRibbonSplit(true);
    setShowQuery(true);
    setTyping(false);
    setCurrentPrompt(q || "Analyze this image");
    setCurrentResponse("Thinking...");
    setCurrentCard(null);

    let finalImage = uploadedImageRef.current;
    if (finalImage) {
      setUploadedImage(null);
      uploadedImageRef.current = null;
    }

    // Capture from Webcam if Spatial Camera mode is open
    if (cameraModeRef.current) {
      try {
        const videoElement = videoRef.current || document.getElementById("voxa-camera-feed");
        if (videoElement && videoElement.videoWidth) {
          if (!captureCanvasRef.current) {
            captureCanvasRef.current = document.createElement("canvas");
          }
          const canvas = captureCanvasRef.current;
          const MAX_WIDTH = 512;
          const scale = Math.min(1, MAX_WIDTH / videoElement.videoWidth);
          const nextW = Math.round(videoElement.videoWidth * scale);
          const nextH = Math.round(videoElement.videoHeight * scale);
          if (canvas.width !== nextW) canvas.width = nextW;
          if (canvas.height !== nextH) canvas.height = nextH;
          const ctx = canvas.getContext("2d");
          ctx?.drawImage(videoElement, 0, 0, canvas.width, canvas.height);
          finalImage = canvas.toDataURL("image/jpeg", 0.4);
        }
      } catch (err) { console.error("Image capture failed:", err); }
    }

    let currentToken = null;
    try { currentToken = localStorage.getItem('voxa_token'); } catch { /* Private browsing mode */ }

    const queryController = new AbortController();
    activeAbortRef.current = queryController;

    let audioStarted = false;
    let streamErrored = false;
    let latestResponseText = "";

    try {
      await streamChatResponse(
        { prompt: q, image: finalImage, voice: selectedVoiceRef.current, mood: userMoodRef.current, token: currentToken, signal: queryController.signal },
        {
          onStatus: (text) => {
            let cleanStream = text.replace("SYSTEM_DIRECTIVE_DO_NOT_PARAPHRASE: ", "");
            if (cleanStream.includes('||CARD:')) cleanStream = cleanStream.split('||CARD:')[0];
            if (cleanStream.includes('{"league"')) cleanStream = cleanStream.split('{"league"')[0];
            setCurrentResponse(cleanStream);
          },
          onText: (text, card) => {
            setPhase(PHASES.RESPONDING);
            if (card?.type === 'system_action') {
              if (card.command?.toLowerCase() === 'camera_off') {
                setIsCameraMode(false);
              }
              latestResponseText = text || "Alright.";
              setCurrentCard(null);
              setCurrentResponse(latestResponseText);
              setTyping(true);
              return;
            }
            let finalText = text;
            if (!finalText && card) finalText = "Here is the information you requested.";
            latestResponseText = finalText || "";
            setCurrentResponse(finalText);
            setCurrentCard(card || null);
            setCardSeq(s => s + 1);
            setTyping(true);
          },
          onAudio: (audio) => {
            if (!isAppMutedRef.current && audio && loopRef.current.audioPlayer) {
              audioStarted = true;
              loopRef.current.audioPlayer.src = `data:audio/mpeg;base64,${audio}`;
              loopRef.current.audioPlayer.play().catch(() => {
                triggerVoiceContinuation();
              });
            } else {
              triggerVoiceContinuation();
            }
          },
          onError: (text) => {
            streamErrored = true;
            setPhase(PHASES.RESPONDING);
            setCurrentResponse(text);
            triggerVoiceContinuation();
          },
          onUnauthorized: () => {
            onLogout?.();
          }
        }
      );

      if (!audioStarted && !streamErrored && !queryController.signal.aborted) {
        if (!isAppMutedRef.current && latestResponseText && 'speechSynthesis' in window) {
          try {
            window.speechSynthesis.cancel();
            const utterance = new SpeechSynthesisUtterance(latestResponseText);
            const voices = availableVoicesRef.current || [];
            const enVoices = voices.filter((v) => /^en/i.test(v.lang));
            if (enVoices.length > 0) {
              const wantMale = selectedVoiceRef.current === 'male';
              const match = enVoices.find((v) =>
                wantMale
                  ? /male|david|mark|daniel|george|guy|alex/i.test(v.name)
                  : /female|samantha|victoria|zira|karen|aria|jenny|natural/i.test(v.name)
              );
              utterance.voice = match || enVoices[0];
            }
            let finished = false;
            const done = () => {
              if (finished) return;
              finished = true;
              triggerVoiceContinuation();
            };
            utterance.onend = done;
            utterance.onerror = done;
            window.speechSynthesis.speak(utterance);
          } catch {
            triggerVoiceContinuation();
          }
        } else {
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
    if ((!q && !uploadedImageRef.current) || loopRef.current.isBotSpeaking || busyRef.current) return;
    setInputValue("");
    inputValueRef.current = "";
    setShowInput(false);
    loopRef.current.isVoiceCall = false;
    loopRef.current.pendingHangup = false;
    if (loopRef.current.silenceTimer) clearTimeout(loopRef.current.silenceTimer);
    if (micRef.current) { try { micRef.current.stop(); } catch { /* ignore */ } }
    runQueryRef.current?.(q);
  }, []);

  const handleRandomQuerySelect = useCallback((query) => { setInputValue(query); setShowInput(true); }, []);
  const handleTypingDone = useCallback(() => { setTyping(false); }, []);
  const handleAudioRef = useCallback((node) => { if (node) loopRef.current.audioPlayer = node; }, []);
  const handleAudioEnd = useCallback(() => {
    if (audioEndTimerRef.current) clearTimeout(audioEndTimerRef.current);
    audioEndTimerRef.current = setTimeout(() => {
      audioEndTimerRef.current = null;
      triggerVoiceContinuation();
    }, 500);
  }, [triggerVoiceContinuation]);

  return (
    <div style={{ position: "fixed", inset: 0, width: "100vw", height: "100dvh", background: "#000", overflow: "hidden", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif", WebkitFontSmoothing: "antialiased", MozOsxFontSmoothing: "grayscale", WebkitTextSizeAdjust: "100%" }}>
      <GlobalStyles />
      <audio ref={handleAudioRef} style={{ display: "none" }} onEnded={handleAudioEnd} />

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
          <ModalManager activeModal={activeModal} setActiveModal={handleOpenModal} isDark={isDark} theme={theme} user={user} userName={userName} setUserName={setUserName} selectedVoice={selectedVoice} setSelectedVoice={setSelectedVoice} />
        </Suspense>
      )}

      <motion.div animate={{ scale: isAppMuted ? 0.90 : 1, y: isAppMuted ? -15 : 0, opacity: activeModal ? 0.35 : 1, filter: activeModal ? "blur(12px)" : "blur(0px)", borderRadius: isAppMuted ? 44 : 0 }} transition={{ type: "spring", stiffness: 220, damping: 30 }} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", zIndex: 10, background: theme.bg, overflow: "hidden", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", pointerEvents: isAppMuted ? "none" : "auto" }}>
        <div style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 1, background: `radial-gradient(ellipse 80% 60% at 50% 70%, ${theme.radialGlow} 0%, transparent 72%)`, transition: "background 0.7s" }} />

        <WaveCanvas phase={phase} ribbonSplit={effectiveSplit} isAppMuted={isAppMuted} />

        <Navbar theme={theme} isDark={isDark} onToggleTheme={handleToggleTheme} ribbonSplit={effectiveSplit} isAppMuted={isAppMuted} isCameraMode={isCameraMode} onOpenModal={handleOpenModal} activeModal={activeModal} onLogout={onLogout} />

        <ChatDisplay theme={theme} showGreeting={showGreeting} isCameraMode={isCameraMode} greetingText={greetingText} userName={userName} handleRandomQuerySelect={handleRandomQuerySelect} showQuery={showQuery} effectiveSplit={effectiveSplit} currentPrompt={currentPrompt} currentResponse={currentResponse} phase={phase} typing={typing} handleTypingDone={handleTypingDone} currentCard={currentCard} cardSeq={cardSeq} />

        <ActionDock theme={theme} showInput={showInput} isCameraMode={isCameraMode} uploadedImage={uploadedImage} setUploadedImage={setUploadedImage} fileInputRef={fileInputRef} handleFileChange={handleFileChange} inputValue={inputValue} setInputValue={setInputValue} handleTextSubmit={handleTextSubmit} setIsDockHovered={setIsDockHovered} isDockExpanded={isDockExpanded} setShowInput={setShowInput} phase={phase} handleOrbTap={handleOrbTap} onOpenCamera={handleOpenCamera} isAppMuted={isAppMuted} />
      </motion.div>
    </div>
  );
}