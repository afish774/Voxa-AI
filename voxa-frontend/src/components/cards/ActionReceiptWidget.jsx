import React from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, AlertTriangle } from 'lucide-react';

const ActionReceiptWidget = ({ data }) => {
  const { message = 'Action completed' } = data || {};
  const raw = message || 'Action completed';
  const isError = /fail|error/i.test(raw);
  const accentColor = isError ? '#FF453A' : '#30D158';

  // Strip the "RECEIPT:" prefix and extract clean message
  const cleanMessage = (() => {
    const stripped = raw.replace(/^RECEIPT:/i, '').trim();
    const colonIdx = stripped.indexOf(':');
    if (colonIdx > 0 && colonIdx < 24) {
      return isError ? stripped.replace(':', ' — ') : (stripped.substring(colonIdx + 1).trim() || stripped);
    }
    return stripped;
  })();

  return (
    <motion.div
      initial={{ opacity: 0, y: 15, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -10, scale: 0.95 }}
      transition={{ type: 'spring', damping: 25, stiffness: 300 }}
      className="relative flex items-center gap-3 mt-4 px-4 py-3.5 rounded-full w-full sm:w-fit max-w-full sm:max-w-[400px] shadow-xl overflow-hidden"
      style={{
        background: 'rgba(28, 28, 30, 0.75)',
        backdropFilter: 'blur(32px)',
        WebkitBackdropFilter: 'blur(32px)',
        border: isError ? '1px solid rgba(255,69,58,0.25)' : '1px solid rgba(255,255,255,0.1)',
        boxShadow: '0 12px 32px -8px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.1)',
      }}
    >
      {/* ─── Subtle Status Glow ─── */}
      <div className="absolute left-0 w-16 h-full pointer-events-none opacity-20" style={{
        background: `radial-gradient(circle at 0% 50%, ${accentColor} 0%, transparent 100%)`,
      }} />

      {/* ─── Status Icon ─── */}
      <div className="relative flex items-center justify-center shrink-0">
        {isError ? (
          <AlertTriangle className="w-5 h-5 text-[#FF453A]" strokeWidth={2.5} />
        ) : (
          <CheckCircle2 className="w-5 h-5 text-[#30D158]" strokeWidth={2.5} />
        )}
      </div>

      {/* ─── Message Text ─── */}
      <p className="relative z-10 text-[14px] font-semibold text-white/95 tracking-tight leading-snug truncate pr-2">
        {cleanMessage}
      </p>

    </motion.div>
  );
};

export default ActionReceiptWidget;