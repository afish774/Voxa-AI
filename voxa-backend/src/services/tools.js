import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import Reminder from '../models/Reminder.js';
import User from '../models/User.js';
import { google } from 'googleapis';
import dotenv from 'dotenv';
import Transaction from '../models/Transaction.js';
import WorkoutLog from '../models/WorkoutLog.js';
import { LRUCache } from 'lru-cache';

dotenv.config();

// ============================================================================
// 🧠 ENTERPRISE LRU CACHE INFRASTRUCTURE
// ============================================================================

const apiCache = new LRUCache({
  max: 300,
  ttl: 5 * 60 * 1000,
  allowStale: false,
});
const inFlightRequests = new Map();

const SECRET_PARAM_NAMES = new Set([
  'access_key', 'apikey', 'api_key', 'token', 'key', 'appid',
  'x-api-key', 'authorization', 'secret',
]);

const buildCacheKey = (url) => {
  try {
    const parsed = new URL(url);
    const safeParams = [];
    for (const [k, v] of parsed.searchParams.entries()) {
      if (!SECRET_PARAM_NAMES.has(k.toLowerCase())) {
        safeParams.push(`${k}=${v}`);
      }
    }
    safeParams.sort();
    const qs = safeParams.length ? `?${safeParams.join('&')}` : '';
    return `${parsed.origin}${parsed.pathname}${qs}`;
  } catch {
    return url.split('?')[0];
  }
};

const fetchWithCacheAndRetry = async (
  url, options = {}, ttlMs = 60000, retries = 1, timeoutMs = 4500
) => {
  const cacheKey = buildCacheKey(url);
  const cached = apiCache.get(cacheKey);
  if (cached !== undefined) {
    console.log(`⚡ [Cache Hit] 0ms latency for: ${url.split('?')[0]}`);
    return cached;
  }

  const canCoalesce = !options.method || options.method.toUpperCase() === 'GET';
  if (canCoalesce && inFlightRequests.has(cacheKey)) {
    return inFlightRequests.get(cacheKey);
  }

  const executeFetch = (async () => {
    for (let i = 0; i <= retries; i++) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetch(url, {
          ...options,
          headers: { Accept: 'application/json', 'User-Agent': 'VoxaServer/1.0', ...options.headers },
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
        if (response.status === 429) throw new Error('RATE_LIMIT');
        if (response.status === 451) {
          const geoErr = new Error('GEO_BLOCKED_451');
          geoErr.nonRetryable = true;
          throw geoErr;
        }
        if (!response.ok) {
          const safeUrl = url.split('?')[0];
          const httpErr = new Error(`HTTP Error: ${response.status} at ${safeUrl}`);
          if (response.status >= 400 && response.status < 500 && response.status !== 408) {
            httpErr.nonRetryable = true;
          }
          throw httpErr;
        }
        const rawText = await response.text();
        let data;
        try {
          data = JSON.parse(rawText);
        } catch {
          const safeUrl = url.split('?')[0];
          const parseErr = new Error(`Invalid JSON response from ${safeUrl}`);
          parseErr.nonRetryable = true;
          throw parseErr;
        }
        apiCache.set(cacheKey, data, { ttl: ttlMs });
        return data;
      } catch (error) {
        clearTimeout(timeoutId);
        if (error.nonRetryable || i === retries) {
          const safeUrl = url.split('?')[0];
          console.error(`[API Error] Failed fetching ${safeUrl}:`, error.message);
          throw error;
        }
        const backoffTime = 400 * Math.pow(2, i);
        console.warn(`[Retry ${i + 1}] Waiting ${backoffTime}ms...`);
        await new Promise((res) => setTimeout(res, backoffTime));
      }
    }
  })().finally(() => {
    if (canCoalesce) inFlightRequests.delete(cacheKey);
  });

  if (canCoalesce) {
    inFlightRequests.set(cacheKey, executeFetch);
  }
  return executeFetch;
};

const _voiceSlangMap = {
  'man city': 'manchester city', 'man utd': 'manchester united', spurs: 'tottenham',
  rcb: 'royal challengers', csk: 'chennai super kings', mi: 'mumbai indians',
  srh: 'sunrisers', kkr: 'kolkata knight', pbks: 'punjab kings',
  dc: 'delhi capitals', rr: 'rajasthan royals', lsg: 'lucknow super', gt: 'gujarat titans',
};

const VOICE_NORMALIZATIONS = Object.entries(_voiceSlangMap).map(([slang, strict]) => [
  new RegExp(`\\b${slang}\\b`, 'g'),
  strict
]);

const normalizeVoiceInput = (query) => {
  let clean = query.toLowerCase();
  for (const [regex, strict] of VOICE_NORMALIZATIONS) {
    clean = clean.replace(regex, strict);
  }
  return clean;
};

// ============================================================================
// 🛠️ TOOL 1: Save Reminder
// ============================================================================

const parseDelayMsFromText = (text = '') => {
  const m = String(text).match(/\bin\s+(\d+(?:\.\d+)?)\s*(sec(?:ond)?s?|min(?:ute)?s?|hr?s?|hours?)\b/i);
  if (!m) return null;
  const qty = parseFloat(m[1]);
  if (!Number.isFinite(qty) || qty <= 0) return null;
  const unit = m[2].toLowerCase();
  if (unit.startsWith('sec')) return Math.round(qty * 1000);
  if (unit.startsWith('min')) return Math.round(qty * 60 * 1000);
  return Math.round(qty * 3600 * 1000);
};

export const createReminderTool = (userId) =>
  tool(
    async ({ task, delayMinutes, dueTimeISO }) => {
      try {
        if (!userId) return 'SYSTEM_ERROR: User ID missing.';
        let dueAt = null;

        if (typeof delayMinutes === 'number' && Number.isFinite(delayMinutes) && delayMinutes > 0) {
          dueAt = new Date(Date.now() + delayMinutes * 60 * 1000);
        } else if (dueTimeISO) {
          const parsed = new Date(dueTimeISO);
          if (!Number.isNaN(parsed.getTime()) && parsed.getTime() > Date.now()) {
            dueAt = parsed;
          }
        } else {
          const inferredMs = parseDelayMsFromText(task);
          if (inferredMs) dueAt = new Date(Date.now() + inferredMs);
        }

        await Reminder.create({ user: userId, task, dueAt, notified: false, completed: false });
        const dueLabel = dueAt
          ? ` (Due ${dueAt.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })} IST)`
          : '';
        return `Task saved successfully${dueLabel}. YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:RECEIPT:Reminder Saved:${task}${dueLabel}||`;
      } catch {
        return `Database error. YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:RECEIPT:Failed to Save:Database Error||`;
      }
    },
    {
      name: 'save_reminder',
      description: 'Saves a reminder or to-do task for the user. Include delayMinutes or dueTimeISO whenever a time is mentioned (e.g., "in 5 minutes" -> delayMinutes: 5) so Voxa alerts them automatically.',
      schema: z.object({
        task: z.string().describe('The specific task to remember.'),
        delayMinutes: z.number().optional().describe('Minutes from now when the reminder should trigger (e.g., 5 for "in 5 minutes").'),
        dueTimeISO: z.string().optional().describe('Optional ISO-8601 timestamp if a specific clock time/date is given.'),
      }),
    }
  );

// ============================================================================
// 🛠️ TOOL 2: Crypto Price (CoinPaprika)
// ============================================================================

export const getCryptoPriceTool = tool(
  async ({ coinId }) => {
    try {
      const normalizedCoin = coinId.toLowerCase().trim();
      const coinMap = {
        bitcoin: { id: 'btc-bitcoin', name: 'Bitcoin', symbol: 'BTC' },
        btc: { id: 'btc-bitcoin', name: 'Bitcoin', symbol: 'BTC' },
        ethereum: { id: 'eth-ethereum', name: 'Ethereum', symbol: 'ETH' },
        eth: { id: 'eth-ethereum', name: 'Ethereum', symbol: 'ETH' },
        solana: { id: 'sol-solana', name: 'Solana', symbol: 'SOL' },
        sol: { id: 'sol-solana', name: 'Solana', symbol: 'SOL' },
        dogecoin: { id: 'doge-dogecoin', name: 'Dogecoin', symbol: 'DOGE' },
        doge: { id: 'doge-dogecoin', name: 'Dogecoin', symbol: 'DOGE' },
        cardano: { id: 'ada-cardano', name: 'Cardano', symbol: 'ADA' },
        ada: { id: 'ada-cardano', name: 'Cardano', symbol: 'ADA' },
        xrp: { id: 'xrp-xrp', name: 'XRP', symbol: 'XRP' },
        ripple: { id: 'xrp-xrp', name: 'XRP', symbol: 'XRP' },
        'binance coin': { id: 'bnb-binance-coin', name: 'BNB', symbol: 'BNB' },
        bnb: { id: 'bnb-binance-coin', name: 'BNB', symbol: 'BNB' },
        polygon: { id: 'matic-polygon', name: 'Polygon', symbol: 'MATIC' },
        matic: { id: 'matic-polygon', name: 'Polygon', symbol: 'MATIC' },
        litecoin: { id: 'ltc-litecoin', name: 'Litecoin', symbol: 'LTC' },
        ltc: { id: 'ltc-litecoin', name: 'Litecoin', symbol: 'LTC' },
        avalanche: { id: 'avax-avalanche', name: 'Avalanche', symbol: 'AVAX' },
        avax: { id: 'avax-avalanche', name: 'Avalanche', symbol: 'AVAX' },
        polkadot: { id: 'dot-polkadot', name: 'Polkadot', symbol: 'DOT' },
        dot: { id: 'dot-polkadot', name: 'Polkadot', symbol: 'DOT' },
        chainlink: { id: 'link-chainlink', name: 'Chainlink', symbol: 'LINK' },
        link: { id: 'link-chainlink', name: 'Chainlink', symbol: 'LINK' },
        'shiba inu': { id: 'shib-shiba-inu', name: 'Shiba Inu', symbol: 'SHIB' },
        shib: { id: 'shib-shiba-inu', name: 'Shiba Inu', symbol: 'SHIB' },
        toncoin: { id: 'ton-toncoin', name: 'Toncoin', symbol: 'TON' },
        ton: { id: 'ton-toncoin', name: 'Toncoin', symbol: 'TON' },
        tron: { id: 'trx-tron', name: 'TRON', symbol: 'TRX' },
        trx: { id: 'trx-tron', name: 'TRON', symbol: 'TRX' },
      };

      let resolved = coinMap[normalizedCoin];
      if (!resolved) {
        const searchRes = await fetchWithCacheAndRetry(
          `https://api.coinpaprika.com/v1/search?q=${encodeURIComponent(normalizedCoin)}&c=currencies&limit=1`,
          {},
          3600000
        );
        const topCurrency = searchRes?.currencies?.[0];
        if (topCurrency?.id) {
          resolved = {
            id: topCurrency.id,
            name: topCurrency.name || coinId,
            symbol: (topCurrency.symbol || '').toUpperCase(),
          };
        }
      }

      if (!resolved) {
        return `Data not found. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:CRYPTO:${coinId}:Not Found:0.00||`;
      }

      const url = `https://api.coinpaprika.com/v1/tickers/${encodeURIComponent(resolved.id)}`;
      const data = await fetchWithCacheAndRetry(url, {}, 60000);
      if (data?.quotes?.USD) {
        const price = parseFloat(data.quotes.USD.price).toFixed(2);
        const change = parseFloat(data.quotes.USD.percent_change_24h).toFixed(2);
        const tickerSymbol = (data.symbol || resolved.symbol || '').toUpperCase();
        const displayName = data.name || resolved.name;
        return `Price fetched. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:CRYPTO:${displayName}:${tickerSymbol}:${price}:${change}||`;
      }
      return `Data not found. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:CRYPTO:${resolved.name}:${resolved.symbol}:Not Found:0.00||`;
    } catch (error) {
      console.error('[Crypto API Error]:', error.message);
      return `System error. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:CRYPTO:${coinId}:System Offline:0.00||`;
    }
  },
  {
    name: 'get_crypto_price',
    description: 'Fetches live cryptocurrency prices. You MUST include the ||CARD...|| string in your final message.',
    schema: z.object({ coinId: z.string().describe('The full name of the coin, e.g., bitcoin, ethereum') }),
  }
);

// ============================================================================
// 🛠️ TOOL 3: Send Email (Google Gmail API)
// ============================================================================

export const createSendEmailTool = (userId) =>
  tool(
    async ({ to, subject, body }) => {
      try {
        if (!userId) return 'SYSTEM_ERROR: User ID missing.';
        const user = await User.findById(userId).select('gmailAccessToken gmailRefreshToken').lean();
        if (!user) return 'SYSTEM_ERROR: User not found.';
        if (!user.gmailAccessToken || !user.gmailRefreshToken) {
          return `Action failed. YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:RECEIPT:Email Failed:Please link your Google Account.||`;
        }
        const cleanTo = String(to || '').replace(/[\r\n]/g, '').trim();
        const cleanSubject = String(subject || '').replace(/[\r\n]/g, ' ').trim();
        if (!/^\S+@\S+\.\S+$/.test(cleanTo)) {
          return `Action failed. YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:RECEIPT:Email Failed:Invalid recipient email address.||`;
        }
        const oAuth2Client = new google.auth.OAuth2(
          process.env.GOOGLE_CLIENT_ID,
          process.env.GOOGLE_CLIENT_SECRET,
          process.env.GOOGLE_REDIRECT_URI
        );
        oAuth2Client.setCredentials({ access_token: user.gmailAccessToken, refresh_token: user.gmailRefreshToken });
        const gmail = google.gmail({ version: 'v1', auth: oAuth2Client });
        const utf8Subject = `=?utf-8?B?${Buffer.from(cleanSubject).toString('base64')}?=`;
        const messageParts = [`To: ${cleanTo}`, `Subject: ${utf8Subject}`, `Content-Type: text/plain; charset=utf-8`, `MIME-Version: 1.0`, ``, body];
        const encodedMessage = Buffer.from(messageParts.join('\n')).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        await gmail.users.messages.send({ userId: 'me', requestBody: { raw: encodedMessage } });
        return `Email sent. YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:RECEIPT:Email Sent:${cleanTo}||`;
      } catch (error) {
        console.error('[Email Error]:', error.message);
        return `Email failed. YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:RECEIPT:Email Failed:Token Expired or Network Error||`;
      }
    },
    {
      name: 'send_email',
      description: 'Sends an email via Gmail.',
      schema: z.object({
        to: z.string().describe('Recipient email address.'),
        subject: z.string().describe('Email subject line.'),
        body: z.string().describe('Email body text.'),
      }),
    }
  );

// ============================================================================
// 🛠️ TOOL 4: Weather — Current Conditions (wttr.in)
// ============================================================================

