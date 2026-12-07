import textToSpeech from '@google-cloud/text-to-speech';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import dotenv from 'dotenv';
import { LRUCache } from 'lru-cache';
import { loadGroqKeys, classifyKeyError } from './groqPool.js';

dotenv.config();

const HAS_GOOGLE_CREDENTIALS = Boolean(
    process.env.GOOGLE_CREDENTIALS || process.env.GOOGLE_APPLICATION_CREDENTIALS
);

let googleClient = null;
const getGoogleClient = () => {
    if (!HAS_GOOGLE_CREDENTIALS) return null;
    if (googleClient) return googleClient;

    const clientOptions = {};
    try {
        if (process.env.GOOGLE_CREDENTIALS) {
            clientOptions.credentials = JSON.parse(process.env.GOOGLE_CREDENTIALS);
            console.log('🔐 Google TTS Authenticated securely from memory.');
        }
        googleClient = new textToSpeech.TextToSpeechClient(clientOptions);
    } catch (e) {
        console.error('❌ Failed to initialize Google TTS:', e.message);
        return null;
    }
    return googleClient;
};

const MAX_TTS_BYTES = 4800;
const MAX_CACHEABLE_TTS_CHARS = 360;
const TTS_TIMEOUT_MS = 10000;
const TTS_COOLDOWN_MS = 10 * 60 * 1000;
let ttsDisabledUntil = 0;
let groqTtsDisabledUntil = 0;

const ttsCache = new LRUCache({
    max: 160,
    maxSize: 20 * 1024 * 1024,
    sizeCalculation: (val) => val.length,
    ttl: 30 * 60 * 1000,
});
const inFlightTts = new Map();

const EDGE_VOICES = {
    female: 'en-US-AvaMultilingualNeural',
    male: 'en-US-AndrewMultilingualNeural',
    british: 'en-GB-RyanNeural',
    indian: 'en-IN-NeerjaNeural',
};

const GROQ_ORPHEUS_VOICES = {
    female: 'autumn',
    indian: 'diana',
    male: 'troy',
    british: 'daniel',
};

const isMaleVoicePref = (voicePref) => voicePref === 'male' || voicePref === 'british';

export const resolveEdgeVoice = (text = '', voicePref = 'female') => {
    const male = isMaleVoicePref(voicePref);
    if (/[\u0D00-\u0D7F]/.test(text)) {
        return male ? 'ml-IN-MidhunNeural' : 'ml-IN-SobhanaNeural';
    }
    if (/[\u0900-\u097F]/.test(text)) {
        return male ? 'hi-IN-MadhurNeural' : 'hi-IN-SwaraNeural';
    }
    if (/[\u0B80-\u0BFF]/.test(text)) {
        return male ? 'ta-IN-ValluvarNeural' : 'ta-IN-PallaviNeural';
    }
    if (/[\u0600-\u06FF]/.test(text)) {
        return male ? 'ar-SA-HamedNeural' : 'ar-SA-ZariyahNeural';
    }
    return EDGE_VOICES[voicePref] || EDGE_VOICES.female;
};

export const sanitizeForSpeech = (text = '') => {
    return String(text || '')
        .replace(/\|\|\s*CARD[\s\S]*?(?:\|\||$)/gi, ' ')
        .replace(/```[\s\S]*?```/g, ' code snippet ')
        .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1')
        .replace(/https?:\/\/\S+/g, '')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/[\u2010-\u2015]/g, '-')
        .replace(/[\u00A0\u202F\u2009]/g, ' ')
        .replace(/&/g, ' and ')
        .replace(/[<>]/g, ' ')
        .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, ' ')
        .replace(/[*_~>#|]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
};

const truncateToByteLimit = (text, maxBytes = MAX_TTS_BYTES) => {
    if (Buffer.byteLength(text, 'utf8') <= maxBytes) return text;
    const truncated = Buffer.from(text, 'utf8')
        .subarray(0, maxBytes)
        .toString('utf8')
        .replace(/\uFFFD+$/, '');
    const lastSentence = Math.max(
        truncated.lastIndexOf('. '),
        truncated.lastIndexOf('! '),
        truncated.lastIndexOf('? ')
    );
    return lastSentence > 0 ? truncated.substring(0, lastSentence + 1) : truncated;
};

const isTtsAuthOrBillingError = (err) => {
    const code = err?.code;
    const msg = String(err?.message || '');
    return code === 7 || code === 16 || /PERMISSION_DENIED|requires billing|UNAUTHENTICATED/i.test(msg);
};

const raceWithTimeout = (promise, ms, errMsg) => {
    let timerId;
    return Promise.race([
        promise,
        new Promise((_, reject) => {
            timerId = setTimeout(() => reject(new Error(errMsg)), ms);
        }),
    ]).finally(() => {
        clearTimeout(timerId);
    });
};

export const getTtsProviderStatus = () => ({
    provider: 'edge-neural',
    label: 'Microsoft Edge Neural TTS (Free)',
    fallback: HAS_GOOGLE_CREDENTIALS
        ? 'Edge Fallback Voice / Groq Orpheus / Free HTTPS MP3 / Google Cloud / Browser'
        : 'Edge Fallback Voice / Groq Orpheus / Free HTTPS MP3 / Browser',
});

async function synthesizeWithEdgeTtsOnce(safeText, voice) {
    const tts = new MsEdgeTTS();
    try {
        await raceWithTimeout(
            tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3),
            TTS_TIMEOUT_MS,
            'Edge TTS metadata timed out after 10s'
        );
        const { audioStream } = tts.toStream(safeText);
        const chunks = await raceWithTimeout(
            (async () => {
                const bufs = [];
                for await (const chunk of audioStream) {
                    if (chunk) bufs.push(chunk);
                }
                return bufs;
            })(),
            TTS_TIMEOUT_MS,
            'Edge TTS stream timed out after 10s'
        );
        const combined = Buffer.concat(chunks);
        if (!combined.length) {
            throw new Error('Edge TTS returned 0-byte audio');
        }
        return combined.toString('base64');
    } finally {
        try { tts.close(); } catch { /* ignore */ }
    }
}

