import React from 'react';
import { motion } from 'framer-motion';
import { Cloud, CloudRain, CloudSnow, Sun, CloudLightning, Wind, Droplets, ThermometerSun, AlertTriangle, CalendarDays } from 'lucide-react';

// ============================================================================
// 🌤️ ForecastWidget — Compact Apple iOS 18 Liquid Glass Weather Forecast
// ============================================================================

const getConditionIcon = (condition, className = 'w-4 h-4') => {
  const c = (condition || '').toLowerCase();
  if (c.includes('thunder') || c.includes('storm')) return <CloudLightning className={`${className} text-[#FF9F0A]`} />;
  if (c.includes('snow') || c.includes('sleet')) return <CloudSnow className={`${className} text-white`} />;
  if (c.includes('rain') || c.includes('drizzle') || c.includes('shower')) return <CloudRain className={`${className} text-[#32ADE6]`} />;
  if (c.includes('cloud') || c.includes('overcast') || c.includes('fog')) return <Cloud className={`${className} text-[#A1A1AA]`} />;
  return <Sun className={`${className} text-[#FFD60A]`} />;
};

const computeTempRange = (list) => {
  if (!list.length) return { minTemp: 0, maxTemp: 1 };
  let min = Infinity;
  let max = -Infinity;
  list.forEach((d) => {
    if (typeof d.low === 'number' && d.low < min) min = d.low;
    if (typeof d.high === 'number' && d.high > max) max = d.high;
  });
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { minTemp: 0, maxTemp: 1 };
  return { minTemp: min - 2, maxTemp: max + 2 };
};