export const getWeatherTool = tool(
  async ({ location }) => {
    try {
      const cleanLoc = location.trim();
      const safeLoc = encodeURIComponent(cleanLoc);

      try {
        const data = await fetchWithCacheAndRetry(`https://wttr.in/${safeLoc}?format=j1`, {}, 300000, 0, 4000);
        if (data?.current_condition?.[0]) {
          const cc = data.current_condition[0];
          const temp = cc.temp_C;
          const conditionDesc = cc.weatherDesc?.[0]?.value?.toLowerCase() ?? '';
          let condition = 'Clear';
          if (conditionDesc.includes('rain') || conditionDesc.includes('drizzle') || conditionDesc.includes('shower')) condition = 'Rain';
          else if (conditionDesc.includes('cloud') || conditionDesc.includes('overcast')) condition = 'Cloudy';
          else if (conditionDesc.includes('snow') || conditionDesc.includes('ice')) condition = 'Snow';
          const windSpeed = cc.windspeedKmph ? `${cc.windspeedKmph} km/h` : '--';
          const humidity = cc.humidity ? `${cc.humidity}%` : '--';
          let rainChance = '--';
          try {
            const hourly = data.weather?.[0]?.hourly;
            if (hourly?.length > 0) {
              let max = 0;
              hourly.forEach((s) => { const c = parseInt(s.chanceofrain || '0', 10); if (c > max) max = c; });
              rainChance = `${max}%`;
            }
          } catch { /* fallback */ }
          return `Weather in ${cleanLoc}: ${temp}°C, ${condition}, wind ${windSpeed}, humidity ${humidity}, rain chance ${rainChance}. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:WEATHER:${cleanLoc}:${temp}:${condition}:${windSpeed}:${humidity}:${rainChance}||`;
        }
      } catch {
        // Fallback cleanly to Open-Meteo if wttr.in fails or times out
      }

      const place = await resolveLocationCoords(cleanLoc);
      if (!place) {
        return `Location unknown. ||CARD:WEATHER:${cleanLoc}:--:Unknown||`;
      }

      const meteo = await fetchWithCacheAndRetry(
        `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&daily=precipitation_probability_max&forecast_days=1&timezone=auto`,
        {},
        300000,
        0,
        3500
      );

      if (meteo?.current) {
        const temp = Math.round(meteo.current.temperature_2m);
        const wmo = Number(meteo.current.weather_code ?? 0);
        let condition = 'Clear';
        if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99].includes(wmo)) condition = 'Rain';
        else if ([71, 73, 75, 77, 85, 86].includes(wmo)) condition = 'Snow';
        else if ([2, 3, 45, 48].includes(wmo)) condition = 'Cloudy';
        const windSpeed = meteo.current.wind_speed_10m !== undefined ? `${Math.round(meteo.current.wind_speed_10m)} km/h` : '--';
        const humidity = meteo.current.relative_humidity_2m !== undefined ? `${Math.round(meteo.current.relative_humidity_2m)}%` : '--';
        const rainProb = meteo.daily?.precipitation_probability_max?.[0];
        const rainChance = rainProb !== undefined && rainProb !== null ? `${rainProb}%` : '--';
        const displayLoc = place.name || cleanLoc;
        return `Weather in ${displayLoc}: ${temp}°C, ${condition}, wind ${windSpeed}, humidity ${humidity}, rain chance ${rainChance}. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:WEATHER:${displayLoc}:${temp}:${condition}:${windSpeed}:${humidity}:${rainChance}||`;
      }

      return `Location unknown. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:WEATHER:${cleanLoc}:--:Unknown||`;
    } catch (error) {
      console.error('[Weather Error]:', error.message);
      return `API error. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:WEATHER:${location}:--:Offline||`;
    }
  },
  {
    name: 'get_weather',
    description: 'Fetches CURRENT weather conditions for a city. Use for "what is the weather now / today". For 7-day forecast use get_weather_forecast.',
    schema: z.object({ location: z.string().describe('City name.') }),
  }
);

// ============================================================================
// 🌍 TOOL 5: Global Sports Hub
// ============================================================================

export const getSportsDataTool = tool(
  async ({ sport, query, temporal_intent, tournament, team_mentions, specific_date }) => {
    try {
      const getISTDateString = (date) => {
        const d = new Date(date);
        return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
      };
      const nowMs = Date.now();
      const todayStr = getISTDateString(nowMs);
      const yesterdayStr = getISTDateString(nowMs - 86400000);
      const tomorrowStr = getISTDateString(nowMs + 86400000);
      let specificDateStr = null;
      if (specific_date && /^\d{4}-\d{2}-\d{2}$/.test(specific_date.trim())) {
        specificDateStr = getISTDateString(new Date(specific_date.trim() + 'T00:00:00+05:30'));
      }
      const voiceNormalizedQuery = normalizeVoiceInput(query);
      const normalizedMentions = (team_mentions ?? []).map((t) => normalizeVoiceInput(t));
      const fullContextCheck = `${sport} ${voiceNormalizedQuery} ${tournament ?? ''} ${normalizedMentions.join(' ')}`.toLowerCase();
      const isUpcoming = temporal_intent === 'future' || voiceNormalizedQuery.includes('upcoming') || voiceNormalizedQuery.includes('tomorrow') || voiceNormalizedQuery.includes('next');
      const cleanMentions = normalizedMentions.filter((m) => m && m.trim().length > 1);
      const t1 = cleanMentions[0] || voiceNormalizedQuery.trim();
      const t2 = cleanMentions[1] || null;

      const FOOTBALL_KEYWORDS = [
        'football', 'soccer', 'epl', 'premier league', 'la liga', 'laliga', 'ucl', 'champions league',
        'serie a', 'bundesliga', 'ligue 1', 'mls', 'madrid', 'barcelona', 'barca', 'atletico',
        'city', 'united', 'arsenal', 'chelsea', 'liverpool', 'tottenham', 'spurs', 'newcastle',
        'aston villa', 'bayern', 'dortmund', 'psg', 'juventus', 'milan', 'inter', 'napoli', 'roma',
      ];

      if (FOOTBALL_KEYWORDS.some((kw) => fullContextCheck.includes(kw))) {
        const POPULAR_TEAMS = {
          arsenal: { id: 57, espn: 'eng.1' },
          'aston villa': { id: 58, espn: 'eng.1' },
          chelsea: { id: 61, espn: 'eng.1' },
          everton: { id: 62, espn: 'eng.1' },
          liverpool: { id: 64, espn: 'eng.1' },
          'manchester city': { id: 65, espn: 'eng.1' },
          'man city': { id: 65, espn: 'eng.1' },
          'manchester united': { id: 66, espn: 'eng.1' },
          'man united': { id: 66, espn: 'eng.1' },
          'man utd': { id: 66, espn: 'eng.1' },
          newcastle: { id: 67, espn: 'eng.1' },
          tottenham: { id: 73, espn: 'eng.1' },
          spurs: { id: 73, espn: 'eng.1' },
          'real madrid': { id: 86, espn: 'esp.1' },
          barcelona: { id: 81, espn: 'esp.1' },
          barca: { id: 81, espn: 'esp.1' },
          'atletico madrid': { id: 78, espn: 'esp.1' },
          'bayern munich': { id: 5, espn: 'ger.1' },
          bayern: { id: 5, espn: 'ger.1' },
          'borussia dortmund': { id: 4, espn: 'ger.1' },
          dortmund: { id: 4, espn: 'ger.1' },
          'bayer leverkusen': { id: 3, espn: 'ger.1' },
          psg: { id: 524, espn: 'fra.1' },
          'paris saint-germain': { id: 524, espn: 'fra.1' },
          juventus: { id: 109, espn: 'ita.1' },
          'ac milan': { id: 98, espn: 'ita.1' },
          inter: { id: 108, espn: 'ita.1' },
          napoli: { id: 113, espn: 'ita.1' },
          roma: { id: 100, espn: 'ita.1' },
        };

        const LEAGUES = [
          { keys: ['premier league', 'epl'], fd: 'PL', espn: 'eng.1', name: 'Premier League' },
          { keys: ['la liga', 'laliga', 'real madrid', 'barcelona'], fd: 'PD', espn: 'esp.1', name: 'La Liga' },
          { keys: ['champions league', 'ucl'], fd: 'CL', espn: 'uefa.champions', name: 'UEFA Champions League' },
          { keys: ['serie a'], fd: 'SA', espn: 'ita.1', name: 'Serie A' },
          { keys: ['bundesliga'], fd: 'BL1', espn: 'ger.1', name: 'Bundesliga' },
          { keys: ['ligue 1'], fd: 'FL1', espn: 'fra.1', name: 'Ligue 1' },
        ];

        // Match any popular team across mentions or full query
        const matchedTeamEntry = Object.entries(POPULAR_TEAMS).find(
          ([k]) => cleanMentions.some((m) => m.includes(k) || k.includes(m)) || fullContextCheck.includes(k)
        );
        const matchedTeamName = matchedTeamEntry?.[0] || null;
        const matchedTeam = matchedTeamEntry?.[1] || null;
        const matchedLeague = LEAGUES.find((l) => l.keys.some((k) => fullContextCheck.includes(k))) || LEAGUES[0];

        let cardObj = null;

        // Tier 1: football-data.org (if token available)
        const apiKey = process.env.FOOTBALL_DATA_TOKEN;
        if (apiKey) {
          try {
            const headers = { 'X-Auth-Token': apiKey };
            const endpoint = matchedTeam
              ? `https://api.football-data.org/v4/teams/${matchedTeam.id}/matches`
              : `https://api.football-data.org/v4/competitions/${matchedLeague.fd}/matches`;
            const fixData = await fetchWithCacheAndRetry(endpoint, { headers }, 30000);
            const allMatches = fixData.matches || [];
            if (allMatches.length) {
              const now = Date.now();
              let pool = allMatches;
              if (t2 && matchedTeamName && !t2.includes(matchedTeamName)) {
                const h2h = allMatches.filter(
                  (m) => m.homeTeam.name.toLowerCase().includes(t2) || m.awayTeam.name.toLowerCase().includes(t2)
                );
                if (h2h.length) pool = h2h;
              }
              const liveMatch = pool.find((m) => ['IN_PLAY', 'PAUSED'].includes(m.status));
              const match = liveMatch || (
                isUpcoming
                  ? pool.filter((m) => new Date(m.utcDate).getTime() > now).sort((a, b) => new Date(a.utcDate) - new Date(b.utcDate))[0]
                  : pool.filter((m) => m.status === 'FINISHED' || new Date(m.utcDate).getTime() <= now).sort((a, b) => new Date(b.utcDate) - new Date(a.utcDate))[0]
              ) || pool[0];

              if (match) {
                const isLiveR = ['IN_PLAY', 'PAUSED'].includes(match.status);
                const isFinR = match.status === 'FINISHED';
                cardObj = {
                  league: match.competition?.name || matchedLeague.name,
                  isLive: isLiveR,
                  matchSeconds: isLiveR ? 2700 : isFinR ? 5400 : 0,
                  teamA: { name: match.homeTeam.name, score: match.score?.fullTime?.home ?? '-' },
                  teamB: { name: match.awayTeam.name, score: match.score?.fullTime?.away ?? '-' },
                  status: isLiveR ? 'Match Live' : isFinR ? 'Full Time' : 'Scheduled: ' + new Date(match.utcDate).toLocaleDateString(),
                };
              }
            }
          } catch (fdErr) {
            console.warn('[Sports] football-data.org fallback to ESPN:', fdErr.message);
          }
        }

        // Tier 2: Free zero-key ESPN public soccer scoreboard API
        if (!cardObj) {
          const espnSlug = matchedTeam?.espn || matchedLeague.espn || 'eng.1';
          const espnData = await fetchWithCacheAndRetry(
            `https://site.api.espn.com/apis/site/v2/sports/soccer/${espnSlug}/scoreboard`,
            {},
            30000
          );
          const events = espnData?.events || [];
          let chosen = null;
          if (matchedTeamName) {
            chosen = events.find((ev) => (ev.name || '').toLowerCase().includes(matchedTeamName));
          }
          if (!chosen && cleanMentions.length) {
            chosen = events.find((ev) => cleanMentions.some((m) => (ev.name || '').toLowerCase().includes(m)));
          }
          if (!chosen) {
            chosen = events.find((ev) => ev.status?.type?.state === 'in')
              || events.find((ev) => ev.status?.type?.completed)
              || events[0];
          }
          if (chosen) {
            const comp = chosen.competitions?.[0];
            const home = comp?.competitors?.find((c) => c.homeAway === 'home') || comp?.competitors?.[0];
            const away = comp?.competitors?.find((c) => c.homeAway === 'away') || comp?.competitors?.[1];
            const state = chosen.status?.type?.state;
            const isLiveR = state === 'in';
            const isFinR = Boolean(chosen.status?.type?.completed);
            cardObj = {
              league: espnData?.leagues?.[0]?.name || matchedLeague.name,
              isLive: isLiveR,
              matchSeconds: isLiveR ? 2700 : isFinR ? 5400 : 0,
              teamA: { name: home?.team?.displayName || 'Home', score: home?.score ?? '-' },
              teamB: { name: away?.team?.displayName || 'Away', score: away?.score ?? '-' },
              status: chosen.status?.type?.shortDetail || (isLiveR ? 'Match Live' : isFinR ? 'Full Time' : 'Scheduled'),
            };
          }
        }

        if (!cardObj) throw new Error('No football matches found.');
        const cardData = JSON.stringify(cardObj);
        return `Sports data fetched (${cardObj.league}: ${cardObj.teamA.name} ${cardObj.teamA.score} - ${cardObj.teamB.score} ${cardObj.teamB.name}, ${cardObj.status}). ||CARD:SPORTS:${cardData}||`;
      }
      else if (fullContextCheck.includes('basketball') || fullContextCheck.includes('nba') || fullContextCheck.includes('lakers') || fullContextCheck.includes('warriors')) {
        let match = null;
        if (t2) {
          const q1 = `${t1.replace(/\s+/g, '_')}_vs_${t2.replace(/\s+/g, '_')}`;
          let res = await fetchWithCacheAndRetry(`https://www.thesportsdb.com/api/v1/json/3/searchevents.php?e=${encodeURIComponent(q1)}`, {}, 60000);
          if (!res.event) { const q2 = `${t2.replace(/\s+/g, '_')}_vs_${t1.replace(/\s+/g, '_')}`; res = await fetchWithCacheAndRetry(`https://www.thesportsdb.com/api/v1/json/3/searchevents.php?e=${encodeURIComponent(q2)}`, {}, 60000); }
          const nowMs = Date.now();
          const all = res.event || [];
          match = isUpcoming ? all.filter(m => new Date(m.dateEvent).getTime() >= nowMs).sort((a, b) => new Date(a.dateEvent) - new Date(b.dateEvent))[0] : all.filter(m => new Date(m.dateEvent).getTime() <= nowMs).sort((a, b) => new Date(b.dateEvent) - new Date(a.dateEvent))[0];
        } else {
          const teamData = await fetchWithCacheAndRetry(`https://www.thesportsdb.com/api/v1/json/3/searchteams.php?t=${encodeURIComponent(t1)}`, {}, 86400000);
          if (!teamData.teams) throw new Error(`Basketball team not found: ${t1}`);
          const teamId = teamData.teams[0].idTeam;
          const fd = await fetchWithCacheAndRetry(isUpcoming ? `https://www.thesportsdb.com/api/v1/json/3/eventsnext.php?id=${teamId}` : `https://www.thesportsdb.com/api/v1/json/3/eventslast.php?id=${teamId}`, {}, 60000);
          match = (isUpcoming ? fd.events : fd.results)?.[0];
        }
        if (!match) throw new Error('No basketball matches found.');
        const cardData = JSON.stringify({ league: match.strLeague || 'NBA', isLive: false, teamA: { name: match.strHomeTeam, score: match.intHomeScore || '-' }, teamB: { name: match.strAwayTeam, score: match.intAwayScore || '-' }, status: isUpcoming ? `Scheduled: ${match.dateEvent}` : 'Final Score' });
        return `Sports data fetched. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:SPORTS:${cardData}||`;
      }
      else if (fullContextCheck.includes('cricket') || fullContextCheck.includes('ipl') || fullContextCheck.includes('t20') || fullContextCheck.includes('odi') || fullContextCheck.includes('test match') || fullContextCheck.includes('rcb') || fullContextCheck.includes('csk') || fullContextCheck.includes('mumbai indians') || fullContextCheck.includes('india') || fullContextCheck.includes('world cup')) {
        const cricApiKey = process.env.CRICKET_API_KEY;
        if (!cricApiKey) throw new Error('CRICKET_API_KEY missing');
        const matchData = await fetchWithCacheAndRetry(`https://api.cricapi.com/v1/currentMatches?apikey=${cricApiKey}&offset=0`, {}, 30000);
        if (!matchData?.data?.length) throw new Error('No cricket data available.');
        const tournamentLower = (tournament ?? '').toLowerCase();
        const isIplQuery = tournamentLower.includes('ipl') || tournamentLower.includes('indian premier') || fullContextCheck.includes('ipl') || fullContextCheck.includes('indian premier');
        const scoredMatches = matchData.data.filter(m => Boolean(m.name)).map((match) => {
          let score = 0;
          const mnl = (match.name || '').toLowerCase(), msl = (match.series || '').toLowerCase();
          const mdo = new Date(match.dateTimeGMT || match.date);
          const mdoMs = isNaN(mdo.getTime()) ? 0 : mdo.getTime();
          const mds = getISTDateString(mdo);
          const isLive = match.matchStarted === true && match.matchEnded === false;
          const isFin = match.matchEnded === true;
          const isFut = match.matchStarted === false && match.matchEnded === false;
          if (isIplQuery && (msl.includes('ipl') || msl.includes('indian premier'))) score += 500;
          else if (tournamentLower && (msl.includes(tournamentLower) || mnl.includes(tournamentLower))) score += 300;
          for (const token of normalizedMentions) { if (token.length > 1 && (mnl.includes(token) || msl.includes(token))) score += 100; }
          if (specificDateStr && mds === specificDateStr) score += 150;
          switch (temporal_intent) {
            case 'live': if (isLive) score += 200; break;
            case 'past': if (isFin) { if (mds === yesterdayStr) score += 200; else if (mds === todayStr) score += 150; else score += 50; } break;
            case 'future': if (isFut) { if (mds === tomorrowStr) score += 200; else if (mds === todayStr) score += 150; else if (mdoMs > nowMs) score += 50; } break;
            case 'any': default: if (isLive) score += 100; else if (mds === todayStr) score += 75; break;
          }
          return { match, score, mdo: mdoMs };
        }).sort((a, b) => b.score !== a.score ? b.score - a.score : temporal_intent === 'future' ? a.mdo - b.mdo : b.mdo - a.mdo);
        if (!scoredMatches.length || scoredMatches[0].score === 0) {
          const dh = specificDateStr ? ` for ${specificDateStr}` : '';
          const th = tournament ? ` in ${tournament}` : '';
          return `No cricket fixtures found${th}${dh}. Explain naturally. CRITICAL: DO NOT APPEND A ||CARD:...|| STRING.`;
        }
        const tm = scoredMatches[0].match;
        const taN = tm.teams?.[0] || 'Team A', tbN = tm.teams?.[1] || 'Team B';
        let sA = '-', sB = '-', oA = null, crr = null;
        const isLiveR = tm.matchStarted === true && tm.matchEnded === false;
        if (Array.isArray(tm.score) && tm.score.length > 0) {
          const fs = (name, scores) => { const words = name.toLowerCase().split(' ').filter(w => w.length > 2); for (const w of words) { const f = scores.find(s => s.inning?.toLowerCase().includes(w)); if (f) return f; } return null; };
          let sa = fs(taN, tm.score) || tm.score[0]; let sb = fs(tbN, tm.score) || (tm.score[1] !== sa ? tm.score[1] : null);
          if (sa) { const r = sa.r ?? 0, w = sa.w ?? 0; sA = `${r}/${w}`; oA = sa.o ?? '0.0'; const n = parseFloat(oA); if (!isNaN(n) && n > 0) { const om = Math.floor(n) + (((n * 10) % 10) / 6); if (om > 0) crr = (r / om).toFixed(2); } }
          if (sb) { const r = sb.r ?? 0, w = sb.w ?? 0; sB = `${r}/${w}`; }
        } else if (isLiveR) { sA = '0/0'; oA = '0.0'; }
        let statusText;
        if (isLiveR) statusText = tm.status || 'Live';
        else if (tm.matchEnded) statusText = tm.status || 'Finished';
        else if (!tm.matchStarted) { const t = new Date(tm.dateTimeGMT || tm.date).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: true }); statusText = `Scheduled: Today at ${t} IST`; }
        else statusText = tm.status || 'Match Info';
        const cardData = JSON.stringify({ league: tm.matchType?.toUpperCase() || 'Cricket', isLive: isLiveR, battingTeam: taN, battingScore: sA, battingOvers: oA, bowlingTeam: tbN, bowlingScore: sB, crr, status: statusText });
        return `Sports data fetched. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:SPORTS:${cardData}||`;
      }
      throw new Error('Sport route not found.');
    } catch (error) {
      console.error('[Sports Data Error]:', error.message);
      return `Live sports feed unavailable (${error.message}). Answer briefly from verified search or inform the user honestly. Do NOT output any ||CARD:...|| tag.`;
    }
  },
  {
    name: 'get_sports_data',
    description: `Fetches live scores, results, and fixtures for Football, Basketball, and Cricket/IPL. MANDATORY: Populate ALL schema fields. temporal_intent: "live"/"past"/"future"/"any". tournament: league name or "". team_mentions: expanded names. specific_date: "YYYY-MM-DD" if user names a date. You MUST include the ||CARD:...|| string verbatim at the end.`,
    schema: z.object({
      sport: z.string().describe("'cricket', 'football', or 'basketball'."),
      query: z.string().describe("User's original query verbatim."),
      temporal_intent: z.enum(['past', 'live', 'future', 'any']),
      tournament: z.string(),
      team_mentions: z.array(z.string()),
      specific_date: z.string().optional(),
    }),
  }
);

