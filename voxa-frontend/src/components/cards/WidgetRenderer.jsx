import React, { Suspense, lazy, memo } from 'react';

// ─── Batch 1: Daily Life & Utilities ─────────────────────────────────────────
const BriefingWidget = lazy(() => import('../cards/BriefingWidget'));
const FinanceWidget = lazy(() => import('../cards/FinanceWidget'));
const FitnessWidget = lazy(() => import('../cards/FitnessWidget'));
const ActionReceiptWidget = lazy(() => import('../cards/ActionReceiptWidget'));
const CountdownWidget = lazy(() => import('../cards/CountdownWidget'));
const CalculatorWidget = lazy(() => import('../cards/CalculatorWidget'));
const CalendarWidget = lazy(() => import('../cards/CalendarWidget'));

// ─── Batch 2: Weather & Environment ──────────────────────────────────────────
const WeatherCard = lazy(() => import('../visuals/WeatherCard'));
const ForecastWidget = lazy(() => import('../cards/ForecastWidget'));
const NasaApodCard = lazy(() => import('../cards/NasaApodCard'));

// ─── Batch 3: Travel, Location & Global ──────────────────────────────────────
const FlightWidget = lazy(() => import('../cards/FlightWidget'));
const CurrencyWidget = lazy(() => import('../cards/CurrencyWidget'));
const TranslateWidget = lazy(() => import('../cards/TranslateWidget'));
const TimezoneWidget = lazy(() => import('../cards/TimezoneWidget'));
const PlacesWidget = lazy(() => import('../cards/PlacesWidget'));

// ─── Batch 4: Media, News & Culture ──────────────────────────────────────────
const NewsWidget = lazy(() => import('../cards/NewsWidget'));
const MovieWidget = lazy(() => import('../cards/MovieWidget'));
const RecipeWidget = lazy(() => import('../cards/RecipeWidget'));
const MusicWidget = lazy(() => import('../cards/MusicWidget'));
const ImageWidget = lazy(() => import('../cards/ImageWidget'));
const MedicineWidget = lazy(() => import('../cards/MedicineWidget'));

// ─── Batch 5: Markets & Live Data ────────────────────────────────────────────
const StockWidget = lazy(() => import('../cards/StockWidget'));
const CryptoCard = lazy(() => import('../cards/CryptoCard'));
const SportsCard = lazy(() => import('../cards/SportsCard'));
const SearchWidget = lazy(() => import('../cards/SearchWidget'));

function WidgetSkeleton({ theme }) {
  return (
    <div
      style={{
        width: '100%',
        maxWidth: 440,
        height: 120,
        marginTop: 20,
        borderRadius: 24,
        background: theme?.buttonBg || 'rgba(255,255,255,0.06)',
        border: `1px solid ${theme?.buttonBorder || 'rgba(255,255,255,0.12)'}`,
        animation: 'dotBeat 1.4s ease-in-out infinite',
      }}
    />
  );
}

// ============================================================================
// 🎨 WidgetRenderer — Master Card Router
// ============================================================================

const WidgetRenderer = memo(function WidgetRenderer({ card, theme }) {
  if (!card || !card.type) return null;

  const renderWidget = () => {
    switch (card.type.toLowerCase()) {

      // ── Daily Life & Utilities ──
      case 'briefing': return <BriefingWidget data={card} />;
      case 'finance': return <FinanceWidget data={card} />;
      case 'fitness': return <FitnessWidget data={card} />;
      case 'receipt': return <ActionReceiptWidget data={card} />;
      case 'countdown': return <CountdownWidget data={card} />;
      case 'calculator': return <CalculatorWidget data={card} />;
      case 'calendar': return <CalendarWidget data={card} />;

      // ── Weather & Environment ──
      case 'weather': return <WeatherCard data={card} theme={theme} />;
      case 'forecast': return <ForecastWidget data={card} />;
      case 'apod':
      case 'nasa': return <NasaApodCard data={card} />;

      // ── Travel, Location & Global ──
      case 'flight': return <FlightWidget data={card} />;
      case 'currency': return <CurrencyWidget data={card} />;
      case 'translate': return <TranslateWidget data={card} />;
      case 'timezone': return <TimezoneWidget data={card} />;
      case 'places': return <PlacesWidget data={card} />;

      // ── Media, News & Culture ──
      case 'news': return <NewsWidget data={card} />;
      case 'movie': return <MovieWidget data={card} />;
      case 'recipe': return <RecipeWidget data={card} />;
      case 'music': return <MusicWidget data={card} />;
      case 'image': return <ImageWidget data={card} />;
      case 'medicine': return <MedicineWidget data={card} />;

      // ── Markets & Live Data ──
      case 'stock': return <StockWidget data={card} />;
      case 'crypto': return <CryptoCard {...card} theme={theme} />;
      case 'sports': return <SportsCard data={card} theme={theme} />;
      case 'search': return <SearchWidget data={card} />;
      case 'system_action': return null;

      default:
        console.warn(`[WidgetRenderer] Unhandled card type: ${card.type}`);
        return null;
    }
  };

  const widget = renderWidget();
  if (!widget) return null;

  return (
    <div style={{
      width: '100%',
      maxWidth: '100%',
      overflowX: 'clip',
    }}>
      <Suspense fallback={<WidgetSkeleton theme={theme} />}>
        {widget}
      </Suspense>
    </div>
  );
});

export default WidgetRenderer;