const ForecastWidget = ({ data }) => {
  const { location = 'Unknown Location', currentTemp, currentCondition, days, error } = data || {};
  const safeDays = Array.isArray(days) ? days : [];
  const { minTemp, maxTemp } = computeTempRange(safeDays);
  const tempRange = maxTemp - minTemp || 1;

  if (error || safeDays.length === 0) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-[440px] rounded-[24px] p-4 mt-3"
        style={{
          background: 'linear-gradient(155deg, rgba(32, 32, 38, 0.78) 0%, rgba(16, 16, 22, 0.9) 100%)',
          backdropFilter: 'blur(28px)',
          WebkitBackdropFilter: 'blur(28px)',
          border: '1px solid rgba(255,69,58,0.28)',
          boxShadow: '0 18px 40px -12px rgba(0,0,0,0.55)',
        }}
      >
        <div className="flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 text-[#FF453A] shrink-0" />
          <span className="text-[13px] text-[#FF6961] font-medium tracking-tight break-words">
            {error || 'Forecast data is unavailable right now.'}
          </span>
        </div>
      </motion.div>
    );
  }

  const cLower = (currentCondition || '').toLowerCase();
  let themeColor = '#0A84FF';
  if (cLower.includes('rain') || cLower.includes('storm')) themeColor = '#5E5CE6';
  else if (cLower.includes('cloud')) themeColor = '#8E8E93';
  else if (cLower.includes('snow')) themeColor = '#78C5F9';
  else if (cLower.includes('clear') || cLower.includes('sun')) themeColor = '#32ADE6';

  return (
    <motion.div
      initial={{ opacity: 0, y: 16, scale: 0.98, filter: 'blur(8px)' }}
      animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      className="relative w-full max-w-[460px] rounded-[28px] overflow-hidden mt-3"
      style={{
        background: 'linear-gradient(160deg, rgba(30, 32, 42, 0.78) 0%, rgba(14, 15, 22, 0.9) 100%)',
        backdropFilter: 'blur(36px) saturate(195%)',
        WebkitBackdropFilter: 'blur(36px) saturate(195%)',
        border: '1px solid rgba(255,255,255,0.13)',
        boxShadow: '0 26px 56px -16px rgba(0,0,0,0.62), inset 0 1px 0.5px rgba(255,255,255,0.24)',
      }}
    >
      {/* Top Specular Sheen + Sky Glow */}
      <div
        className="absolute inset-x-0 top-0 h-20 pointer-events-none"
        style={{ background: 'linear-gradient(180deg, rgba(255,255,255,0.08) 0%, transparent 100%)' }}
      />
      <div
        className="absolute -top-10 right-0 w-72 h-40 pointer-events-none opacity-28"
        style={{
          background: `radial-gradient(ellipse at 75% 10%, ${themeColor} 0%, transparent 70%)`,
          filter: 'blur(38px)',
        }}
      />

      <div className="relative z-10 p-4 sm:p-5">
        {/* Compact Apple Header: Location & Condition Left, Temp Right */}
        <div className="flex items-center justify-between gap-3 mb-3">
          <div className="min-w-0">
            <h2 className="text-[19px] sm:text-[22px] font-semibold text-white tracking-tight leading-tight truncate m-0">
              {location}
            </h2>
            <div className="flex items-center gap-2 mt-1 text-[12.5px] text-white/70 font-medium">
              <span className="capitalize truncate">{currentCondition}</span>
              <span className="text-white/30">·</span>
              <span className="tabular-nums text-white/85 shrink-0">
                H:{safeDays[0]?.high}° L:{safeDays[0]?.low}°
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {getConditionIcon(currentCondition, 'w-6 h-6')}
            <span className="text-[40px] sm:text-[46px] font-light text-white tracking-tighter leading-none tabular-nums">
              {currentTemp}°
            </span>
          </div>
        </div>

        {/* Inline Compact Metrics Pill Strip */}
        <div
          className="grid grid-cols-3 gap-1.5 px-3 py-2 rounded-[16px] mb-3"
          style={{
            background: 'rgba(255,255,255,0.045)',
            border: '1px solid rgba(255,255,255,0.07)',
          }}
        >
          <div className="flex items-center justify-center gap-1.5 min-w-0">
            <ThermometerSun className="w-3.5 h-3.5 text-[#FF9F0A] shrink-0" />
            <span className="text-[11px] text-white/50">UV</span>
            <span className="text-[12px] font-semibold text-white tabular-nums">{safeDays[0]?.uv ?? '0'}</span>
          </div>
          <div className="flex items-center justify-center gap-1.5 min-w-0" style={{ borderLeft: '1px solid rgba(255,255,255,0.07)', borderRight: '1px solid rgba(255,255,255,0.07)' }}>
            <Droplets className="w-3.5 h-3.5 text-[#32ADE6] shrink-0" />
            <span className="text-[12px] font-semibold text-white tabular-nums">{safeDays[0]?.rain ?? 0}%</span>
          </div>
          <div className="flex items-center justify-center gap-1.5 min-w-0">
            <Wind className="w-3.5 h-3.5 text-white/75 shrink-0" />
            <span className="text-[11.5px] font-semibold text-white tabular-nums truncate">{safeDays[0]?.windMax || '--'}</span>
          </div>
        </div>

        {/* Compact Multi-Day Forecast List (viewport-safe height) */}
        <div
          className="rounded-[20px] px-3.5 py-2.5"
          style={{
            background: 'rgba(255,255,255,0.035)',
            border: '1px solid rgba(255,255,255,0.06)',
          }}
        >
          <div className="flex items-center gap-1.5 mb-1.5 text-white/45">
            <CalendarDays className="w-3 h-3" />
            <span className="text-[10px] font-semibold uppercase tracking-[0.12em]">
              {safeDays.length}-Day Forecast
            </span>
          </div>

          <div className="flex flex-col max-h-[210px] overflow-y-auto">
            {safeDays.map((dayObj, i) => {
              const leftPct = Math.max(0, ((dayObj.low - minTemp) / tempRange) * 100);
              const widthPct = Math.max(6, ((dayObj.high - dayObj.low) / tempRange) * 100);

              return (
                <div
                  key={i}
                  className="flex items-center justify-between py-1.5 gap-2"
                  style={{ borderBottom: i < safeDays.length - 1 ? '1px solid rgba(255,255,255,0.05)' : 'none' }}
                >
                  <span className="w-11 text-[13px] font-semibold text-white/90 shrink-0">
                    {i === 0 ? 'Today' : dayObj.day}
                  </span>

                  <div className="flex items-center gap-1.5 w-14 shrink-0">
                    {getConditionIcon(dayObj.condition, 'w-4 h-4')}
                    {Number(dayObj.rain) > 15 && (
                      <span className="text-[10.5px] font-semibold text-[#32ADE6] tabular-nums">
                        {Number(dayObj.rain)}%
                      </span>
                    )}
                  </div>

                  <div className="flex-1 flex items-center gap-2 min-w-0">
                    <span className="w-7 text-[12.5px] font-medium text-white/50 text-right tabular-nums shrink-0">
                      {dayObj.low}°
                    </span>

                    <div className="flex-1 h-1.5 rounded-full overflow-hidden relative min-w-[40px]" style={{ background: 'rgba(255,255,255,0.08)' }}>
                      <motion.div
                        initial={{ width: 0, opacity: 0 }}
                        animate={{ width: `${widthPct}%`, opacity: 1 }}
                        transition={{ delay: 0.06 * i, duration: 0.65, ease: 'easeOut' }}
                        className="absolute h-full rounded-full"
                        style={{
                          left: `${leftPct}%`,
                          background: 'linear-gradient(90deg, #32ADE6, #FFD60A)',
                        }}
                      />
                    </div>

                    <span className="w-7 text-[12.5px] font-semibold text-white text-right tabular-nums shrink-0">
                      {dayObj.high}°
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </motion.div>
  );
};

export default ForecastWidget;