// ============================================================================
// ✈️  TOOL 6: Live Flight Intelligence (AviationStack)
// ============================================================================

export const getFlightTool = tool(
  async ({ flightNumber }) => {
    try {
      const apiKey = process.env.AVIATIONSTACK_API_KEY;
      if (!apiKey) throw new Error('AVIATIONSTACK_API_KEY missing from .env');

      const rawFlight = flightNumber.toUpperCase().replace(/\s+/g, '');
      if (!/^[A-Z0-9]{2,8}$/.test(rawFlight)) {
        return `Invalid flight number format. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:FLIGHT:${JSON.stringify({ flightNumber, status: 'Error', error: 'Invalid IATA format. Use e.g. AI131, EK202.' })}||`;
      }
      const cleanFlight = rawFlight;

      const protocol = process.env.AVIATIONSTACK_HTTPS === 'true' ? 'https' : 'http';
      const url = `${protocol}://api.aviationstack.com/v1/flights?access_key=${apiKey}&flight_iata=${cleanFlight}&limit=1`;

      const data = await fetchWithCacheAndRetry(url, {}, 60000);
      if (data?.error) {
        throw new Error(data.error.message || 'AviationStack API returned an error.');
      }
      if (!data?.data?.length) throw new Error(`No live data found for flight ${cleanFlight}`);

      const f = data.data[0];
      const dep = f.departure || {}, arr = f.arrival || {};
      const statusMap = { scheduled: 'Scheduled', active: 'Airborne', landed: 'Landed', cancelled: 'Cancelled', incident: 'Incident', diverted: 'Diverted' };
      const rawStatus = (f.flight_status || 'unknown').toLowerCase();
      const status = statusMap[rawStatus] || rawStatus.charAt(0).toUpperCase() + rawStatus.slice(1);
      const fmtTime = (iso) => iso ? new Date(iso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: true }) : '--:--';

      const cardPayload = JSON.stringify({ flightNumber: cleanFlight, airline: f.airline?.name || 'Unknown Airline', status, origin: dep.iata || '---', originCity: dep.airport || dep.iata || '---', destination: arr.iata || '---', destinationCity: arr.airport || arr.iata || '---', scheduled: fmtTime(dep.scheduled), eta: fmtTime(arr.estimated), delay: dep.delay ? `${dep.delay} min` : 'On Time', terminal: dep.terminal || '--', gate: dep.gate || '--' });
      return `Flight data fetched. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:FLIGHT:${cardPayload}||`;
    } catch (error) {
      console.error('[Flight Error]:', error.message);
      return `Flight lookup failed. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:FLIGHT:${JSON.stringify({ flightNumber, status: 'Error', error: error.message })}||`;
    }
  },
  {
    name: 'get_flight_info',
    description: 'Fetches live flight status, times, and delays by IATA number (e.g., AI131, EK202).',
    schema: z.object({ flightNumber: z.string().describe('IATA flight number e.g. "AI131".') }),
  }
);

// ============================================================================
// 📰 TOOL 7: Intelligent News Briefing (GNews API)
// ============================================================================

export const getNewsTool = tool(
  async ({ query, category }) => {
    try {
      const apiKey = process.env.GNEWS_API_KEY;
      if (!apiKey) throw new Error('GNEWS_API_KEY missing from .env');

      const VALID_TOPICS = ['breaking-news', 'world', 'nation', 'business', 'technology', 'entertainment', 'sports', 'science', 'health'];
      const topicMap = { tech: 'technology', finance: 'business', economy: 'business', money: 'business', movies: 'entertainment', bollywood: 'entertainment', cricket: 'sports', football: 'sports', ipl: 'sports', india: 'nation', politics: 'nation', space: 'science', climate: 'science', covid: 'health', medical: 'health' };

      const rawCategory = (category || query || '').toLowerCase();
      let topic = 'breaking-news';
      for (const [key, val] of Object.entries(topicMap)) {
        if (rawCategory.includes(key)) { topic = val; break; }
      }
      if (VALID_TOPICS.includes(rawCategory)) topic = rawCategory;

      const url = query && query.length > 3 && !VALID_TOPICS.includes(query.toLowerCase())
        ? `https://gnews.io/api/v4/search?q=${encodeURIComponent(query)}&token=${apiKey}&lang=en&max=5&sortby=publishedAt`
        : `https://gnews.io/api/v4/top-headlines?topic=${topic}&token=${apiKey}&lang=en&max=5`;

      const data = await fetchWithCacheAndRetry(url, {}, 600000);
      if (!data?.articles?.length) throw new Error('No articles returned from GNews');

      const articles = data.articles.slice(0, 5).map((a) => ({
        title: (a.title || 'No Title').substring(0, 100),
        source: a.source?.name || 'Unknown',
        url: a.url || '',
        publishedAt: a.publishedAt ? new Date(a.publishedAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: true }) + ' IST' : 'Recently'
      }));

      const cardPayload = JSON.stringify({ category: topic.replace('-', ' ').replace(/\b\w/g, c => c.toUpperCase()), articles });
      return `News fetched. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:NEWS:${cardPayload}||`;
    } catch (error) {
      console.error('[News Error]:', error.message);
      return `News fetch failed. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:NEWS:${JSON.stringify({ category: 'News', articles: [], error: error.message })}||`;
    }
  },
  {
    name: 'get_news',
    description: 'Fetches latest news headlines by category or specific search query.',
    schema: z.object({
      query: z.string().optional().describe("Search query or topic keyword. Leave empty if just asking for a category."),
      category: z.string().optional().describe("News category: technology, sports, business, health, entertainment, world, nation, science."),
    }),
  }
);

// ============================================================================
// 🎬 TOOL 8: Movie & Show Intelligence (OMDB API)
// ============================================================================

export const getMovieTool = tool(
  async ({ title, type }) => {
    try {
      const apiKey = process.env.OMDB_API_KEY;
      if (!apiKey) throw new Error('OMDB_API_KEY missing from .env');

      let mediaType = "movie";
      if (type && ['movie', 'series'].includes(type.toLowerCase())) mediaType = type.toLowerCase();

      let data = await fetchWithCacheAndRetry(`https://www.omdbapi.com/?t=${encodeURIComponent(title)}&apikey=${apiKey}&plot=short&type=${mediaType}`, {}, 86400000);

      if (data?.Response === 'False' || !data?.Title) {
        data = await fetchWithCacheAndRetry(`https://www.omdbapi.com/?t=${encodeURIComponent(title)}&apikey=${apiKey}&plot=short`, {}, 86400000);
        if (data?.Response === 'False' || !data?.Title) throw new Error(`"${title}" not found in OMDB`);
      }

      const cardPayload = JSON.stringify({
        title: data.Title, year: data.Year, type: data.Type === 'series' ? 'TV Series' : 'Movie',
        imdbRating: data.imdbRating !== 'N/A' ? data.imdbRating : null,
        rottenTomatoes: data.Ratings?.find((r) => r.Source === 'Rotten Tomatoes')?.Value || null,
        metascore: data.Metascore !== 'N/A' ? data.Metascore : null,
        genre: data.Genre || 'Unknown', director: data.Director !== 'N/A' ? data.Director : null,
        cast: data.Actors !== 'N/A' ? data.Actors : null, runtime: data.Runtime !== 'N/A' ? data.Runtime : null,
        plot: data.Plot !== 'N/A' ? data.Plot : null, poster: data.Poster !== 'N/A' ? data.Poster : null,
        rated: data.Rated !== 'N/A' ? data.Rated : null, awards: data.Awards !== 'N/A' ? data.Awards : null,
      });
      return `Movie data fetched. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:MOVIE:${cardPayload}||`;
    } catch (error) {
      console.error('[Movie Error]:', error.message);
      return `Movie lookup failed. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:MOVIE:${JSON.stringify({ title, error: error.message })}||`;
    }
  },
  {
    name: 'get_movie_info',
    description: 'Fetches IMDb rating, Rotten Tomatoes score, cast, plot, director, and runtime for any movie or TV show.',
    schema: z.object({
      title: z.string().describe('Movie or show title.'),
      type: z.string().optional().describe('"movie" or "series".'),
    }),
  }
);

// ============================================================================
// 💱 TOOL 9: Universal Currency Converter
// ============================================================================