async function synthesizeWithEdgeTts(safeText, voicePref) {
    const primaryVoice = resolveEdgeVoice(safeText, voicePref);
    const fallbackVoice = isMaleVoicePref(voicePref) ? 'en-US-GuyNeural' : 'en-US-AriaNeural';
    try {
        return await synthesizeWithEdgeTtsOnce(safeText, primaryVoice);
    } catch (firstErr) {
        if (/no turn\.end received|ECONNRESET|socket|closed|0-byte|timed out/i.test(String(firstErr?.message || ''))) {
            await new Promise((r) => setTimeout(r, 200));
            const retryVoice = primaryVoice === fallbackVoice ? primaryVoice : fallbackVoice;
            return await synthesizeWithEdgeTtsOnce(safeText, retryVoice);
        }
        throw firstErr;
    }
}

const resolveGoogleFreeLang = (text = '') => {
    if (/[\u0D00-\u0D7F]/.test(text)) return 'ml';
    if (/[\u0900-\u097F]/.test(text)) return 'hi';
    if (/[\u0B80-\u0BFF]/.test(text)) return 'ta';
    if (/[\u0600-\u06FF]/.test(text)) return 'ar';
    return 'en';
};

async function synthesizeWithFreeHttpsTts(safeText) {
    const lang = resolveGoogleFreeLang(safeText);
    const words = safeText.split(/\s+/).filter(Boolean);
    const segments = [];
    let cur = '';
    for (const w of words) {
        if (!cur) cur = w;
        else if (cur.length + 1 + w.length <= 185) cur += ` ${w}`;
        else { segments.push(cur); cur = w; }
    }
    if (cur) segments.push(cur);

    const buffers = [];
    for (const seg of segments.slice(0, 6)) {
        const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=${encodeURIComponent(lang)}&client=tw-ob&q=${encodeURIComponent(seg)}`;
        const res = await fetch(url, {
            headers: { 'User-Agent': 'Mozilla/5.0' },
            signal: AbortSignal.timeout(7000),
        });
        if (!res.ok) return null;
        const ab = await res.arrayBuffer();
        if (ab.byteLength > 0) buffers.push(Buffer.from(ab));
    }
    if (!buffers.length) return null;
    return Buffer.concat(buffers).toString('base64');
}

async function synthesizeWithGroqOrpheus(safeText, voicePref) {
    if (Date.now() < groqTtsDisabledUntil) return null;
    if (/[\u0D00-\u0D7F\u0900-\u097F\u0B80-\u0BFF\u0600-\u06FF]/.test(safeText)) {
        return null;
    }

    const keys = loadGroqKeys();
    if (!keys.length) return null;

    const input = safeText.length > 200 ? safeText.slice(0, 197).trimEnd() + '...' : safeText;
    const voice = GROQ_ORPHEUS_VOICES[voicePref] || GROQ_ORPHEUS_VOICES.female;

    for (const key of keys) {
        try {
            const res = await fetch('https://api.groq.com/openai/v1/audio/speech', {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${key}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    model: 'canopylabs/orpheus-v1-english',
                    input,
                    voice,
                    response_format: 'wav',
                }),
                signal: AbortSignal.timeout(TTS_TIMEOUT_MS),
            });

            if (res.ok) {
                const buf = await res.arrayBuffer();
                if (buf.byteLength > 0) {
                    return `data:audio/wav;base64,${Buffer.from(buf).toString('base64')}`;
                }
            }

            const errText = await res.text().catch(() => '');
            if (/model_terms_required|requires terms acceptance/i.test(errText)) {
                groqTtsDisabledUntil = Date.now() + TTS_COOLDOWN_MS;
                return null;
            }
            const classified = classifyKeyError({ status: res.status, message: errText });
            if (!classified.shouldRotate) return null;
        } catch {
            // Try next key or fall through cleanly
        }
    }

    return null;
}

async function synthesizeWithGoogleTts(safeText, voicePref) {
    const client = getGoogleClient();
    if (!client || Date.now() < ttsDisabledUntil) return null;

    const male = isMaleVoicePref(voicePref);
    const voiceName = male ? 'en-US-Neural2-D' : 'en-US-Neural2-F';

    try {
        const [response] = await raceWithTimeout(
            client.synthesizeSpeech({
                input: { text: safeText },
                voice: { languageCode: 'en-US', name: voiceName },
                audioConfig: { audioEncoding: 'MP3' },
            }),
            TTS_TIMEOUT_MS,
            'Google TTS timed out after 10s'
        );
        return response.audioContent.toString('base64');
    } catch (initialError) {
        if (isTtsAuthOrBillingError(initialError)) {
            ttsDisabledUntil = Date.now() + TTS_COOLDOWN_MS;
            console.warn(`⚠️ [TTS] Google Cloud TTS disabled for 10m: ${initialError.message}`);
            return null;
        }
        return null;
    }
}

export const generateSpeech = async (text, voicePref = 'female') => {
    const cleaned = sanitizeForSpeech(text);
    if (!cleaned) return null;

    const safeText = truncateToByteLimit(cleaned, MAX_TTS_BYTES);
    const resolvedVoice = resolveEdgeVoice(safeText, voicePref);
    const cacheKey = `${resolvedVoice}:${safeText}`;

    const cachedAudio = ttsCache.get(cacheKey);
    if (cachedAudio) return cachedAudio;

    if (inFlightTts.has(cacheKey)) {
        return inFlightTts.get(cacheKey);
    }

    const synthesizePromise = (async () => {
        try {
            let audioPayload = null;
            try {
                audioPayload = await synthesizeWithEdgeTts(safeText, voicePref);
            } catch (edgeErr) {
                console.warn(`⚠️ [TTS] Edge Neural failed (${edgeErr.message}) — trying free fallback...`);
                audioPayload = await synthesizeWithGroqOrpheus(safeText, voicePref);
                if (!audioPayload) {
                    audioPayload = await synthesizeWithFreeHttpsTts(safeText).catch(() => null);
                }
                if (!audioPayload) {
                    audioPayload = await synthesizeWithGoogleTts(safeText, voicePref);
                }
            }

            if (audioPayload && safeText.length <= MAX_CACHEABLE_TTS_CHARS) {
                ttsCache.set(cacheKey, audioPayload);
            }
            return audioPayload;
        } finally {
            inFlightTts.delete(cacheKey);
        }
    })();

    inFlightTts.set(cacheKey, synthesizePromise);
    return synthesizePromise;
};

/**
 * Splits text into small, natural sentence chunks so TTS chunk 0 plays
 * rapidly while subsequent sentences synthesize in parallel.
 */
export const splitTextForStreamingTTS = (text) => {
    const cleaned = sanitizeForSpeech(text);
    if (!cleaned) return [];

    const rawSentences = cleaned
        .split(/(?<=[.!?])\s+|\n+/)
        .map((s) => s.trim())
        .filter(Boolean);

    if (rawSentences.length === 0) return [cleaned];

    const chunks = [];
    let current = '';
    const MAX_CHUNKS = 10;

    for (const sentence of rawSentences) {
        const maxLen = chunks.length === 0 ? 140 : 280;
        if (!current) {
            current = sentence;
        } else if (current.length + 1 + sentence.length <= maxLen || chunks.length >= MAX_CHUNKS - 1) {
            current = `${current} ${sentence}`;
        } else {
            chunks.push(current);
            current = sentence;
        }
    }
    if (current) chunks.push(current);

    return chunks;
};

/**
 * Synthesizes sentence chunks with 2-way lookahead prefetch and emits
 * audio_chunk callbacks strictly in sentence order.
 */
export const streamSpeechChunks = async (text, voicePref = 'female', onChunk, shouldAbort) => {
    const chunks = splitTextForStreamingTTS(text);
    const total = chunks.length;
    if (total === 0) return { streamedCount: 0, total: 0 };

    const tasks = new Array(total);
    const startChunk = (idx) => {
        if (idx >= total || tasks[idx] || shouldAbort?.()) return;
        tasks[idx] = generateSpeech(chunks[idx], voicePref).catch(() => null);
    };

    // Prefetch first two chunks immediately for low-latency gapless playback
    startChunk(0);
    startChunk(1);

    const totalChars = chunks.join(' ').length;
    let cursor = 0;
    let streamedCount = 0;
    for (let i = 0; i < total; i++) {
        const chunkText = chunks[i];
        const startChar = cursor;
        const endChar = startChar + chunkText.length;
        cursor = endChar + 1;

        if (shouldAbort?.()) break;
        startChunk(i + 2);
        const audio = await tasks[i];
        if (shouldAbort?.()) break;
        if (audio) {
            await onChunk?.({
                audio,
                index: i,
                total,
                chunkText,
                startChar,
                endChar,
                totalChars,
            });
            streamedCount += 1;
        }
    }

    return { streamedCount, total };
};
