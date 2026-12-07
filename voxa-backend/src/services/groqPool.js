import { ChatGroq } from '@langchain/groq';
import dotenv from 'dotenv';

dotenv.config();

const DEPRECATED_VISION_RE = /llama-4-scout|llama-4-maverick|llama-3\.2-.*vision/i;
const resolveVisionModel = (val) => {
    const clean = String(val || '').trim();
    if (!clean || DEPRECATED_VISION_RE.test(clean)) return 'qwen/qwen3.8-27b';
    return clean;
};

const UNIFIED_CHAT_MODEL = process.env.GROQ_CHAT_MODEL || 'openai/gpt-oss-20b';

const DEFAULT_GROQ_MODELS = {
    chat: UNIFIED_CHAT_MODEL,
    vision: resolveVisionModel(process.env.GROQ_VISION_MODEL),
    visionFallback: resolveVisionModel(process.env.GROQ_VISION_FALLBACK_MODEL),
    fast: UNIFIED_CHAT_MODEL,
};

export const GROQ_MODELS = Object.freeze({ ...DEFAULT_GROQ_MODELS });

const stripQuotes = (val) => String(val || '').trim().replace(/^(['"])(.*)\1$/, '$2').trim();

/**
 * Collects and deduplicates Groq API keys from GROQ_API_KEYS, GROQ_API_KEY,
 * and numbered GROQ_API_KEY_<N> environment variables.
 */
export const loadGroqKeys = (env = process.env) => {
    const rawKeys = [];

    if (typeof env.GROQ_API_KEYS === 'string' && env.GROQ_API_KEYS.trim()) {
        rawKeys.push(...env.GROQ_API_KEYS.split(/[\s,]+/));
    }

    if (typeof env.GROQ_API_KEY === 'string' && env.GROQ_API_KEY.trim()) {
        rawKeys.push(env.GROQ_API_KEY);
    }

    const numberedEntries = Object.entries(env)
        .map(([name, value]) => {
            const match = name.match(/^GROQ_API_KEY_(\d+)$/);
            return match ? { index: Number(match[1]), value } : null;
        })
        .filter(Boolean)
        .sort((a, b) => a.index - b.index);

    for (const entry of numberedEntries) {
        if (typeof entry.value === 'string' && entry.value.trim()) {
            rawKeys.push(entry.value);
        }
    }

    const deduped = [];
    const seen = new Set();
    for (const candidate of rawKeys) {
        const cleaned = stripQuotes(candidate);
        if (cleaned && !seen.has(cleaned)) {
            seen.add(cleaned);
            deduped.push(cleaned);
        }
    }
    return deduped;
};

const maskKey = (key) => (key.length > 8 ? `...${key.slice(-4)}` : '****');

/**
 * Classifies Groq errors to decide whether to cool down and rotate to the next key.
 */
export const classifyKeyError = (err) => {
    const status = err?.status ?? err?.statusCode ?? err?.response?.status;
    const msg = String(err?.message || '');

    if (
        /request too large|reduce max_tokens|expected output tokens exceed/i.test(msg)
    ) {
        return { shouldRotate: false, cooldownMs: 0, reason: 'request_too_large' };
    }

    if (
        status === 429
        || /rate.?limit|too many requests|\b429\b|tokens per|requests per|quota/i.test(msg)
    ) {
        if (/per day|\btpd\b|\brpd\b|daily/i.test(msg)) {
            return { shouldRotate: true, cooldownMs: 15 * 60 * 1000, reason: 'daily_rate_limit' };
        }
        const retryAfterRaw =
            err?.headers?.['retry-after']
            ?? err?.response?.headers?.['retry-after'];
        const retrySec = Number(retryAfterRaw);
        const cooldownMs = Number.isFinite(retrySec) && retrySec > 0
            ? Math.min(300000, Math.max(10000, retrySec * 1000))
            : 60 * 1000;
        return { shouldRotate: true, cooldownMs, reason: 'rate_limit' };
    }

    if (status === 401 || status === 403 || /invalid.?api.?key|unauthorized/i.test(msg)) {
        return { shouldRotate: true, cooldownMs: 30 * 60 * 1000, reason: 'auth_error' };
    }

    if (/request timed out|timed out|timeout|etimedout|econnreset|socket hang up|fetch failed|eai_again|enotfound|network/i.test(msg)) {
        return { shouldRotate: true, cooldownMs: 5 * 1000, reason: 'transient_network' };
    }

    if (status === 502 || status === 503 || /overloaded|service unavailable/i.test(msg)) {
        return { shouldRotate: true, cooldownMs: 15 * 1000, reason: 'transient_upstream' };
    }

    return { shouldRotate: false, cooldownMs: 0, reason: null };
};

/**
 * Creates a health-aware round-robin Groq client pool with per-key rate-limit cooldowns.
 */
export const createGroqPool = ({
    keys = [],
    toolsToBind = [],
    models = GROQ_MODELS,
    clientInvoker = null,
} = {}) => {
    const slots = keys.map((key) => ({
        key,
        masked: maskKey(key),
        cooldownUntil: 0,
        failures: 0,
        clients: {},
    }));

    let rrIndex = 0;

    const getClient = (slot, tier) => {
        if (slot.clients[tier]) return slot.clients[tier];

        if (tier === 'chat') {
            slot.clients.chat = new ChatGroq({
                apiKey: slot.key,
                model: models.chat,
                temperature: 0.25,
                maxTokens: Number(process.env.GROQ_CHAT_MAX_TOKENS) || 700,
                maxRetries: 0,
                timeout: 14000,
            });
            return slot.clients.chat;
        }

        if (tier === 'chatWithTools') {
            const baseChat = getClient(slot, 'chat');
            slot.clients.chatWithTools = toolsToBind.length > 0
                ? baseChat.bindTools(toolsToBind)
                : baseChat;
            return slot.clients.chatWithTools;
        }

        if (tier === 'vision') {
            slot.clients.vision = new ChatGroq({
                apiKey: slot.key,
                model: models.vision,
                temperature: 0.4,
                maxTokens: Number(process.env.GROQ_VISION_MAX_TOKENS) || 512,
                maxRetries: 0,
                timeout: 14000,
            });
            return slot.clients.vision;
        }

        if (tier === 'visionFallback') {
            slot.clients.visionFallback = new ChatGroq({
                apiKey: slot.key,
                model: models.visionFallback || 'meta-llama/llama-4-scout-17b-16e-instruct',
                temperature: 0.4,
                maxTokens: Number(process.env.GROQ_VISION_MAX_TOKENS) || 512,
                maxRetries: 0,
                timeout: 14000,
            });
            return slot.clients.visionFallback;
        }

        if (tier === 'fast') {
            slot.clients.fast = new ChatGroq({
                apiKey: slot.key,
                model: models.fast,
                temperature: 0.0,
                maxTokens: Number(process.env.GROQ_FAST_MAX_TOKENS) || 256,
                maxRetries: 0,
                timeout: 14000,
            });
            return slot.clients.fast;
        }

        throw new Error(`Unknown Groq pool tier: ${tier}`);
    };

    const pickSlotIndex = (tried) => {
        const now = Date.now();
        const total = slots.length;

        for (let offset = 0; offset < total; offset++) {
            const idx = (rrIndex + offset) % total;
            if (!tried.has(idx) && slots[idx].cooldownUntil <= now) {
                rrIndex = (idx + 1) % total;
                return idx;
            }
        }

        let fallbackIdx = -1;
        let earliestCooldown = Infinity;
        for (let offset = 0; offset < total; offset++) {
            const idx = (rrIndex + offset) % total;
            if (!tried.has(idx) && slots[idx].cooldownUntil < earliestCooldown) {
                earliestCooldown = slots[idx].cooldownUntil;
                fallbackIdx = idx;
            }
        }

        if (fallbackIdx !== -1) {
            rrIndex = (fallbackIdx + 1) % total;
        }
        return fallbackIdx;
    };

    const invoke = async (tier, messages, options) => {
        if (slots.length === 0) {
            throw new Error(
                'No Groq API keys configured. Set GROQ_API_KEYS or GROQ_API_KEY in voxa-backend/.env.'
            );
        }

        const tried = new Set();
        let lastError = null;
        let transientFailures = 0;

        while (tried.size < slots.length) {
            const idx = pickSlotIndex(tried);
            if (idx === -1) break;
            tried.add(idx);
            const slot = slots[idx];

            try {
                const response = clientInvoker
                    ? await clientInvoker(slot, tier, messages, options)
                    : await getClient(slot, tier).invoke(messages, options);
                slot.cooldownUntil = 0;
                slot.failures = 0;
                return response;
            } catch (err) {
                if (err?.name === 'AbortError' || options?.signal?.aborted) {
                    throw err;
                }

                const { shouldRotate, cooldownMs, reason } = classifyKeyError(err);
                if (!shouldRotate) {
                    throw err;
                }

                slot.cooldownUntil = Date.now() + cooldownMs;
                slot.failures += 1;
                lastError = err;
                console.warn(
                    `🔄 [GroqPool] Key ${slot.masked} hit ${reason}, cooling down ${Math.round(cooldownMs / 1000)}s — rotating to next key`
                );

                if (reason === 'transient_network') {
                    transientFailures += 1;
                    if (transientFailures >= 2) break;
                }
            }
        }

        throw lastError || new Error('All configured Groq API keys are currently unavailable.');
    };

    const getStats = () => {
        const now = Date.now();
        return {
            totalKeys: slots.length,
            healthyKeys: slots.filter((s) => s.cooldownUntil <= now).length,
            models: { ...models },
            keys: slots.map((s) => ({
                masked: s.masked,
                healthy: s.cooldownUntil <= now,
                failures: s.failures,
                cooldownRemainingSec: Math.max(0, Math.ceil((s.cooldownUntil - now) / 1000)),
            })),
        };
    };

    return { invoke, getStats };
};