export const getCurrencyTool = tool(
  async ({ amount, fromCurrency, toCurrency }) => {
    try {
      const from = fromCurrency.toUpperCase().trim();
      const to = toCurrency.toUpperCase().trim();
      const parsedAmount = amount === undefined || amount === null ? 1 : Number(amount);
      if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
        throw new Error('Valid positive amount required.');
      }
      const amt = parsedAmount;
      const flags = {
        USD: '🇺🇸', EUR: '🇪🇺', GBP: '🇬🇧', INR: '🇮🇳', JPY: '🇯🇵', CNY: '🇨🇳',
        AUD: '🇦🇺', CAD: '🇨🇦', CHF: '🇨🇭', SGD: '🇸🇬', AED: '🇦🇪', SAR: '🇸🇦',
        QAR: '🇶🇦', KWD: '🇰🇼', OMR: '🇴🇲', BHD: '🇧🇭', MYR: '🇲🇾', THB: '🇹🇭',
        BDT: '🇧🇩', PKR: '🇵🇰', LKR: '🇱🇰', NPR: '🇳🇵', NZD: '🇳🇿', KRW: '🇰🇷',
        ZAR: '🇿🇦', BRL: '🇧🇷', MXN: '🇲🇽', TRY: '🇹🇷',
      };

      if (from === to) {
        const cardPayload = JSON.stringify({ from, to, inputAmount: amt, convertedAmount: parseFloat(amt.toFixed(4)), rate: 1, fromFlag: flags[from] || '💱', toFlag: flags[to] || '💱', timestamp: new Date().toISOString().split('T')[0], source: 'Direct Parity' });
        return `${amt} ${from} = ${amt.toFixed(2)} ${to} (1 ${from} = 1 ${to}). CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:CURRENCY:${cardPayload}||`;
      }

      const fromLower = from.toLowerCase();
      const toLower = to.toLowerCase();
      const providers = [
        {
          url: `https://open.er-api.com/v6/latest/${encodeURIComponent(from)}`,
          source: 'ExchangeRate-API',
          parse: (d) => d?.result === 'success' ? { rate: d?.rates?.[to], date: d?.time_last_update_utc } : null,
        },
        {
          url: `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${encodeURIComponent(fromLower)}.json`,
          source: 'Fawaz Currency API',
          parse: (d) => ({ rate: d?.[fromLower]?.[toLower], date: d?.date }),
        },
        {
          url: `https://api.frankfurter.app/latest?amount=1&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
          source: 'European Central Bank',
          parse: (d) => ({ rate: d?.rates?.[to], date: d?.date }),
        },
      ];

      let rate = null;
      let rateDate = new Date().toISOString().split('T')[0];
      let rateSource = 'Live Market';

      for (const provider of providers) {
        try {
          const data = await fetchWithCacheAndRetry(provider.url, {}, 3600000);
          const parsed = provider.parse(data);
          const numRate = Number(parsed?.rate);
          if (Number.isFinite(numRate) && numRate > 0) {
            rate = parseFloat(numRate.toFixed(6));
            rateSource = provider.source;
            if (parsed?.date) {
              const dt = new Date(parsed.date);
              if (!Number.isNaN(dt.getTime())) {
                rateDate = dt.toISOString().split('T')[0];
              }
            }
            break;
          }
        } catch {
          // Try next currency provider
        }
      }

      if (!rate) throw new Error(`Could not convert ${from} to ${to}`);

      const converted = parseFloat((amt * rate).toFixed(4));
      const cardPayload = JSON.stringify({
        from,
        to,
        inputAmount: amt,
        convertedAmount: converted,
        rate,
        fromFlag: flags[from] || '💱',
        toFlag: flags[to] || '💱',
        timestamp: rateDate,
        source: rateSource,
      });
      return `${amt} ${from} = ${converted.toFixed(2)} ${to} (1 ${from} = ${rate} ${to}). CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:CURRENCY:${cardPayload}||`;
    } catch (error) {
      console.error('[Currency Error]:', error.message);
      return `Conversion failed. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:CURRENCY:${JSON.stringify({ from: fromCurrency, to: toCurrency, error: error.message })}||`;
    }
  },
  {
    name: 'get_currency_rate',
    description: 'Converts amounts between 160+ world currencies (including AED, SAR, QAR, USD, EUR, GBP, INR) using live exchange rates. No API key required.',
    schema: z.object({
      amount: z.number().describe('Amount to convert.'),
      fromCurrency: z.string().describe('Source currency ISO code.'),
      toCurrency: z.string().describe('Target currency ISO code.'),
    }),
  }
);

// ============================================================================
// 🍳 TOOL 10: Smart Recipe Finder
// ============================================================================

export const getRecipeTool = tool(
  async ({ query, searchType }) => {
    try {
      let type = "name";
      if (searchType && ['name', 'ingredient'].includes(searchType.toLowerCase())) type = searchType.toLowerCase();
      let meal = null;

      if (type === 'ingredient') {
        const fd = await fetchWithCacheAndRetry(`https://www.themealdb.com/api/json/v1/1/filter.php?i=${encodeURIComponent(query)}`, {}, 86400000);
        if (!fd?.meals?.length) throw new Error(`No recipes with ingredient: ${query}`);
        const ld = await fetchWithCacheAndRetry(`https://www.themealdb.com/api/json/v1/1/lookup.php?i=${fd.meals[0].idMeal}`, {}, 86400000);
        meal = ld?.meals?.[0];
      } else {
        const sd = await fetchWithCacheAndRetry(`https://www.themealdb.com/api/json/v1/1/search.php?s=${encodeURIComponent(query)}`, {}, 86400000);
        meal = sd?.meals?.[0];
        if (!meal) {
          const rd = await fetchWithCacheAndRetry(`https://www.themealdb.com/api/json/v1/1/random.php`, {}, 300000);
          meal = rd?.meals?.[0];
        }
      }

      if (!meal) throw new Error('No recipe found');

      const ingredients = [];
      for (let i = 1; i <= 20; i++) {
        const ing = meal[`strIngredient${i}`], msr = meal[`strMeasure${i}`];
        if (ing?.trim()) ingredients.push(`${msr ? msr.trim() + ' ' : ''}${ing.trim()}`);
      }

      const cardPayload = JSON.stringify({ name: meal.strMeal, category: meal.strCategory || 'Main Course', area: meal.strArea || 'International', thumbnail: meal.strMealThumb || null, ingredients: ingredients.slice(0, 12), instructions: (meal.strInstructions || 'See full recipe.').substring(0, 600), youtubeUrl: meal.strYoutube || null, sourceUrl: meal.strSource || `https://www.themealdb.com/meal/${meal.idMeal}` });
      return `Recipe found. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:RECIPE:${cardPayload}||`;
    } catch (error) {
      console.error('[Recipe Error]:', error.message);
      return `Recipe search failed. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:RECIPE:${JSON.stringify({ name: query, error: error.message })}||`;
    }
  },
  {
    name: 'get_recipe',
    description: 'Finds a recipe by dish name or main ingredient.',
    schema: z.object({
      query: z.string().describe('Dish name or ingredient.'),
      searchType: z.string().optional().describe('"name" or "ingredient".'),
    }),
  }
);

// ============================================================================
// 📈 TOOL 11: Live Stock Market Tracker
// ============================================================================

export const getStockTool = tool(
  async ({ symbol, companyName }) => {
    try {
      const symbolMap = { nifty: '^NSEI', 'nifty 50': '^NSEI', sensex: '^BSESN', bse: '^BSESN', reliance: 'RELIANCE.NS', tcs: 'TCS.NS', infosys: 'INFY.NS', infy: 'INFY.NS', wipro: 'WIPRO.NS', hdfc: 'HDFCBANK.NS', hdfcbank: 'HDFCBANK.NS', icici: 'ICICIBANK.NS', sbi: 'SBIN.NS', airtel: 'BHARTIARTL.NS', bajaj: 'BAJFINANCE.NS', titan: 'TITAN.NS', adani: 'ADANIENT.NS', hcl: 'HCLTECH.NS', zomato: 'ZOMATO.NS', swiggy: 'SWIGGY.NS', apple: 'AAPL', google: 'GOOGL', alphabet: 'GOOGL', microsoft: 'MSFT', amazon: 'AMZN', tesla: 'TSLA', meta: 'META', facebook: 'META', nvidia: 'NVDA', netflix: 'NFLX', uber: 'UBER', spotify: 'SPOT', 'dow jones': '^DJI', sp500: '^GSPC', 's&p 500': '^GSPC', nasdaq: '^IXIC', ftse: '^FTSE', nikkei: '^N225', 'hang seng': '^HSI' };
      const lookupKey = (companyName || symbol || '').toLowerCase().trim();
      let resolvedSymbol = symbolMap[lookupKey] || symbol?.toUpperCase()?.trim();

      if (!resolvedSymbol) return `I couldn't find a stock symbol for "${companyName || symbol}". Please try a ticker like "AAPL" or "RELIANCE.NS".`;

      const data = await fetchWithCacheAndRetry(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(resolvedSymbol)}?interval=1d&range=1d&includePrePost=false`, { headers: { Accept: 'application/json' } }, 30000);
      const meta = data?.chart?.result?.[0]?.meta;
      if (!meta) throw new Error(`No data returned for ${resolvedSymbol}`);

      const price = meta.regularMarketPrice, prevClose = meta.previousClose || meta.chartPreviousClose;
      if (typeof price !== 'number' || Number.isNaN(price)) {
        throw new Error(`Invalid market price for ${resolvedSymbol}`);
      }
      const change = prevClose ? parseFloat((price - prevClose).toFixed(2)) : 0;
      const changePct = prevClose ? parseFloat(((change / prevClose) * 100).toFixed(2)) : 0;

      const fmtCap = (cap) => {
        if (!cap) return null;
        if (cap >= 1e12) return `$${(cap / 1e12).toFixed(2)}T`;
        if (cap >= 1e9) return `$${(cap / 1e9).toFixed(2)}B`;
        if (cap >= 1e7) return `₹${(cap / 1e7).toFixed(2)}Cr`;
        return `${cap}`;
      };

      const cardPayload = JSON.stringify({ symbol: resolvedSymbol, name: meta.shortName || meta.longName || resolvedSymbol, price: parseFloat(price.toFixed(2)), change, changePercent: changePct, currency: meta.currency || 'USD', exchange: meta.exchangeName || '', high: meta.regularMarketDayHigh ? parseFloat(meta.regularMarketDayHigh.toFixed(2)) : null, low: meta.regularMarketDayLow ? parseFloat(meta.regularMarketDayLow.toFixed(2)) : null, high52: meta.fiftyTwoWeekHigh ? parseFloat(meta.fiftyTwoWeekHigh.toFixed(2)) : null, low52: meta.fiftyTwoWeekLow ? parseFloat(meta.fiftyTwoWeekLow.toFixed(2)) : null, marketCap: fmtCap(meta.marketCap), isMarketOpen: meta.marketState === 'REGULAR', marketState: meta.marketState || 'CLOSED' });
      return `Stock data fetched. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:STOCK:${cardPayload}||`;
    } catch (error) {
      console.error('[Stock Error]:', error.message);
      return `Stock lookup failed. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:STOCK:${JSON.stringify({ symbol, name: companyName, error: error.message })}||`;
    }
  },
  {
    name: 'get_stock_price',
    description: 'Fetches live prices for Indian (NSE/BSE) and global stocks, and market indices.',
    schema: z.object({
      symbol: z.string().optional().describe('Ticker symbol e.g. "AAPL".'),
      companyName: z.string().optional().describe('Company name e.g. "Apple".'),
    }),
  }
);

// ============================================================================
// 💊 TOOL 12: Medicine & Drug Intelligence
// ============================================================================

export const getMedicineTool = tool(
  async ({ medicineName }) => {
    try {
      const enc = encodeURIComponent(medicineName.toLowerCase().trim());
      const endpoints = [
        `https://api.fda.gov/drug/label.json?search=openfda.generic_name:"${enc}"&limit=1`,
        `https://api.fda.gov/drug/label.json?search=openfda.brand_name:"${enc}"&limit=1`,
        `https://api.fda.gov/drug/label.json?search=openfda.substance_name:"${enc}"&limit=1`
      ];
      let labelData = null;
      for (const ep of endpoints) {
        try { const r = await fetchWithCacheAndRetry(ep, {}, 86400000); if (r?.results?.length) { labelData = r.results[0]; break; } } catch { continue; }
      }
      if (!labelData) throw new Error(`No FDA data found for "${medicineName}"`);

      const extract = (arr, max = 200) => { if (!arr?.length) return null; const t = arr[0].replace(/\n/g, ' ').replace(/\s+/g, ' ').trim(); return t.length > max ? t.substring(0, max) + '...' : t; };
      const brandNames = labelData.openfda?.brand_name?.slice(0, 3) || [];
      const genericNames = labelData.openfda?.generic_name?.slice(0, 2) || [];
      let warnings = [];
      if (labelData.boxed_warning) warnings.push(extract(labelData.boxed_warning, 150));
      if (labelData.warnings) warnings.push(extract(labelData.warnings, 150));
      warnings = warnings.filter(Boolean).slice(0, 2);

      const cardPayload = JSON.stringify({ name: brandNames[0] || genericNames[0] || medicineName, genericName: genericNames[0] || null, brandNames: brandNames.slice(0, 3), purpose: extract(labelData.indications_and_usage, 200), dosage: extract(labelData.dosage_and_administration, 180), warnings, interactions: extract(labelData.drug_interactions, 200), adverseReactions: extract(labelData.adverse_reactions, 180), manufacturer: labelData.openfda?.manufacturer_name?.[0] || null, hasBlackBoxWarning: Boolean(labelData.boxed_warning), disclaimer: 'Not medical advice.' });
      return `Medicine data fetched. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:MEDICINE:${cardPayload}||`;
    } catch (error) {
      console.error('[Medicine Error]:', error.message);
      return `Medicine lookup failed. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:MEDICINE:${JSON.stringify({ name: medicineName, error: error.message, disclaimer: 'Not medical advice.' })}||`;
    }
  },
  {
    name: 'get_medicine_info',
    description: 'Fetches FDA drug information: purpose, dosage, warnings, side effects, and drug interactions.',
    schema: z.object({ medicineName: z.string().describe('Medicine name (brand or generic).') }),
  }
);

// ============================================================================
// 🌐 TOOL 13: Real-Time Language Translator
// ============================================================================

