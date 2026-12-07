import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Timer, CalendarDays, History, AlertTriangle, Play, Pause, RotateCcw, Plus, BellRing } from 'lucide-react';

// ============================================================================
// ⏳ CountdownWidget — Apple Watch Ultra / iOS 18 Liquid Glass Counter & Timer
// ============================================================================

const formatClock = (totalSec) => {
  const safe = Math.max(0, Math.ceil(totalSec));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
};

const playTimerCompleteChime = () => {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [880, 1174.66, 1318.51];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = ctx.currentTime + i * 0.14;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.12, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.36);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.38);
    });
    setTimeout(() => { try { ctx.close(); } catch { /* ignore */ } }, 1200);
  } catch { /* ignore */ }
};

const DIAL_TICKS = Array.from({ length: 60 }, (_, i) => ({
  idx: i,
  angle: i * 6,
  isMajor: i % 5 === 0,
}));

const LiveTimerCard = ({ label, initialSeconds }) => {
  const gradRawId = useId();
  const ringGradId = `voxa-timer-ring-${gradRawId.replace(/:/g, '')}`;

  const [totalDuration, setTotalDuration] = useState(initialSeconds);
  const [remaining, setRemaining] = useState(initialSeconds);
  const [running, setRunning] = useState(true);
  const [endTimeMs, setEndTimeMs] = useState(() => Date.now() + initialSeconds * 1000);
  const chimedRef = useRef(false);

  useEffect(() => {
    if (!running || remaining <= 0) return;
    const id = setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          setRunning(false);
          if (!chimedRef.current) {
            chimedRef.current = true;
            playTimerCompleteChime();
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running, remaining]);

  const isDone = remaining <= 0;
  const accent = isDone ? '#30D158' : running ? '#FF9F0A' : '#64D2FF';
  const accentStart = isDone ? '#6EE793' : running ? '#FFD074' : '#93E2FF';
  const accentEnd = isDone ? '#20B84A' : running ? '#FF6B00' : '#0A84FF';
  const progress = totalDuration > 0 ? Math.max(0, Math.min(1, remaining / totalDuration)) : 0;

  const size = 196;
  const cx = size / 2;
  const cy = size / 2;
  const stroke = 8.5;
  const radius = 74;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  // Leading luminous tip coordinate on the circular arc (starting from 12 o'clock clockwise)
  const tipAngleRad = (-Math.PI / 2) + (progress * 2 * Math.PI);
  const tipX = cx + radius * Math.cos(tipAngleRad);
  const tipY = cy + radius * Math.sin(tipAngleRad);

  const endsAtLabel = useMemo(() => {
    if (isDone) return 'Completed';
    if (!running) return 'Paused';
    const d = new Date(endTimeMs);
    return `Ends ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  }, [isDone, running, endTimeMs]);

  const handleToggle = () => {
    if (isDone) {
      chimedRef.current = false;
      setRemaining(totalDuration);
      setEndTimeMs(Date.now() + totalDuration * 1000);
      setRunning(true);
      return;
    }
    setRunning((r) => {
      if (!r) setEndTimeMs(Date.now() + remaining * 1000);
      return !r;
    });
  };

  const handleReset = () => {
    chimedRef.current = false;
    setTotalDuration(initialSeconds);
    setRemaining(initialSeconds);
    setEndTimeMs(Date.now() + initialSeconds * 1000);
    setRunning(false);
  };

  const handleAddMinute = () => {
    chimedRef.current = false;
    setTotalDuration((t) => t + 60);
    setRemaining((r) => {
      const next = r + 60;
      setEndTimeMs(Date.now() + next * 1000);
      return next;
    });
    setRunning(true);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20, scale: 0.97, filter: 'blur(10px)' }}
      animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
      transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
      className="relative w-full max-w-[400px] rounded-[34px] overflow-hidden mt-5"
      style={{
        background: 'linear-gradient(160deg, rgba(32, 32, 40, 0.78) 0%, rgba(14, 14, 19, 0.92) 100%)',
        backdropFilter: 'blur(38px) saturate(200%)',
        WebkitBackdropFilter: 'blur(38px) saturate(200%)',
        border: '1px solid rgba(255,255,255,0.14)',
        boxShadow: '0 30px 64px -16px rgba(0,0,0,0.68), inset 0 1px 0.5px rgba(255,255,255,0.28), inset 0 -1px 0 rgba(0,0,0,0.5)',
      }}
    >
      {/* Top Specular Liquid Glass Sheen */}
      <div
        className="absolute inset-x-0 top-0 h-24 pointer-events-none"
        style={{
          background: 'linear-gradient(180deg, rgba(255,255,255,0.09) 0%, rgba(255,255,255,0) 100%)',
        }}
      />

      {/* Ambient Temporal Aura */}
      <div
        className="absolute -top-14 left-1/2 -translate-x-1/2 w-80 h-56 pointer-events-none opacity-25 transition-colors duration-500"
        style={{
          background: `radial-gradient(ellipse at 50% 25%, ${accent} 0%, transparent 68%)`,
          filter: 'blur(44px)',
        }}
      />

      <div className="relative z-10 p-5 sm:p-6">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-9 h-9 rounded-2xl flex items-center justify-center shrink-0"
              style={{
                background: `linear-gradient(145deg, ${accent}2e 0%, ${accent}12 100%)`,
                border: `1px solid ${accent}48`,
                boxShadow: `inset 0 1px 0 rgba(255,255,255,0.2), 0 6px 16px -6px ${accent}66`,
              }}
            >
              {isDone ? (
                <BellRing className="w-4 h-4" style={{ color: accent }} />
              ) : (
                <Timer className="w-4 h-4" style={{ color: accent }} />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-white/45 m-0">
                Timer
              </p>
              <h3 className="text-[16px] font-semibold text-white tracking-tight truncate m-0 leading-snug">
                {label || 'Live Counter'}
              </h3>
            </div>
          </div>

          <span
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1 rounded-full shrink-0"
            style={{
              background: 'rgba(255,255,255,0.06)',
              color: accent,
              border: `1px solid ${accent}38`,
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.12)',
            }}
          >
            <span
              className="w-1.5 h-1.5 rounded-full"
              style={{
                background: accent,
                boxShadow: `0 0 8px ${accent}`,
                animation: running && !isDone ? 'pulse 1.6s ease-in-out infinite' : 'none',
              }}
            />
            {endsAtLabel}
          </span>
        </div>

        {/* Apple Watch Precision Circular Dial */}
        <div className="flex items-center justify-center my-2">
          <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
            <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
              <defs>
                <linearGradient id={ringGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor={accentStart} />
                  <stop offset="55%" stopColor={accent} />
                  <stop offset="100%" stopColor={accentEnd} />
                </linearGradient>
              </defs>

              {/* 60-Tick Precision Bezel */}
              {DIAL_TICKS.map((tick) => {
                const rad = ((tick.angle - 90) * Math.PI) / 180;
                const outerR = 92;
                const innerR = tick.isMajor ? 85.5 : 88.5;
                const x1 = cx + innerR * Math.cos(rad);
                const y1 = cy + innerR * Math.sin(rad);
                const x2 = cx + outerR * Math.cos(rad);
                const y2 = cy + outerR * Math.sin(rad);
                return (
                  <line
                    key={tick.idx}
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={tick.isMajor ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.1)'}
                    strokeWidth={tick.isMajor ? 1.5 : 1}
                    strokeLinecap="round"
                  />
                );
              })}

              {/* Track Ring */}
              <circle
                cx={cx}
                cy={cy}
                r={radius}
                fill="rgba(255,255,255,0.025)"
                stroke="rgba(255,255,255,0.08)"
                strokeWidth={stroke}
              />

              {/* Progress Arc */}
              <circle
                cx={cx}
                cy={cy}
                r={radius}
                fill="none"
                stroke={`url(#${ringGradId})`}
                strokeWidth={stroke}
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                transform={`rotate(-90 ${cx} ${cy})`}
                style={{
                  transition: 'stroke-dashoffset 0.85s cubic-bezier(0.16, 1, 0.3, 1)',
                  filter: `drop-shadow(0 0 10px ${accent}77)`,
                }}
              />

              {/* Luminous Leading Tip Orb */}
              {progress > 0.01 && (
                <circle
                  cx={tipX}
                  cy={tipY}
                  r={4.2}
                  fill="#ffffff"
                  style={{
                    transition: 'cx 0.85s cubic-bezier(0.16, 1, 0.3, 1), cy 0.85s cubic-bezier(0.16, 1, 0.3, 1)',
                    filter: `drop-shadow(0 0 6px ${accent})`,
                  }}
                />
              )}
            </svg>

            {/* Center Readout */}
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
              <span
                className="text-[40px] font-light text-white tracking-[-0.03em] leading-none tabular-nums"
                style={{
                  fontVariantNumeric: 'tabular-nums',
                  textShadow: '0 2px 16px rgba(0,0,0,0.45)',
                }}
              >
                {formatClock(remaining)}
              </span>
              <span className="text-[10.5px] font-semibold text-white/45 mt-2 uppercase tracking-[0.14em]">
                {isDone ? "Time's Up" : running ? `${Math.round(progress * 100)}% Left` : 'Paused'}
              </span>
            </div>
          </div>
        </div>

        {/* Hairline Glass Divider */}
        <div className="h-px w-full my-3" style={{ background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.12), transparent)' }} />

        {/* Interactive Cupertino Glass Controls */}
        <div className="grid grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={handleToggle}
            className="flex items-center justify-center gap-1.5 py-2.5 rounded-full text-[13px] font-semibold cursor-pointer transition-all hover:brightness-110 active:scale-95"
            style={{
              background: `linear-gradient(180deg, ${accent}38 0%, ${accent}1c 100%)`,
              border: `1px solid ${accent}58`,
              color: accentStart,
              boxShadow: `inset 0 1px 0 rgba(255,255,255,0.22), 0 8px 18px -8px ${accent}66`,
            }}
          >
            {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isDone ? 'Restart' : running ? 'Pause' : 'Resume'}</span>
          </button>

          <button
            type="button"
            onClick={handleAddMinute}
            className="flex items-center justify-center gap-1 py-2.5 rounded-full text-[13px] font-semibold text-white/90 cursor-pointer transition-all hover:bg-white/15 active:scale-95"
            style={{
              background: 'linear-gradient(180deg, rgba(255,255,255,0.11) 0%, rgba(255,255,255,0.05) 100%)',
              border: '1px solid rgba(255,255,255,0.14)',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.18)',
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>1 min</span>
          </button>

          <button
            type="button"
            onClick={handleReset}
            className="flex items-center justify-center gap-1.5 py-2.5 rounded-full text-[13px] font-semibold text-white/75 cursor-pointer transition-all hover:bg-white/10 active:scale-95"
            style={{
              background: 'rgba(255,255,255,0.05)',
              border: '1px solid rgba(255,255,255,0.1)',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.1)',
            }}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>
    </motion.div>
  );
};

const CountdownWidget = ({ data }) => {
  const {
    mode = 'date',
    durationSeconds = 0,
    label = 'Event', formattedDate = '', dayOfWeek = '',
    isPast = false, totalDays = 0, weeks = 0, remainingDays = 0,
    totalHours = 0, months = 0, years = 0, yearProgress = 0, error,
  } = data || {};

  if (error) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-[420px] rounded-[24px] sm:rounded-[28px] p-5 mt-5"
        style={{ background: 'rgba(28, 28, 30, 0.8)', border: '1px solid rgba(255,69,58,0.2)' }}
      >
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-[#FF453A] shrink-0" />
          <span className="text-[13px] text-[#FF453A] font-medium tracking-tight break-words">{error}</span>
        </div>
      </motion.div>
    );
  }

  if (mode === 'timer' || Number(durationSeconds) > 0) {
    return <LiveTimerCard label={label} initialSeconds={Math.max(1, Math.round(Number(durationSeconds) || 30))} />;
  }

  const themeColor = isPast ? '#0A84FF' : '#FF9F0A';
  const ThemeIcon = isPast ? History : Timer;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20, filter: 'blur(10px)' }}
      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
      className="relative w-full max-w-[440px] rounded-[34px] overflow-hidden mt-5"
      style={{
        background: 'linear-gradient(160deg, rgba(32, 32, 40, 0.78) 0%, rgba(14, 14, 19, 0.9) 100%)',
        backdropFilter: 'blur(38px) saturate(200%)',
        WebkitBackdropFilter: 'blur(38px) saturate(200%)',
        border: '1px solid rgba(255,255,255,0.13)',
        boxShadow: '0 28px 60px -14px rgba(0,0,0,0.62), inset 0 1px 0.5px rgba(255,255,255,0.24)',
      }}
    >
      <div
        className="absolute inset-x-0 top-0 h-24 pointer-events-none"
        style={{ background: 'linear-gradient(180deg, rgba(255,255,255,0.08) 0%, transparent 100%)' }}
      />
      <div
        className="absolute top-0 right-0 w-3/4 h-48 pointer-events-none opacity-22"
        style={{
          background: `radial-gradient(ellipse at 80% -20%, ${themeColor} 0%, transparent 70%)`,
          filter: 'blur(42px)',
        }}
      />

      <div className="relative z-10 p-5 sm:p-6">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <div
              className="w-8 h-8 rounded-xl flex items-center justify-center"
              style={{
                background: `${themeColor}24`,
                border: `1px solid ${themeColor}44`,
              }}
            >
              <ThemeIcon className="w-4 h-4" style={{ color: themeColor }} />
            </div>
            <span className="text-[12px] font-semibold text-white/75 tracking-[0.12em] uppercase">
              {isPast ? 'Time Elapsed' : 'Countdown'}
            </span>
          </div>
          {dayOfWeek && (
            <span
              className="text-[11px] font-semibold text-white/55 uppercase tracking-wider px-2.5 py-1 rounded-full"
              style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.08)' }}
            >
              {dayOfWeek}
            </span>
          )}
        </div>

        <div className="mb-5 pb-5" style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
          <h2 className="text-[24px] sm:text-[28px] font-semibold text-white tracking-tight leading-tight mb-1.5 truncate pr-2 m-0">
            {label}
          </h2>
          <div className="flex items-center gap-1.5 text-[13px] text-white/50 font-medium">
            <CalendarDays className="w-4 h-4" />
            <span>{formattedDate}</span>
          </div>
        </div>

        <div className="flex items-baseline gap-2.5 mb-6">
          <span className="text-[52px] sm:text-[64px] font-light text-white tracking-tighter leading-none tabular-nums">
            {(Number(totalDays) || 0).toLocaleString()}
          </span>
          <span className="text-[16px] sm:text-[18px] font-semibold" style={{ color: themeColor }}>
            Days {isPast ? 'Ago' : 'Left'}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2.5 mb-5">
          <div className="flex flex-col p-3 rounded-[18px]" style={{ background: 'rgba(255,255,255,0.045)', border: '1px solid rgba(255,255,255,0.06)' }}>
            <span className="text-[10px] text-white/40 font-semibold uppercase tracking-wider mb-1">Hours</span>
            <span className="text-[15px] font-semibold text-white/90 tabular-nums leading-tight">
              {(Number(totalHours) || 0).toLocaleString()}
            </span>
          </div>
          <div className="flex flex-col p-3 rounded-[18px]" style={{ background: 'rgba(255,255,255,0.045)', border: '1px solid rgba(255,255,255,0.06)' }}>
            <span className="text-[10px] text-white/40 font-semibold uppercase tracking-wider mb-1">Weeks</span>
            <span className="text-[15px] font-semibold text-white/90 tabular-nums leading-tight truncate">
              {weeks}w {remainingDays}d
            </span>
          </div>
          <div className="flex flex-col p-3 rounded-[18px]" style={{ background: 'rgba(255,255,255,0.045)', border: '1px solid rgba(255,255,255,0.06)' }}>
            <span className="text-[10px] text-white/40 font-semibold uppercase tracking-wider mb-1">
              {years > 0 ? 'Years' : 'Months'}
            </span>
            <span className="text-[15px] font-semibold text-white/90 tabular-nums leading-tight">
              {years > 0 ? years : months}
            </span>
          </div>
        </div>

        {yearProgress > 0 && (
          <div className="pt-1">
            <div className="flex items-center justify-between text-[11px] mb-2">
              <span className="font-semibold text-white/45 uppercase tracking-wider">Year Progress</span>
              <span className="font-semibold text-white/90 tabular-nums">{yearProgress}%</span>
            </div>
            <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.08)' }}>
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${yearProgress}%` }}
                transition={{ delay: 0.35, duration: 1, ease: [0.16, 1, 0.3, 1] }}
                className="h-full rounded-full"
                style={{ background: themeColor, boxShadow: `0 0 10px ${themeColor}88` }}
              />
            </div>
          </div>
        )}
      </div>
    </motion.div>
  );
};

export default CountdownWidget;
