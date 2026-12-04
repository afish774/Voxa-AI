import textToSpeech from '@google-cloud/text-to-speech';
import dotenv from 'dotenv';
import { LRUCache } from 'lru-cache';

dotenv.config();

let clientOptions = {};

try {
    if (process.env.GOOGLE_CREDENTIALS) {
        clientOptions.credentials = JSON.parse(process.env.GOOGLE_CREDENTIALS);
        console.log("🔐 Google TTS Authenticated securely from memory.");
    } else if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
        console.warn("⚠️ GOOGLE_CREDENTIALS and GOOGLE_APPLICATION_CREDENTIALS are missing.");
    }
} catch (e) {
    console.error("❌ Failed to parse GOOGLE_CREDENTIALS JSON:", e.message);
}

const client = new textToSpeech.TextToSpeechClient(clientOptions);

// 🛡️ OMNI-AUDIT FIX: [TTS-01] Google TTS has a 5000-byte per-request limit.
// Cap at 4800 to leave headroom for encoding overhead. Without this, long LLM
// responses silently fail or get truncated by Google's API.
const MAX_TTS_BYTES = 4800;
const MAX_CACHEABLE_TTS_CHARS = 320;

const ttsCache = new LRUCache({
    max: 120,
    maxSize: 16 * 1024 * 1024, // 16 MB cap on base64 audio strings
    sizeCalculation: (val) => val.length,
    ttl: 30 * 60 * 1000, // 30 minutes
});
const inFlightTts = new Map();

// 🛡️ OMNI-AUDIT FIX: [IMG-03] 10-second timeout prevents a stalled Google
// Cloud endpoint from blocking the SSE stream. Without this, a hanging TTS
// call holds the response open until the 30s client-side timeout fires.
const TTS_TIMEOUT_MS = 10000;
const TTS_BILLING_COOLDOWN_MS = 10 * 60 * 1000;
let ttsDisabledUntil = 0;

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

export const generateSpeech = async (text, voicePref = 'female') => {
    let safeText = typeof text === 'string' ? text.trim() : '';
    if (!safeText) return null;

    if (Date.now() < ttsDisabledUntil) {
        return null;
    }

    // 🛡️ OMNI-AUDIT FIX: [TTS-01] Truncate to byte limit at sentence boundary
    if (Buffer.byteLength(safeText, 'utf8') > MAX_TTS_BYTES) {
        const truncated = Buffer.from(safeText, 'utf8')
            .subarray(0, MAX_TTS_BYTES)
            .toString('utf8')
            .replace(/\uFFFD+$/, '');
        const lastSentence = Math.max(
            truncated.lastIndexOf('. '),
            truncated.lastIndexOf('! '),
            truncated.lastIndexOf('? ')
        );
        safeText = lastSentence > 0
            ? truncated.substring(0, lastSentence + 1)
            : truncated;
        console.warn(`⚠️ [TTS] Text truncated from ${Buffer.byteLength(text, 'utf8')} to ${Buffer.byteLength(safeText, 'utf8')} bytes`);
    }

    // 🚀 FIXED: Swapped to 'Neural2' which is highly reliable and universally supported
    let voiceName = 'en-US-Neural2-F';
    if (voicePref === 'male') voiceName = 'en-US-Neural2-D';

    const cacheKey = `${voiceName}:${safeText}`;
    const cachedAudio = ttsCache.get(cacheKey);
    if (cachedAudio) {
        return cachedAudio;
    }

    if (inFlightTts.has(cacheKey)) {
        return inFlightTts.get(cacheKey);
    }

    const request = {
        input: { text: safeText },
        voice: { languageCode: 'en-US', name: voiceName },
        audioConfig: { audioEncoding: 'MP3' },
    };

    const synthesizePromise = (async () => {
        try {
            // 🛡️ OMNI-AUDIT FIX: [IMG-03] Timeout wrapper — reject after 10s
            const [response] = await raceWithTimeout(
                client.synthesizeSpeech(request),
                TTS_TIMEOUT_MS,
                'TTS timed out after 10s'
            );

            const audioBase64 = response.audioContent.toString('base64');
            if (safeText.length <= MAX_CACHEABLE_TTS_CHARS) {
                ttsCache.set(cacheKey, audioBase64);
            }
            return audioBase64;
        } catch (initialError) {
            if (isTtsAuthOrBillingError(initialError)) {
                ttsDisabledUntil = Date.now() + TTS_BILLING_COOLDOWN_MS;
                console.warn(`⚠️ [TTS] Google Cloud TTS disabled for 10m (billing/permission unavailable): ${initialError.message}`);
                return null;
            }
            console.error("⚠️ Google TTS Generation Error (Neural2):", initialError.message);
            if (/timed out/i.test(initialError?.message || '')) {
                return null;
            }
            
            // 🚀 DEPLOYMENT FIX: Armored Fallback to Standard tier if Neural2 throws 403 or quota error
            try {
                console.warn(`⚠️ [TTS] Attempting fallback to Standard tier...`);
                let fallbackVoiceName = 'en-US-Standard-F';
                if (voicePref === 'male') fallbackVoiceName = 'en-US-Standard-D';
                
                const fallbackRequest = {
                    input: { text: safeText },
                    voice: { languageCode: 'en-US', name: fallbackVoiceName },
                    audioConfig: { audioEncoding: 'MP3' },
                };
                
                const [fallbackResponse] = await raceWithTimeout(
                    client.synthesizeSpeech(fallbackRequest),
                    TTS_TIMEOUT_MS,
                    'TTS fallback timed out after 10s'
                );
                
                console.log(`✅ [TTS] Standard fallback succeeded.`);
                const audioBase64 = fallbackResponse.audioContent.toString('base64');
                if (safeText.length <= MAX_CACHEABLE_TTS_CHARS) {
                    ttsCache.set(cacheKey, audioBase64);
                }
                return audioBase64;
            } catch (fallbackError) {
                console.error("❌ Google TTS Fallback Error (Standard):", fallbackError.message);
                return null;
            }
        } finally {
            inFlightTts.delete(cacheKey);
        }
    })();

    inFlightTts.set(cacheKey, synthesizePromise);
    return synthesizePromise;
};