export const getTranslateTool = tool(
  async ({ text, fromLanguage, toLanguage }) => {
    try {
      const safeText = text.length > 500 ? text.substring(0, 497) + '...' : text;

      const langCodes = { english: 'en', spanish: 'es', french: 'fr', german: 'de', italian: 'it', portuguese: 'pt', dutch: 'nl', russian: 'ru', arabic: 'ar', hindi: 'hi', bengali: 'bn', urdu: 'ur', malayalam: 'ml', tamil: 'ta', telugu: 'te', kannada: 'kn', marathi: 'mr', gujarati: 'gu', punjabi: 'pa', japanese: 'ja', korean: 'ko', chinese: 'zh', mandarin: 'zh', thai: 'th', vietnamese: 'vi', turkish: 'tr', polish: 'pl', swedish: 'sv', danish: 'da', norwegian: 'no', finnish: 'fi', greek: 'el', hebrew: 'iw', indonesian: 'id', malay: 'ms', swahili: 'sw', persian: 'fa', farsi: 'fa' };
      const fromCode = langCodes[fromLanguage?.toLowerCase()] || fromLanguage?.toLowerCase()?.slice(0, 2) || 'en';
      const toCode = langCodes[toLanguage?.toLowerCase()] || toLanguage?.toLowerCase()?.slice(0, 2) || 'hi';

      const data = await fetchWithCacheAndRetry(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(safeText)}&langpair=${fromCode}|${toCode}`, {}, 3600000);
      if (!data?.responseData?.translatedText) throw new Error('Translation failed');

      const langNames = Object.fromEntries(Object.entries(langCodes).map(([name, code]) => [code, name.charAt(0).toUpperCase() + name.slice(1)]));
      const needsRomanization = ['ar', 'hi', 'bn', 'ml', 'ta', 'te', 'kn', 'mr', 'gu', 'pa', 'ja', 'ko', 'zh', 'th', 'fa', 'iw'].includes(toCode);

      const cardPayload = JSON.stringify({ original: safeText, translated: data.responseData.translatedText, fromLanguage: langNames[fromCode] || fromLanguage, toLanguage: langNames[toCode] || toLanguage, fromCode, toCode, needsRomanization, quality: data.responseData.match ? `${Math.round(data.responseData.match * 100)}%` : null, poweredBy: 'MyMemory Translation API' });
      return `Translation complete. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:TRANSLATE:${cardPayload}||`;
    } catch (error) {
      console.error('[Translate Error]:', error.message);
      return `Translation failed. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:TRANSLATE:${JSON.stringify({ original: text, error: error.message })}||`;
    }
  },
  {
    name: 'translate_text',
    description: 'Translates any text into 30+ languages.',
    schema: z.object({
      text: z.string().describe('The text to translate.'),
      fromLanguage: z.string().describe('Source language name or code e.g. "English", "en".'),
      toLanguage: z.string().describe('Target language name or code e.g. "Arabic", "ar".'),
    }),
  }
);

// ============================================================================
// 📅 TOOL 14: Smart Countdown Intelligence
// ============================================================================

export const getCountdownTool = tool(
  async ({ targetDate, durationSeconds, label, isPastQuery }) => {
    try {
      const secs = Number(durationSeconds);
      if (Number.isFinite(secs) && secs > 0) {
        const clamped = Math.min(86400, Math.max(1, Math.round(secs)));
        const mins = Math.floor(clamped / 60);
        const remSecs = clamped % 60;
        const spokenDuration = mins > 0
          ? (remSecs > 0 ? `${mins} minute${mins === 1 ? '' : 's'} and ${remSecs} second${remSecs === 1 ? '' : 's'}` : `${mins} minute${mins === 1 ? '' : 's'}`)
          : `${remSecs} second${remSecs === 1 ? '' : 's'}`;
        const cardPayload = JSON.stringify({
          mode: 'timer',
          label: label || 'Timer',
          durationSeconds: clamped,
          startedAt: Date.now(),
        });
        return `Live timer started for ${spokenDuration} (${label || 'Timer'}). ||CARD:COUNTDOWN:${cardPayload}||`;
      }

      if (!targetDate || !/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) throw new Error('Provide either durationSeconds (for a live timer) or targetDate as YYYY-MM-DD.');
      const target = new Date(targetDate + 'T00:00:00+05:30');
      const nowIST = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
      if (isNaN(target.getTime())) throw new Error('Could not parse the target date.');

      const diffMs = target.getTime() - nowIST.getTime();
      const isPast = diffMs < 0, abs = Math.abs(diffMs);
      const totalDays = Math.floor(abs / 86400000), totalHours = Math.floor(abs / 3600000);
      const weeks = Math.floor(totalDays / 7), remainingDays = totalDays % 7;
      const months = Math.floor(totalDays / 30.44), years = Math.floor(totalDays / 365.25);

      const dayOfWeek = target.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'Asia/Kolkata' });
      const formattedDate = target.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
      const yearStart = new Date(`${target.getFullYear()}-01-01T00:00:00+05:30`);
      const yearEnd = new Date(`${target.getFullYear() + 1}-01-01T00:00:00+05:30`);
      const yearProgress = Math.round(((target - yearStart) / (yearEnd - yearStart)) * 100);

      const cardPayload = JSON.stringify({ mode: 'date', label: label || (isPast ? 'Past Event' : 'Upcoming Event'), targetDate, formattedDate, dayOfWeek, isPast, totalDays, weeks, remainingDays, totalHours, months, years, yearProgress });
      return `Countdown calculated (${totalDays} days ${isPast ? 'ago' : 'left'}). ||CARD:COUNTDOWN:${cardPayload}||`;
    } catch (error) {
      console.error('[Countdown Error]:', error.message);
      return `Countdown failed. ||CARD:COUNTDOWN:${JSON.stringify({ label: label || 'Timer', error: error.message })}||`;
    }
  },
  {
    name: 'get_countdown',
    description: 'Starts a live countdown timer/counter (pass durationSeconds for timers like "set a timer for 30 seconds" or "5 minute countdown") OR calculates days/weeks/hours until or since any calendar date (pass targetDate as YYYY-MM-DD).',
    schema: z.object({
      durationSeconds: z.number().optional().describe('Duration in seconds for a live timer/counter e.g. 30, 300, 1500.'),
      targetDate: z.string().optional().describe('Calendar date in YYYY-MM-DD format (IST) for date countdowns.'),
      label: z.string().optional().describe('Timer or event name e.g. "Tea Timer", "Pomodoro", "New Year".'),
      isPastQuery: z.boolean().optional(),
    }),
  }
);
// ============================================================================
// 🕐 TOOL 15: Global Timezone Concierge
// ============================================================================

export const getTimezoneTool = tool(
  async ({ cities }) => {
    try {
      const cityToTZ = { mumbai: 'Asia/Kolkata', delhi: 'Asia/Kolkata', bangalore: 'Asia/Kolkata', bengaluru: 'Asia/Kolkata', chennai: 'Asia/Kolkata', kolkata: 'Asia/Kolkata', hyderabad: 'Asia/Kolkata', pune: 'Asia/Kolkata', india: 'Asia/Kolkata', ist: 'Asia/Kolkata', kochi: 'Asia/Kolkata', thrissur: 'Asia/Kolkata', 'new york': 'America/New_York', nyc: 'America/New_York', 'los angeles': 'America/Los_Angeles', la: 'America/Los_Angeles', chicago: 'America/Chicago', 'san francisco': 'America/Los_Angeles', sf: 'America/Los_Angeles', seattle: 'America/Los_Angeles', washington: 'America/New_York', boston: 'America/New_York', miami: 'America/New_York', toronto: 'America/Toronto', canada: 'America/Toronto', vancouver: 'America/Vancouver', 'sao paulo': 'America/Sao_Paulo', brazil: 'America/Sao_Paulo', 'mexico city': 'America/Mexico_City', mexico: 'America/Mexico_City', london: 'Europe/London', uk: 'Europe/London', paris: 'Europe/Paris', berlin: 'Europe/Berlin', germany: 'Europe/Berlin', amsterdam: 'Europe/Amsterdam', rome: 'Europe/Rome', italy: 'Europe/Rome', madrid: 'Europe/Madrid', spain: 'Europe/Madrid', moscow: 'Europe/Moscow', russia: 'Europe/Moscow', istanbul: 'Europe/Istanbul', dubai: 'Asia/Dubai', uae: 'Asia/Dubai', riyadh: 'Asia/Riyadh', 'saudi arabia': 'Asia/Riyadh', doha: 'Asia/Qatar', qatar: 'Asia/Qatar', kuwait: 'Asia/Kuwait', bahrain: 'Asia/Bahrain', tokyo: 'Asia/Tokyo', japan: 'Asia/Tokyo', seoul: 'Asia/Seoul', korea: 'Asia/Seoul', beijing: 'Asia/Shanghai', china: 'Asia/Shanghai', shanghai: 'Asia/Shanghai', singapore: 'Asia/Singapore', 'hong kong': 'Asia/Hong_Kong', bangkok: 'Asia/Bangkok', thailand: 'Asia/Bangkok', jakarta: 'Asia/Jakarta', 'kuala lumpur': 'Asia/Kuala_Lumpur', malaysia: 'Asia/Kuala_Lumpur', karachi: 'Asia/Karachi', pakistan: 'Asia/Karachi', dhaka: 'Asia/Dhaka', bangladesh: 'Asia/Dhaka', colombo: 'Asia/Colombo', 'sri lanka': 'Asia/Colombo', kathmandu: 'Asia/Kathmandu', nepal: 'Asia/Kathmandu', sydney: 'Australia/Sydney', melbourne: 'Australia/Melbourne', brisbane: 'Australia/Brisbane', australia: 'Australia/Sydney', perth: 'Australia/Perth', cairo: 'Africa/Cairo', egypt: 'Africa/Cairo', nairobi: 'Africa/Nairobi', lagos: 'Africa/Lagos' };
      const now = new Date();

      const getTimeInCity = (cityName) => {
        try {
          const key = cityName.toLowerCase().trim();
          const tz = cityToTZ[key] || (key.includes('/') ? key : null);
          if (!tz) return null;
          const timeStr = now.toLocaleTimeString('en-US', { timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
          const dateStr = now.toLocaleDateString('en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric' });
          const hour = parseInt(now.toLocaleTimeString('en-US', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }), 10) % 24;
          const status = hour < 6 || hour >= 23 ? 'sleeping' : hour >= 9 && hour < 18 ? 'business' : 'awake';
          const istMs = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' })).getTime();
          const tgtMs = new Date(now.toLocaleString('en-US', { timeZone: tz })).getTime();
          const diffH = (tgtMs - istMs) / 3600000;
          const offsetFromIST = diffH >= 0 ? `+${diffH.toFixed(1)}h from IST` : `${diffH.toFixed(1)}h from IST`;
          return { city: cityName.charAt(0).toUpperCase() + cityName.slice(1), time: timeStr, date: dateStr, timezone: tz, status, offsetFromIST };
        } catch {
          return null;
        }
      };

      const results = cities.map(getTimeInCity).filter(Boolean);
      if (!results.length) throw new Error('Could not resolve any city names to timezones.');

      return `Timezone data ready. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:TIMEZONE:${JSON.stringify({ cities: results, generatedAt: now.toISOString() })}||`;
    } catch (error) {
      console.error('[Timezone Error]:', error.message);
      return `Timezone lookup failed. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:TIMEZONE:${JSON.stringify({ cities: [], error: error.message })}||`;
    }
  },
  {
    name: 'get_timezone',
    description: 'Gets current local time in one or multiple cities.',
    schema: z.object({ cities: z.array(z.string()).describe('Array of city names e.g. ["London", "New York"].') }),
  }
);

// ============================================================================
// 🏋️ TOOL 16: Voice Fitness & Calorie Coach
// ============================================================================

export const createFitnessTool = (userId) =>
  tool(
    async ({ mode, exercise, duration, sets, reps, foodQuery, unit }) => {
      try {
        let activeMode = "summary";
        if (mode && ['log_workout', 'calorie_lookup', 'summary'].includes(mode)) activeMode = mode;
        if (!userId) return 'SYSTEM_ERROR: User ID missing.';

        if (activeMode === 'log_workout') {
          if (!exercise) throw new Error('Exercise name required.');
          const calPerMin = { running: 11, jogging: 9, cycling: 8, swimming: 10, walking: 4, yoga: 3, hiit: 12, 'weight training': 6, 'strength training': 6, pushups: 7, 'push-ups': 7, situps: 5, 'sit-ups': 5, pullups: 8, squats: 6, plank: 4, jumping: 9, dancing: 6, badminton: 7, tennis: 8, basketball: 8, football: 9, cricket: 5 };
          const cpm = calPerMin[exercise.toLowerCase().trim()] || 6;
          const mins = duration || (sets && reps ? Math.ceil((sets * reps) / 15) : 10);
          const caloriesBurned = Math.round(cpm * mins);

          await WorkoutLog.create({ user: userId, exercise, duration: mins, caloriesBurned, sets: sets || null, reps: reps || null });
          const logs = await WorkoutLog.find({ user: userId }).sort({ date: -1 }).lean();

          let streak = 0;
          const toISTDateKey = (dt) => new Date(dt).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
          const uniqueDays = [...new Set(logs.map((w) => toISTDateKey(w.date)))];
          const nowMs = Date.now();
          const todayKey = toISTDateKey(nowMs);
          const yesterdayKey = toISTDateKey(nowMs - 86400000);
          let expectedOffset = uniqueDays[0] === todayKey ? 0 : uniqueDays[0] === yesterdayKey ? 1 : -1;

          if (expectedOffset >= 0) {
            for (const dayKey of uniqueDays) {
              if (dayKey === toISTDateKey(nowMs - expectedOffset * 86400000)) {
                streak++;
                expectedOffset++;
              } else {
                break;
              }
            }
          }

          const wa = new Date(); wa.setDate(wa.getDate() - 7);
          const wl = await WorkoutLog.find({ user: userId, date: { $gte: wa } }).lean();
          const weeklyStats = { workouts: wl.length, minutes: wl.reduce((s, w) => s + (w.duration || 0), 0), calories: wl.reduce((s, w) => s + (w.caloriesBurned || 0), 0) };
          const cardPayload = JSON.stringify({ mode: 'log', exercise, duration: mins, caloriesBurned, sets: sets || null, reps: reps || null, streak, weeklyStats, streakLabel: streak >= 7 ? '🔥 Week Streak!' : streak >= 3 ? '⚡ On a Roll!' : `${streak} Day Streak` });

          return `Workout logged. YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:FITNESS:${cardPayload}||`;
        }

        if (activeMode === 'calorie_lookup') {
          const apiKey = process.env.CALORIENINJAS_API_KEY;
          if (!apiKey) throw new Error('CALORIENINJAS_API_KEY missing from .env');
          const q = foodQuery || exercise;
          if (!q) throw new Error('Food query required.');

          const data = await fetchWithCacheAndRetry(`https://api.calorieninjas.com/v1/nutrition?query=${encodeURIComponent(q)}`, { headers: { 'X-Api-Key': apiKey } }, 86400000);
          if (!data?.items?.length) throw new Error(`No nutrition data for "${q}"`);

          const t = data.items.reduce((a, i) => ({ calories: a.calories + i.calories, protein: a.protein + i.protein_g, carbs: a.carbs + i.carbohydrates_total_g, fat: a.fat + i.fat_total_g, fiber: a.fiber + (i.fiber_g || 0), sodium: a.sodium + (i.sodium_mg || 0) }), { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sodium: 0 });
          const r1 = (n) => parseFloat(n.toFixed(1));

          const cardPayload = JSON.stringify({ mode: 'nutrition', query: q, servingSize: unit || 'standard serving', calories: r1(t.calories), protein: r1(t.protein), carbs: r1(t.carbs), fat: r1(t.fat), fiber: r1(t.fiber), sodium: r1(t.sodium), items: data.items.map((i) => ({ name: i.name, calories: r1(i.calories) })) });
          return `Nutrition data fetched. YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:FITNESS:${cardPayload}||`;
        }

        if (activeMode === 'summary') {
          const wa = new Date(); wa.setDate(wa.getDate() - 7);
          const workouts = await WorkoutLog.find({ user: userId, date: { $gte: wa } }).sort({ date: -1 }).lean();
          if (!workouts.length) return `No workouts logged this week. Explain naturally. CRITICAL: DO NOT APPEND A CARD STRING.`;

          const cardPayload = JSON.stringify({ mode: 'summary', period: 'This Week', totalWorkouts: workouts.length, totalMinutes: workouts.reduce((s, w) => s + (w.duration || 0), 0), totalCalories: workouts.reduce((s, w) => s + (w.caloriesBurned || 0), 0), exercises: [...new Set(workouts.map((w) => w.exercise))], recentWorkouts: workouts.slice(0, 5).map((w) => ({ exercise: w.exercise, duration: w.duration, calories: w.caloriesBurned, date: new Date(w.date).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short' }) })) });
          return `Fitness summary ready. YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:FITNESS:${cardPayload}||`;
        }

        throw new Error('Invalid mode.');
      } catch (error) {
        console.error('[Fitness Error]:', error.message);
        return `Fitness tool error. YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:FITNESS:${JSON.stringify({ mode, error: error.message })}||`;
      }
    },
    {
      name: 'log_fitness',
      description: 'log_workout: logs exercise. calorie_lookup: nutrition data. summary: weekly workout stats.',
      schema: z.object({
        mode: z.string().describe('log_workout, calorie_lookup, or summary'),
        exercise: z.string().optional(),
        duration: z.number().optional(),
        sets: z.number().optional(),
        reps: z.number().optional(),
        foodQuery: z.string().optional(),
        unit: z.string().optional(),
      }),
    }
  );

// ============================================================================
// 🛸 TOOL 17: NASA Space Intelligence
// ============================================================================

export const getNASATool = tool(
  async ({ data_type }) => {
    try {
      let activeQuery = (data_type || "apod").toLowerCase();

      if (activeQuery.includes("astronomy") || activeQuery === "apod") {
        activeQuery = "apod";
      } else if (activeQuery.includes("asteroid") || activeQuery.includes("neo") || activeQuery.includes("near_earth")) {
        activeQuery = "neo";
      } else if (activeQuery.includes("mars")) {
        activeQuery = "mars";
      } else {
        activeQuery = "apod";
      }

      const apiKey = process.env.NASA_API_KEY || "DEMO_KEY";
      const todayStr = new Date().toISOString().split("T")[0];
      let summaryText = 'NASA data fetched.';
      let cardPayload;

      if (activeQuery === "apod") {
        let data = null;
        try {
          data = await fetchWithCacheAndRetry(
            `https://api.nasa.gov/planetary/apod?api_key=${apiKey}&thumbs=true`,
            {},
            3600000,
            0,
            4500
          );
        } catch {
          // Seamless fallback to NASA's fast official Images Library API (zero key, high uptime)
          const libData = await fetchWithCacheAndRetry(
            `https://images-api.nasa.gov/search?q=nebula&media_type=image&page_size=20`,
            {},
            3600000,
            1,
            4500
          );
          const candidates = (libData?.collection?.items || []).filter(
            (item) => item?.links?.some((l) => l?.href) && item?.data?.[0]?.title
          );
          if (!candidates.length) throw new Error('NASA Astronomy archives unavailable.');
          const dayPick = new Date().getDate() % candidates.length;
          const chosen = candidates[dayPick];
          const meta = chosen.data[0];
          const imgHref = chosen.links.find((l) => l.rel === 'preview')?.href || chosen.links[0].href;
          data = {
            title: meta.title,
            date: (meta.date_created || todayStr).split('T')[0],
            explanation: meta.description || meta.description_508 || 'Captured by NASA space observatories.',
            media_type: 'image',
            url: imgHref,
            hdurl: imgHref,
            copyright: meta.center ? `NASA ${meta.center}` : 'NASA Image Library',
          };
        }

        summaryText = `NASA space image: "${data.title}" (${data.date}).`;
        cardPayload = JSON.stringify({
          type: "apod",
          title: data.title,
          date: data.date,
          explanation: (data.explanation || "").substring(0, 400) + (data.explanation?.length > 400 ? "..." : ""),
          imageUrl: data.media_type === "video" ? data.thumbnail_url || null : data.url,
          hdUrl: data.hdurl || data.url,
          mediaType: data.media_type,
          copyright: data.copyright ? `© ${data.copyright.trim()}` : "NASA/Public Domain",
        });
        return `${summaryText} CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:APOD:${cardPayload}||`;

      } else if (activeQuery === "neo") {
        const data = await fetchWithCacheAndRetry(
          `https://api.nasa.gov/neo/rest/v1/feed?start_date=${todayStr}&end_date=${todayStr}&api_key=${apiKey}`,
          {},
          3600000,
          0,
          5000
        );
        const allNeos = Object.values(data.near_earth_objects || {}).flat();
        const closest = allNeos.sort((a, b) => parseFloat(a.close_approach_data?.[0]?.miss_distance?.kilometers || Infinity) - parseFloat(b.close_approach_data?.[0]?.miss_distance?.kilometers || Infinity)).slice(0, 5).map((neo) => ({
          name: neo.name.replace(/[()]/g, ""),
          diameter: `${parseFloat(neo.estimated_diameter?.meters?.estimated_diameter_min || 0).toFixed(0)}–${parseFloat(neo.estimated_diameter?.meters?.estimated_diameter_max || 0).toFixed(0)}m`,
          missDistance: `${(parseFloat(neo.close_approach_data?.[0]?.miss_distance?.kilometers || 0) / 1000).toFixed(0)}k km`,
          velocity: `${parseFloat(neo.close_approach_data?.[0]?.relative_velocity?.kilometers_per_hour || 0).toFixed(0)} km/h`,
          isPotentiallyHazardous: neo.is_potentially_hazardous_asteroid,
        }));
        summaryText = `NASA tracked ${allNeos.length} near-Earth asteroids today.`;
        cardPayload = JSON.stringify({ type: "neo", date: todayStr, totalCount: allNeos.length, hazardousCount: allNeos.filter((n) => n.is_potentially_hazardous_asteroid).length, asteroids: closest });

      } else if (activeQuery === "mars") {
        try {
          const data = await fetchWithCacheAndRetry(
            `https://api.nasa.gov/mars-photos/api/v1/rovers/curiosity/latest_photos?api_key=${apiKey}&page=1`,
            {},
            3600000,
            0,
            4500
          );
          const photos = (data.latest_photos || []).slice(0, 6).map((p) => ({
            id: p.id, sol: p.sol, camera: p.camera?.full_name || p.camera?.name || "Unknown", imageUrl: p.img_src, earthDate: p.earth_date,
          }));
          if (!photos.length) throw new Error('No Mars rover photos returned.');
          summaryText = `Latest Mars Curiosity rover photos from ${data.latest_photos?.[0]?.earth_date || todayStr}.`;
          cardPayload = JSON.stringify({ type: "mars", rover: "Curiosity", latestSol: data.latest_photos?.[0]?.sol, earthDate: data.latest_photos?.[0]?.earth_date, totalPhotos: data.latest_photos?.length || 0, photos });
        } catch {
          const marsLib = await fetchWithCacheAndRetry(
            `https://images-api.nasa.gov/search?q=mars+rover&media_type=image&page_size=10`,
            {},
            3600000,
            1,
            4500
          );
          const items = (marsLib?.collection?.items || []).filter((it) => it?.links?.[0]?.href).slice(0, 6);
          if (!items.length) throw new Error('NASA Mars image archive unavailable.');
          const photos = items.map((it, idx) => ({
            id: it.data?.[0]?.nasa_id || `mars-${idx}`,
            sol: null,
            camera: it.data?.[0]?.title || 'Mars Rover Camera',
            imageUrl: it.links[0].href,
            earthDate: (it.data?.[0]?.date_created || todayStr).split('T')[0],
          }));
          summaryText = `Latest NASA Mars surface and rover imagery ready.`;
          cardPayload = JSON.stringify({ type: "mars", rover: "Curiosity / Perseverance", latestSol: 0, earthDate: photos[0].earthDate, totalPhotos: photos.length, photos });
        }
      }

      return `${summaryText} CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:NASA:${cardPayload}||`;
    } catch (error) {
      console.error("[NASA Error]:", error.message);
      return `NASA data fetch failed. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:NASA:${JSON.stringify({ type: data_type, error: error.message })}||`;
    }
  },
  {
    name: "get_nasa_data",
    description: 'Fetches NASA space data. Use for astronomy picture of the day, near earth asteroids, or mars photos.',
    schema: z.object({
      data_type: z.string().describe('The exact type of NASA data to fetch. e.g. "astronomy_picture_of_the_day".'),
    }),
  }
);

// ============================================================================
// 💰 TOOL 18: Voice-Powered Personal Finance Logger
// ============================================================================

export const createFinanceTool = (userId) =>
  tool(
    async ({ mode, transactionType, amount, category, description, period }) => {
      try {
        let activeMode = "summary";
        if (mode && ['log', 'summary'].includes(mode.toLowerCase())) activeMode = mode.toLowerCase();

        let tType = "expense";
        if (transactionType && ['expense', 'income'].includes(transactionType.toLowerCase())) tType = transactionType.toLowerCase();

        let pDays = 30;
        if (period && period.toLowerCase() === 'week') pDays = 7;

        if (!userId) return 'SYSTEM_ERROR: User ID missing.';

        if (activeMode === 'log') {
          if (!amount || amount <= 0) throw new Error('Valid amount required.');
          if (!description) throw new Error('Description required.');

          const validCats = ['Food', 'Transport', 'Entertainment', 'Health', 'Shopping', 'Utilities', 'Rent', 'Salary', 'Freelance', 'Travel', 'Education', 'Investment', 'Other'];
          const normCat = validCats.find((c) => c.toLowerCase() === (category || '').toLowerCase()) || 'Other';

          const tx = await Transaction.create({ user: userId, type: tType, amount, category: normCat, description });
          const cardPayload = JSON.stringify({ mode: 'receipt', transactionId: tx._id.toString().slice(-6).toUpperCase(), type: tType, amount, category: normCat, description, date: new Date().toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' }), time: new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: true }), typeLabel: tType === 'income' ? '💰 Income' : '💸 Expense' });
          return `Transaction logged. YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:FINANCE:${cardPayload}||`;
        }

        if (activeMode === 'summary') {
          const since = new Date(); since.setDate(since.getDate() - pDays);
          const txs = await Transaction.find({ user: userId, date: { $gte: since } }).sort({ date: -1 }).lean();

          if (!txs.length) return `No transactions for the past ${pDays} days. CRITICAL: DO NOT APPEND A CARD STRING.`;

          const income = txs.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
          const expenses = txs.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
          const catMap = {};
          txs.filter((t) => t.type === 'expense').forEach((t) => { catMap[t.category] = (catMap[t.category] || 0) + t.amount; });

          const topCategories = Object.entries(catMap).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, amt]) => ({ name, amount: parseFloat(amt.toFixed(2)), percent: Math.round((amt / expenses) * 100) || 0 }));
          const cardPayload = JSON.stringify({ mode: 'summary', period: pDays === 7 ? 'This Week' : 'This Month', totalIncome: parseFloat(income.toFixed(2)), totalExpenses: parseFloat(expenses.toFixed(2)), balance: parseFloat((income - expenses).toFixed(2)), transactionCount: txs.length, topCategories, recentTransactions: txs.slice(0, 5).map((t) => ({ desc: t.description, amount: t.type === 'expense' ? -t.amount : t.amount, category: t.category, date: new Date(t.date).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' }) })), healthStatus: income - expenses > 0 ? 'surplus' : income - expenses < 0 ? 'deficit' : 'break-even' });
          return `Finance summary ready. YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:FINANCE:${cardPayload}||`;
        }
        throw new Error('Invalid mode. Use "log" or "summary".');
      } catch (error) {
        console.error('[Finance Error]:', error.message);
        return `Finance tool error. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:FINANCE:${JSON.stringify({ mode, error: error.message })}||`;
      }
    },
    {
      name: 'log_finance',
      description: 'log: records expense/income. summary: shows spending report for week or month.',
      schema: z.object({
        mode: z.string().describe('"log" or "summary"'),
        transactionType: z.string().optional().describe('"expense" or "income"'),
        amount: z.number().optional(),
        category: z.string().optional(),
        description: z.string().optional(),
        period: z.string().optional().describe('"week" or "month"'),
      }),
    }
  );

// ============================================================================
// 🌤️ TOOL 19: 7-Day Weather Forecast & 🧮 TOOL 20: Advanced Calculator
// ============================================================================

const wmoCodeToCondition = (code) => {
  if (code === 0) return 'Clear Sky';
  if (code === 1) return 'Mainly Clear';
  if (code === 2) return 'Partly Cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Foggy';
  if (code >= 51 && code <= 55) return 'Drizzle';
  if (code >= 56 && code <= 57) return 'Freezing Drizzle';
  if (code >= 61 && code <= 65) return 'Rain';
  if (code >= 66 && code <= 67) return 'Freezing Rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Rain Showers';
  if (code >= 85 && code <= 86) return 'Snow Showers';
  if (code === 95) return 'Thunderstorm';
  if (code === 96 || code === 99) return 'Thunderstorm + Hail';
  return 'Unknown';
};

// Smart multi-tier geocoder: Open-Meteo (full -> comma parts) -> OpenStreetMap Nominatim
async function resolveLocationCoords(rawLocation) {
  const cleaned = String(rawLocation || '').trim();
  if (!cleaned) return null;

  const candidates = [cleaned];
  if (cleaned.includes(',')) {
    const parts = cleaned.split(',').map((p) => p.trim()).filter((p) => p.length >= 2);
    for (const part of parts) {
      if (!candidates.includes(part)) candidates.push(part);
    }
  }

  for (const cand of candidates) {
    try {
      const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cand)}&count=1&language=en&format=json`;
      const geoData = await fetchWithCacheAndRetry(geoUrl, {}, 86400000);
      if (geoData?.results?.length) {
        const r = geoData.results[0];
        return {
          latitude: r.latitude,
          longitude: r.longitude,
          timezone: r.timezone || 'auto',
          name: cleaned.includes(',') ? cleaned : (r.name || cleaned),
          country_code: r.country_code || '',
        };
      }
    } catch { /* try next candidate */ }
  }

  // Fallback: OpenStreetMap Nominatim (resolves neighborhoods/industrial zones like "Mussafah, Abu Dhabi")
  try {
    const nomUrl = `https://nominatim.openstreetmap.org/search?format=json&limit=1&addressdetails=1&q=${encodeURIComponent(cleaned)}`;
    const nomData = await fetchWithCacheAndRetry(nomUrl, { headers: { 'User-Agent': 'VoxaAI/1.0' } }, 86400000);
    if (Array.isArray(nomData) && nomData.length > 0) {
      const hit = nomData[0];
      const lat = parseFloat(hit.lat);
      const lon = parseFloat(hit.lon);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        return {
          latitude: lat,
          longitude: lon,
          timezone: 'auto',
          name: cleaned,
          country_code: (hit.address?.country_code || '').toUpperCase(),
        };
      }
    }
  } catch { /* ignore */ }

  return null;
}

export const getWeatherForecastTool = tool(
  async (args) => {
    const location = args?.location;
    try {
      if (!location || typeof location !== 'string' || location.trim() === '') {
        throw new Error("A valid city name is required to fetch the forecast.");
      }

      const resolved = await resolveLocationCoords(location);
      if (!resolved) {
        throw new Error(`City "${location}" not found.`);
      }

      const { latitude, longitude, timezone, name: cityName, country_code } = resolved;
      const resolvedTZ = timezone || 'auto';

      const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max,weathercode,windspeed_10m_max&current_weather=true&timezone=${encodeURIComponent(resolvedTZ)}&forecast_days=7`;
      const forecastData = await fetchWithCacheAndRetry(forecastUrl, {}, 3600000);

      if (!forecastData?.daily?.time?.length) {
        throw new Error('Open-Meteo returned no forecast data.');
      }

      const daily = forecastData.daily;
      const days = daily.time.map((dateStr, idx) => {
        const dayDate = new Date(dateStr + 'T12:00:00');
        return {
          day: dayDate.toLocaleDateString('en-US', { weekday: 'short' }),
          date: dayDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
          high: Math.round(daily.temperature_2m_max[idx] ?? 0),
          low: Math.round(daily.temperature_2m_min[idx] ?? 0),
          condition: wmoCodeToCondition(daily.weathercode[idx] ?? 0),
          rain: daily.precipitation_probability_max[idx] ?? 0,
          uv: daily.uv_index_max[idx] != null ? parseFloat(daily.uv_index_max[idx].toFixed(1)) : null,
          windMax: daily.windspeed_10m_max[idx] != null ? `${Math.round(daily.windspeed_10m_max[idx])} km/h` : '--',
        };
      });

      const cw = forecastData.current_weather;
      const currentCondition = cw ? wmoCodeToCondition(cw.weathercode) : days[0]?.condition || 'Unknown';
      const currentTemp = cw ? Math.round(cw.temperature) : days[0]?.high || '--';

      const cardPayload = JSON.stringify({ location: cityName || location, countryCode: country_code || '', timezone: resolvedTZ, currentTemp, currentCondition, days });
      return `7-day forecast fetched. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:FORECAST:${cardPayload}||`;
    } catch (error) {
      console.error('[Forecast Error]:', error.message);
      return `Forecast fetch failed. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:FORECAST:${JSON.stringify({ location, error: error.message })}||`;
    }
  },
  {
    name: 'get_weather_forecast',
    description: 'Fetches a 7-day weather forecast for any city.',
    // 🚀 QA FIX: .passthrough() ensures Groq doesn't crash if it hallucinates extra JSON keys
    schema: z.object({ location: z.string().describe('City name.') }).passthrough(),
  }
);

const fmtNum = (n) => {
  if (!isFinite(n) || isNaN(n)) return 'Error';
  if (Number.isInteger(n)) return n.toLocaleString('en-IN');
  const abs = Math.abs(n);
  if (abs >= 1e9) return (n / 1e9).toFixed(3).replace(/\.?0+$/, '') + ' Billion';
  if (abs >= 1e6) return (n / 1e6).toFixed(3).replace(/\.?0+$/, '') + ' Million';
  return parseFloat(n.toPrecision(8)).toLocaleString('en-IN', { maximumFractionDigits: 8 });
};

const UNITS = {
  weight: { kg: 1, kilogram: 1, g: 0.001, gram: 0.001, mg: 0.000001, lb: 0.453592, lbs: 0.453592, pound: 0.453592, oz: 0.0283495, ounce: 0.0283495, stone: 6.35029, tonne: 1000, ton: 907.185 },
  length: { m: 1, meter: 1, cm: 0.01, centimeter: 0.01, mm: 0.001, millimeter: 0.001, km: 1000, kilometer: 1000, mile: 1609.34, miles: 1609.34, ft: 0.3048, foot: 0.3048, feet: 0.3048, inch: 0.0254, inches: 0.0254, '"': 0.0254, "'": 0.3048, yard: 0.9144, yd: 0.9144, nautical_mile: 1852 },
  volume: { l: 1, liter: 1, ml: 0.001, milliliter: 0.001, cup: 0.236588, cups: 0.236588, gallon: 3.78541, gallons: 3.78541, 'fl oz': 0.0295735, tbsp: 0.0147868, tsp: 0.00492892, pint: 0.473176, quart: 0.946353 },
  speed: { 'km/h': 1, kph: 1, mph: 1.60934, 'm/s': 3.6, knot: 1.852, 'ft/s': 1.09728 },
  area: { m2: 1, 'sq m': 1, sqm: 1, km2: 1e6, ft2: 0.092903, 'sq ft': 0.092903, acre: 4046.86, hectare: 10000 },
  data: { byte: 1, b: 1, kb: 1024, mb: 1048576, gb: 1073741824, tb: 1099511627776 },
  energy: { j: 1, joule: 1, kj: 1000, cal: 4.184, kcal: 4184, wh: 3600, kwh: 3600000 },
};

const resolveUnit = (unitStr) => {
  const key = unitStr.toLowerCase().trim();
  for (const [category, table] of Object.entries(UNITS)) { if (table[key] !== undefined) return { category, factor: table[key] }; }
  return null;
};

const convertTemperature = (value, from, to) => {
  const f = from.toLowerCase().replace('°', '').trim();
  const t = to.toLowerCase().replace('°', '').trim();
  let celsius;
  if (f === 'c' || f === 'celsius') celsius = value;
  else if (f === 'f' || f === 'fahrenheit') celsius = ((value - 32) * 5) / 9;
  else if (f === 'k' || f === 'kelvin') celsius = value - 273.15;
  else throw new Error(`Unknown temperature unit: ${from}`);
  if (t === 'c' || t === 'celsius') return celsius;
  if (t === 'f' || t === 'fahrenheit') return (celsius * 9) / 5 + 32;
  if (t === 'k' || t === 'kelvin') return celsius + 273.15;
  throw new Error(`Unknown target temperature unit: ${to}`);
};

export const calculateTool = tool(
  async (args) => {
    try {
      const { calculationType, expression, operator, unitFrom, unitTo } = args;
      let activeOperator = "+";
      if (operator && ['+', '-', '*', '/', '^', 'sqrt'].includes(operator)) activeOperator = operator;

      // 🚀 QA FIX: Safely parse strings into floats, and aggressively catch LLM hallucinated keys
      const raw1 = args.num1 ?? args.principal ?? args.weight ?? args.amount;
      const raw2 = args.num2 ?? args.rate ?? args.height ?? args.discount ?? args.tip ?? args.base;
      const raw3 = args.num3 ?? args.time ?? args.years ?? args.duration;

      const p1 = raw1 !== undefined && raw1 !== null ? parseFloat(raw1) : undefined;
      const p2 = raw2 !== undefined && raw2 !== null ? parseFloat(raw2) : undefined;
      const p3 = raw3 !== undefined && raw3 !== null ? parseFloat(raw3) : undefined;
      const val1 = Number.isFinite(p1) ? p1 : undefined;
      const val2 = Number.isFinite(p2) ? p2 : undefined;
      const val3 = Number.isFinite(p3) ? p3 : undefined;

      let result = null, formula = '', steps = [], extras = {}, displayType = calculationType;

      switch (calculationType) {
        case 'arithmetic':
          if (val1 === undefined) throw new Error('First number is required.');
          const opSymbols = { '+': '+', '-': '−', '*': '×', '/': '÷', '^': '^', sqrt: '√' };
          if (activeOperator === 'sqrt') {
            if (val1 < 0) throw new Error('Cannot take square root of a negative number.');
            result = Math.sqrt(val1); formula = `√${val1} = ${fmtNum(result)}`; steps = [`Square root of ${val1}`, `= ${fmtNum(result)}`];
          } else {
            if (val2 === undefined) throw new Error('Second number is required.');
            if (activeOperator === '/' && val2 === 0) throw new Error('Division by zero.');
            if (activeOperator === '+') result = val1 + val2; else if (activeOperator === '-') result = val1 - val2; else if (activeOperator === '*') result = val1 * val2; else if (activeOperator === '/') result = val1 / val2; else if (activeOperator === '^') result = Math.pow(val1, val2);
            formula = `${val1} ${opSymbols[activeOperator]} ${val2} = ${fmtNum(result)}`; steps = [`${fmtNum(val1)} ${opSymbols[activeOperator]} ${fmtNum(val2)}`, `= ${fmtNum(result)}`];
          }
          break;
        case 'percentage_value':
          if (val1 === undefined || val2 === undefined) throw new Error('Percentage and base amount required.');
          result = (val1 / 100) * val2; formula = `${val1}% of ${fmtNum(val2)} = ${fmtNum(result)}`; steps = [`Convert ${val1}% → decimal: ${val1 / 100}`, `Multiply: ${val1 / 100} × ${fmtNum(val2)}`, `Result: ${fmtNum(result)}`]; displayType = 'percentage';
          break;
        case 'percentage_what':
          if (val1 === undefined || val2 === undefined || val2 === 0) throw new Error('Valid numbers required.');
          result = (val1 / val2) * 100; formula = `(${fmtNum(val1)} ÷ ${fmtNum(val2)}) × 100 = ${fmtNum(result)}%`; steps = [`Divide: ${fmtNum(val1)} ÷ ${fmtNum(val2)} = ${fmtNum(val1 / val2)}`, `Multiply by 100: ${fmtNum(result)}%`]; displayType = 'percentage';
          break;
        case 'tip':
          if (val1 === undefined || val2 === undefined) throw new Error('Tip% and bill amount required.');
          const tipAmt = (val1 / 100) * val2; const totalAmt = val2 + tipAmt; result = tipAmt; formula = `${val1}% tip on ${fmtNum(val2)}`; steps = [`Tip: ${fmtNum(val2)} × ${val1 / 100} = ${fmtNum(tipAmt)}`, `Total: ${fmtNum(val2)} + ${fmtNum(tipAmt)} = ${fmtNum(totalAmt)}`]; extras = { tipAmount: fmtNum(tipAmt), totalWithTip: fmtNum(totalAmt) };
          break;
        case 'discount':
          if (val1 === undefined || val2 === undefined) throw new Error('Discount% and original price required.');
          const discAmt = (val1 / 100) * val2; const finalPrice = val2 - discAmt; result = finalPrice; formula = `${val2} − ${val1}% = ${fmtNum(finalPrice)}`; steps = [`Discount: ${fmtNum(val2)} × ${val1 / 100} = ${fmtNum(discAmt)}`, `Final price: ${fmtNum(val2)} − ${fmtNum(discAmt)} = ${fmtNum(finalPrice)}`]; extras = { discount: fmtNum(discAmt), finalPrice: fmtNum(finalPrice), savings: fmtNum(discAmt) };
          break;
        case 'unit_conversion':
          if (!unitFrom || !unitTo || val1 === undefined) throw new Error('Units and value required.');
          const tempKeys = ['c', 'f', 'k', 'celsius', 'fahrenheit', 'kelvin', '°c', '°f', '°k'];
          const fromKey = unitFrom.toLowerCase().replace('°', '').trim(), toKey = unitTo.toLowerCase().replace('°', '').trim();
          if (tempKeys.includes(fromKey) && tempKeys.includes(toKey)) {
            const converted = convertTemperature(val1, fromKey, toKey); result = converted;
            const toLabel = toKey === 'f' || toKey === 'fahrenheit' ? '°F' : toKey === 'k' || toKey === 'kelvin' ? 'K' : '°C';
            const fromLabel = fromKey === 'f' || fromKey === 'fahrenheit' ? '°F' : fromKey === 'k' || fromKey === 'kelvin' ? 'K' : '°C';
            formula = `${val1}${fromLabel} = ${fmtNum(converted)}${toLabel}`; steps = [`Convert ${val1}${fromLabel} to ${toLabel}`, `Result: ${fmtNum(converted)}${toLabel}`];
            break;
          }
          const fromUnit = resolveUnit(unitFrom), toUnit = resolveUnit(unitTo);
          if (!fromUnit || !toUnit || fromUnit.category !== toUnit.category) throw new Error(`Invalid or mismatched units: ${unitFrom} to ${unitTo}.`);
          const inSI = val1 * fromUnit.factor, converted = inSI / toUnit.factor; result = converted;
          formula = `${val1} ${unitFrom} = ${fmtNum(converted)} ${unitTo}`; steps = [`${val1} ${unitFrom} → SI base: ${fmtNum(inSI)}`, `÷ ${toUnit.factor} → ${fmtNum(converted)} ${unitTo}`];
          break;
        case 'bmi':
          if (val1 === undefined || val2 === undefined || val1 <= 0 || val2 <= 0) throw new Error('Valid positive weight (kg) and height (cm) required.');
          const heightM = val2 > 3 ? val2 / 100 : val2;
          if (heightM <= 0) throw new Error('Height must be greater than zero.');
          const bmi = val1 / (heightM * heightM);
          let category, advice;
          if (bmi < 18.5) { category = 'Underweight'; advice = 'Consider consulting a nutritionist.'; } else if (bmi < 25) { category = 'Normal Weight'; advice = 'Great — maintain your healthy lifestyle!'; } else if (bmi < 30) { category = 'Overweight'; advice = 'Light exercise and diet adjustments can help.'; } else { category = 'Obese'; advice = 'Consult a healthcare provider for guidance.'; }
          result = parseFloat(bmi.toFixed(1)); formula = `BMI = ${val1} kg ÷ (${heightM.toFixed(2)} m)² = ${result}`; steps = [`Weight: ${val1} kg`, `Height: ${heightM.toFixed(2)} m`, `BMI = ${val1} ÷ ${(heightM * heightM).toFixed(4)} = ${result}`, `Classification: ${category}`]; extras = { category, advice, weightKg: val1, heightCm: Math.round(heightM * 100), normalRange: '18.5 – 24.9' }; displayType = 'bmi';
          break;
        case 'compound_interest':
          if (val1 === undefined || val2 === undefined || val3 === undefined) throw new Error('Principal, rate%, years required.');
          const compRate = (val2 <= 1 && val2 > 0) ? val2 * 100 : val2; // 🚀 QA FIX: auto-correct decimal rates
          const amount = val1 * Math.pow(1 + compRate / 100, val3); const interest = amount - val1;
          result = parseFloat(amount.toFixed(2)); formula = `A = ${fmtNum(val1)} × (1 + ${compRate}%)^${val3}`; steps = [`Principal: ${fmtNum(val1)}`, `Rate: ${compRate}%`, `Time: ${val3} years`, `Interest earned: ${fmtNum(interest)}`, `Total amount: ${fmtNum(amount)}`]; extras = { principal: fmtNum(val1), interestEarned: fmtNum(interest), totalAmount: fmtNum(amount), years: val3, rate: `${compRate}%` }; displayType = 'compound_interest';
          break;
        case 'simple_interest':
          if (val1 === undefined || val2 === undefined || val3 === undefined) throw new Error('Principal, rate%, years required.');
          const simpRate = (val2 <= 1 && val2 > 0) ? val2 * 100 : val2; // 🚀 QA FIX: auto-correct decimal rates
          const si = (val1 * simpRate * val3) / 100; const total = val1 + si;
          result = parseFloat(si.toFixed(2)); formula = `SI = (${fmtNum(val1)} × ${simpRate} × ${val3}) ÷ 100`; steps = [`SI = (P × R × T) / 100`, `SI = ${fmtNum(si)}`, `Total = ${fmtNum(total)}`]; extras = { simpleInterest: fmtNum(si), totalAmount: fmtNum(total), principal: fmtNum(val1) }; displayType = 'simple_interest';
          break;
        case 'age':
          if (val1 === undefined) throw new Error('Birth year required.');
          const currentYear = new Date().getFullYear(); const age = currentYear - Math.round(val1);
          result = age; formula = `${currentYear} − ${Math.round(val1)} = ${age} years`; steps = [`Current year: ${currentYear}`, `Birth year: ${Math.round(val1)}`, `Age: ${age} years`]; displayType = 'age';
          break;
        default: throw new Error(`Unknown calculationType: "${calculationType}".`);
      }

      const cardPayload = JSON.stringify({ expression: expression || `${calculationType} calculation`, result: fmtNum(result), rawResult: result, formula, steps, type: displayType, extras });
      return `Calculation complete. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:CALCULATOR:${cardPayload}||`;
    } catch (error) {
      console.error('[Calculator Error]:', error.message);
      return `Calculation failed: ${error.message}. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:CALCULATOR:${JSON.stringify({ expression: args.expression || '', error: error.message, type: args.calculationType })}||`;
    }
  },
  {
    name: 'calculate',
    description: 'Performs calculations and unit conversions.',
    // 🚀 QA FIX: .passthrough() completely solves Zod validation crashing on hallucinated LLM variables
    schema: z.object({
      calculationType: z.string(),
      expression: z.string().optional(),
      num1: z.union([z.number(), z.string()]).optional().describe('First number. Pass as number or string.'),
      num2: z.union([z.number(), z.string()]).optional().describe('Second number. Pass as number or string.'),
      num3: z.union([z.number(), z.string()]).optional().describe('Third number. Pass as number or string.'),
      operator: z.string().optional(),
      unitFrom: z.string().optional(),
      unitTo: z.string().optional(),
    }).passthrough(),
  }
);

// ============================================================================
// 🌅 TOOL 21: The Morning Orchestrator (Daily Briefing)
// ============================================================================

export const getDailyBriefingTool = tool(
  async ({ location, cryptoCoin }) => {
    try {
      const [weatherSettled, newsSettled, cryptoSettled, quoteSettled] = await Promise.allSettled([
        getWeatherForecastTool.invoke({ location }),
        getNewsTool.invoke({ query: 'world', category: 'world' }),
        cryptoCoin ? getCryptoPriceTool.invoke({ coinId: cryptoCoin }) : Promise.resolve(null),
        fetchWithCacheAndRetry('https://dummyjson.com/quotes/random', {}, 86400000, 0, 2500),
      ]);

      let weatherData = null;
      if (weatherSettled.status === 'fulfilled' && weatherSettled.value) {
        const wMatch = weatherSettled.value.match(/\|\|\s*CARD\s*:\s*FORECAST\s*:\s*([\s\S]*?)\|\|/i);
        if (wMatch) { try { weatherData = JSON.parse(wMatch[1]); } catch { } }
      }

      let newsData = [];
      if (newsSettled.status === 'fulfilled' && newsSettled.value) {
        const nMatch = newsSettled.value.match(/\|\|\s*CARD\s*:\s*NEWS\s*:\s*([\s\S]*?)\|\|/i);
        if (nMatch) { try { const parsed = JSON.parse(nMatch[1]); newsData = Array.isArray(parsed?.articles) ? parsed.articles : []; } catch { } }
      }

      let cryptoData = null;
      if (cryptoSettled.status === 'fulfilled' && cryptoSettled.value) {
        const cMatch = cryptoSettled.value.match(/\|\|\s*CARD\s*:\s*CRYPTO\s*:\s*([\s\S]*?)\|\|/i);
        if (cMatch) {
          const parts = cMatch[1].split(':').map(p => p.trim());
          if (parts.length >= 4) {
            cryptoData = { coin: parts.slice(0, parts.length - 3).join(':'), symbol: parts[parts.length - 3], price: parts[parts.length - 2], change: parts[parts.length - 1] };
          } else if (parts.length >= 3) {
            cryptoData = { coin: parts.slice(0, parts.length - 2).join(':'), price: parts[parts.length - 2], change: parts[parts.length - 1] };
          }
        }
      }

      let quoteData = { content: "The secret of getting ahead is getting started.", author: "Mark Twain" };
      if (quoteSettled.status === 'fulfilled' && quoteSettled.value?.quote) {
        quoteData = { content: quoteSettled.value.quote, author: quoteSettled.value.author || 'Unknown' };
      }

      const now = new Date();
      const dateStr = now.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', month: 'long', day: 'numeric' });

      const hour = parseInt(now.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', hourCycle: 'h23' }), 10) % 24;
      const greeting = hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';

      const cardPayload = JSON.stringify({
        greeting, date: dateStr,
        weather: weatherData && !weatherData.error ? { location: weatherData.location || location, currentTemp: weatherData.currentTemp, condition: weatherData.currentCondition, high: weatherData.days?.[0]?.high, low: weatherData.days?.[0]?.low } : null,
        headlines: newsData.slice(0, 3),
        crypto: cryptoData,
        quote: quoteData,
        sections: ['Weather', 'Top News', 'Market', 'Quote of the Day'],
        generatedAt: now.toISOString()
      });

      return `Daily briefing generated. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:BRIEFING:${cardPayload}||`;
    } catch (error) {
      console.error('[Briefing Error]:', error.message);
      return `Failed to generate daily briefing. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:BRIEFING:${JSON.stringify({ error: error.message })}||`;
    }
  },
  {
    name: 'get_daily_briefing',
    description: 'Generates a multi-domain morning briefing including weather, news, and crypto.',
    schema: z.object({
      location: z.string().describe('User city for weather.'),
      cryptoCoin: z.string().optional().describe('Favorite coin e.g. "bitcoin".')
    }),
  }
);

// ============================================================================
// 📅 TOOL 22: Google Calendar Integration
// ============================================================================

export const createCalendarTool = (userId) =>
  tool(
    async ({ mode, dateRange, startTime, endTime, summary, description, query }) => {
      try {
        if (!userId) return 'SYSTEM_ERROR: User ID missing.';
        const user = await User.findById(userId).select('gmailAccessToken gmailRefreshToken').lean();
        if (!user || !user.gmailAccessToken || !user.gmailRefreshToken) {
          return `Action failed. YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:RECEIPT:Calendar Error:Please link your Google Account to enable Calendar access.||`;
        }

        const oAuth2Client = new google.auth.OAuth2(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET, process.env.GOOGLE_REDIRECT_URI);
        oAuth2Client.setCredentials({ access_token: user.gmailAccessToken, refresh_token: user.gmailRefreshToken });
        const calendar = google.calendar({ version: 'v3', auth: oAuth2Client });

        const now = new Date();
        const activeMode = mode || 'get_schedule';

        if (activeMode === 'create_event') {
          if (!startTime || !endTime || !summary) throw new Error('Start time, end time, and summary are required.');

          const st = new Date(startTime);
          const et = new Date(endTime);
          if (isNaN(st.getTime()) || isNaN(et.getTime())) {
            throw new Error(`Invalid time format. Model hallucinated: start=${startTime}, end=${endTime}. Must be strictly ISO 8601.`);
          }

          const event = { summary, description, start: { dateTime: st.toISOString(), timeZone: 'Asia/Kolkata' }, end: { dateTime: et.toISOString(), timeZone: 'Asia/Kolkata' } };
          const response = await calendar.events.insert({ calendarId: 'primary', resource: event });

          const cardPayload = JSON.stringify({ mode: 'create', event: { summary: response.data.summary, start: response.data.start?.dateTime || response.data.start?.date, link: response.data.htmlLink } });
          return `Event created. YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:CALENDAR:${cardPayload}||`;
        }

        else if (activeMode === 'get_schedule' || activeMode === 'find_free_slots') {
          const tMin = new Date(); tMin.setHours(0, 0, 0, 0);
          const tMax = new Date(); tMax.setHours(23, 59, 59, 999);
          if (dateRange === 'tomorrow') {
            tMin.setDate(tMin.getDate() + 1); tMax.setDate(tMax.getDate() + 1);
          } else if (dateRange === 'week') {
            tMax.setDate(tMax.getDate() + 7);
          }

          const response = await calendar.events.list({ calendarId: 'primary', timeMin: tMin.toISOString(), timeMax: tMax.toISOString(), maxResults: 20, singleEvents: true, orderBy: 'startTime' });
          const events = (response.data.items || []).map(e => ({ id: e.id, summary: e.summary, start: e.start?.dateTime || e.start?.date, end: e.end?.dateTime || e.end?.date, link: e.htmlLink }));

          if (activeMode === 'find_free_slots') {
            const targetDateStr = tMin.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
            const workStart = new Date(`${targetDateStr}T09:00:00+05:30`).getTime();
            const workEnd = new Date(`${targetDateStr}T18:00:00+05:30`).getTime();
            const busy = events
              .map(e => ({ s: new Date(e.start).getTime(), e: new Date(e.end).getTime() }))
              .filter(b => !isNaN(b.s) && !isNaN(b.e) && b.e > workStart && b.s < workEnd)
              .sort((a, b) => a.s - b.s);
            const fmtSlot = (ms) => new Date(ms).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: true });
            const freeSlots = [];
            let cursor = workStart;
            for (const b of busy) {
              if (b.s > cursor + 15 * 60000) {
                freeSlots.push({ start: fmtSlot(cursor), end: fmtSlot(Math.min(b.s, workEnd)) });
              }
              cursor = Math.max(cursor, b.e);
            }
            if (cursor + 15 * 60000 <= workEnd) {
              freeSlots.push({ start: fmtSlot(cursor), end: fmtSlot(workEnd) });
            }
            const cardPayload = JSON.stringify({ mode: 'schedule', dateRange: dateRange || 'today', totalEvents: events.length, events, freeSlots });
            return `Free slots calculated. YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:CALENDAR:${cardPayload}||`;
          }

          const cardPayload = JSON.stringify({ mode: 'schedule', dateRange: dateRange || 'today', totalEvents: events.length, events });
          return `Schedule fetched. YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:CALENDAR:${cardPayload}||`;
        }

        throw new Error('Invalid calendar mode.');
      } catch (error) {
        console.error('[Calendar Error]:', error.message);
        return `Calendar operation failed. YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:RECEIPT:Calendar Error:${error.message}||`;
      }
    },
    {
      name: 'manage_calendar',
      description: 'Reads schedule or creates events on Google Calendar.',
      schema: z.object({
        mode: z.enum(['get_schedule', 'create_event', 'find_free_slots']).describe('Action to perform.'),
        dateRange: z.enum(['today', 'tomorrow', 'week']).optional(),
        startTime: z.string().optional().describe('ISO 8601 string for event start.'),
        endTime: z.string().optional().describe('ISO 8601 string for event end.'),
        summary: z.string().optional().describe('Event title.'),
        description: z.string().optional()
      }),
    }
  );

// ============================================================================
// 📍 TOOL 23: Google Places & Discovery
// ============================================================================

export const getNearbyPlacesTool = tool(
  async ({ query, location, radius }) => {
    try {
      const apiKey = process.env.GOOGLE_PLACES_API_KEY;
      if (!apiKey) throw new Error('GOOGLE_PLACES_API_KEY missing from .env');

      let latLng = location;
      let resolvedCity = "your location";

      if (!latLng || !latLng.includes(',')) {
        const searchLoc = location || 'Delhi';
        resolvedCity = searchLoc;
        const geoUrl = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(searchLoc)}&key=${apiKey}`;
        const geoData = await fetchWithCacheAndRetry(geoUrl, {}, 86400000);
        if (!geoData.results || !geoData.results.length) throw new Error(`Could not geocode location: ${searchLoc}`);
        const { lat, lng } = geoData.results[0].geometry.location;
        latLng = `${lat},${lng}`;
      }

      const radMeters = radius ? radius * 1000 : 5000;
      const url = `https://maps.googleapis.com/maps/api/place/textsearch/json?query=${encodeURIComponent(query)}&location=${latLng}&radius=${radMeters}&key=${apiKey}`;
      const data = await fetchWithCacheAndRetry(url, {}, 86400000);

      if (!data.results || !data.results.length) {
        throw new Error(`No places found for "${query}" near ${resolvedCity}`);
      }

      const places = data.results.slice(0, 5).map(p => ({
        name: p.name,
        address: p.formatted_address,
        rating: p.rating || null,
        userRatingsTotal: p.user_ratings_total || 0,
        isOpen: p.opening_hours ? p.opening_hours.open_now : null,
        types: p.types ? p.types.slice(0, 3) : [],
        priceLevel: p.price_level || null
      }));

      const cardPayload = JSON.stringify({ query, location: resolvedCity, fullQuery: `${query} near ${resolvedCity}`, totalFound: data.results.length, showing: places.length, places, searchedAt: new Date().toISOString() });
      return `Places found. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:PLACES:${cardPayload}||`;
    } catch (error) {
      console.error('[Places Error]:', error.message);
      return `Places search failed. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:PLACES:${JSON.stringify({ query, error: error.message })}||`;
    }
  },
  {
    name: 'find_nearby_places',
    description: 'Finds restaurants, hospitals, shops, or places of interest using Google Places API.',
    schema: z.object({
      query: z.string().describe('e.g. "coffee shops", "hospitals", "parks"'),
      location: z.string().optional().describe('City name or "lat,lng" string. Check user memory first!'),
      radius: z.number().optional().describe('Search radius in kilometers. Default 5.')
    }),
  }
);

// ============================================================================
// 🎵 TOOL 24: Global Music & Lyrics Intelligence (MusicBrainz/Lyrics.ovh)
// ============================================================================

export const getMusicTool = tool(
  async ({ queryType, artist, song, album }) => {
    try {
      const type = queryType || 'song_info';
      let cardPayload;

      const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

      if (type === 'artist_info') {
        if (!artist) throw new Error('Artist name is required.');
        const mbUrl = `https://musicbrainz.org/ws/2/artist?query=artist:${encodeURIComponent(artist)}&fmt=json`;
        const mbData = await fetchWithCacheAndRetry(mbUrl, { headers: { 'User-Agent': 'VoxaAI/1.0.0 ( voxa@example.com )' } }, 86400000);

        if (!mbData?.artists?.length) throw new Error(`Artist "${artist}" not found.`);
        const bestMatch = mbData.artists[0];

        await sleep(1050);

        const relUrl = `https://musicbrainz.org/ws/2/release-group?artist=${bestMatch.id}&type=album&fmt=json`;
        const relData = await fetchWithCacheAndRetry(relUrl, { headers: { 'User-Agent': 'VoxaAI/1.0.0' } }, 86400000);
        const albums = (relData?.['release-groups'] || []).map(r => r.title).filter((v, i, a) => a.indexOf(v) === i).slice(0, 5);

        cardPayload = JSON.stringify({ queryType: 'artist_info', type: bestMatch.type || 'Unknown', name: bestMatch.name, sortName: bestMatch['sort-name'] || bestMatch.name, country: bestMatch.country || 'Unknown', origin: bestMatch['begin-area']?.name || 'Unknown', genres: (bestMatch.tags || []).slice(0, 3).map(t => t.name), activeYears: `${bestMatch['life-span']?.begin || '?'} - ${bestMatch['life-span']?.ended ? bestMatch['life-span']?.end : 'Present'}`, disambiguation: bestMatch.disambiguation || null, topAlbums: albums, spotifySearchUrl: `https://open.spotify.com/search/${encodeURIComponent(bestMatch.name)}` });
      }

      else if (type === 'lyrics') {
        if (!artist || !song) throw new Error('Artist and song title are required for lyrics.');
        const url = `https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(song)}`;
        const data = await fetchWithCacheAndRetry(url, {}, 86400000);
        if (!data?.lyrics) throw new Error(`Lyrics not found for "${song}" by ${artist}.`);

        const cleanLyrics = data.lyrics.replace(/Paroles de la chanson.*\n/gi, '').trim();
        cardPayload = JSON.stringify({ queryType: 'lyrics', title: song, artist: artist, lyricsPreview: cleanLyrics.substring(0, 500) + '...', lyricsAvailable: true, youtubeSearchUrl: `https://www.youtube.com/results?search_query=${encodeURIComponent(artist + ' ' + song + ' lyrics')}` });
      }

      else {
        if (!song) throw new Error('Song title is required.');
        const q = `${song} ${artist || ''}`.trim();
        const mbUrl = `https://musicbrainz.org/ws/2/recording?query=recording:${encodeURIComponent(song)}${artist ? ` AND artist:${encodeURIComponent(artist)}` : ''}&fmt=json`;

        const mbData = await fetchWithCacheAndRetry(mbUrl, { headers: { 'User-Agent': 'VoxaAI/1.0.0' } }, 86400000);
        if (!mbData?.recordings?.length) throw new Error(`Song "${song}" not found.`);
        const track = mbData.recordings[0];
        const trackArtist = track['artist-credit']?.[0]?.name || artist || 'Unknown';
        const trackAlbum = track.releases?.[0]?.title || 'Single/Unknown Album';
        const releaseDate = track.releases?.[0]?.date || 'Unknown Year';
        const lengthMs = track.length || 0;
        const totalSecs = Math.round(lengthMs / 1000);
        const mins = Math.floor(totalSecs / 60);
        const secs = String(totalSecs % 60).padStart(2, '0');
        const duration = lengthMs > 0 ? `${mins}:${secs}` : 'Unknown';

        cardPayload = JSON.stringify({ queryType: 'song_info', title: track.title, artist: trackArtist, album: trackAlbum, releaseYear: releaseDate.substring(0, 4), duration: duration, spotifySearchUrl: `https://open.spotify.com/search/${encodeURIComponent(trackArtist + ' ' + track.title)}` });
      }

      return `Music data fetched. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:MUSIC:${cardPayload}||`;
    } catch (error) {
      console.error('[Music Error]:', error.message);
      return `Music lookup failed. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:MUSIC:${JSON.stringify({ queryType, artist, song, error: error.message })}||`;
    }
  },
  {
    name: 'get_music_info',
    description: 'Fetches artist biographies, top albums, song details, and lyrics.',
    schema: z.object({
      queryType: z.enum(['artist_info', 'song_info', 'lyrics']).describe('Type of music query.'),
      artist: z.string().optional().describe('Name of the artist/band.'),
      song: z.string().optional().describe('Name of the song.'),
      album: z.string().optional()
    }),
  }
);

// ============================================================================
// 🎨 TOOL 25: AI Image Generator (Pollinations.ai)
// ============================================================================

export const getImageTool = tool(
  async ({ prompt, style, width = 1024, height = 1024, model = 'flux' }) => {
    try {
      const seed = Math.floor(Math.random() * 1000000);
      let enhancedPrompt = prompt;
      if (style && style !== 'none') {
        enhancedPrompt = `${prompt}, in the style of ${style}, highly detailed, 4k resolution`;
      }

      const encodedPrompt = encodeURIComponent(enhancedPrompt);
      const imageUrl = `https://image.pollinations.ai/prompt/${encodedPrompt}?width=${width}&height=${height}&model=${model}&seed=${seed}&nologo=true`;

      const cardPayload = JSON.stringify({
        prompt,
        enhancedPrompt,
        imageUrl,
        width,
        height,
        model,
        seed,
        style: style || 'default',
        poweredBy: 'Pollinations.ai',
        regenerateUrl: imageUrl.replace(`&seed=${seed}`, `&seed=${(seed + 1) % 1000000}`),
      });

      return `Image generated. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:IMAGE:${cardPayload}||`;
    } catch (error) {
      console.error('[Image Error]:', error.message);
      return `Image generation failed. CRITICAL DIRECTIVE: YOU MUST APPEND THIS EXACT STRING TO YOUR RESPONSE: ||CARD:IMAGE:${JSON.stringify({
        prompt,
        error: error.message,
      })}||`;
    }
  },
  {
    name: 'generate_image',
    description: `Generates an AI image from a text description using Pollinations.ai (free, no key).`,
    schema: z.object({
      prompt: z.string().describe('Detailed description of the image to generate. Be specific and visual.'),
      style: z.enum([
        'photorealistic', 'anime', 'oil painting', 'watercolor',
        'sketch', 'digital art', 'cinematic', 'pixel art',
        'minimalist', 'fantasy', 'portrait',
      ]).optional().describe('Visual style for the generated image.'),
      width: z.number().optional().describe('Image width in pixels (256-1440). Default: 1024.'),
      height: z.number().optional().describe('Image height in pixels (256-1440). Default: 1024.'),
      model: z.enum(['flux', 'turbo', 'flux-realism']).optional().describe('Image generation model to use. Default: flux.')
    }),
  }
);