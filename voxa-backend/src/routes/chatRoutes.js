import express from 'express';
import rateLimit from 'express-rate-limit'; // 🛠️ AUDIT FIX: [SEC-02] run `npm install express-rate-limit`
import { generateAIResponse } from '../services/llm.js';
import { executeCommand } from '../services/system.js';
import { Message } from '../services/memory.js';
import { generateSpeech, streamSpeechChunks } from '../services/tts.js';
import { loadGroqKeys, classifyKeyError } from '../services/groqPool.js';
import { extractDocumentText } from '../utils/docExtractor.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

// ============================================================================
// 🛡️ RATE LIMITER
// ============================================================================

/**
 * 🛠️ AUDIT FIX: [SEC-02] — Per-User Rate Limiting on the Chat Endpoint
 *
 * BEFORE: No rate limiting existed. A single authenticated user (or a bot
 * holding a valid JWT) could issue thousands of requests per minute,
 * exhausting Groq API credit, MongoDB read quota, and Google TTS quota in
 * seconds with zero friction.
 *
 * AFTER: Each authenticated user is limited to 20 requests per 60-second
 * window. The key is their MongoDB user ID (not their IP) so that users
 * sharing an IP address (e.g., on corporate NAT or a university network)
 * each get their own independent quota.
 *
 * Configuration rationale:
 *   windowMs: 60s     → Rolling 1-minute window.
 *   max: 20           → Generous enough for fast conversational use (human
 *                        speech averages 1 turn per 15–30s), but blocks bots.
 *   keyGenerator      → Per-user-ID, not per-IP, for fairness on shared networks.
 *   standardHeaders   → Sends `RateLimit-*` headers so the frontend can show
 *                       a "please slow down" message before the 429 fires.
 *   legacyHeaders     → Disabled — the old `X-RateLimit-*` headers are
 *                       redundant alongside standardHeaders.
 *   skipFailedReqs    → false — even failed requests count toward the limit
 *                       to prevent rapid retry abuse.
 *
 * Note: `protect` runs before `chatLimiter` in the middleware chain, so
 * `req.user` is always populated (and never null, post SEC-03 fix) by the
 * time keyGenerator is called.
 */
const chatLimiter = rateLimit({
    windowMs: 60 * 1000, // 1-minute rolling window
    max: 20,             // 20 requests per user per minute
    keyGenerator: (req) => {
        // Use MongoDB user ID as the rate-limit key — never falls back to IP
        // because protect() guarantees req.user exists before this runs.
        return req.user._id.toString();
    },
    standardHeaders: true,  // Emit `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset`
    legacyHeaders: false,    // Suppress deprecated `X-RateLimit-*` headers
    skipFailedRequests: false,
    handler: (req, res) => {
        // Return a structured SSE error so the frontend's onError handler
        // receives a clean message instead of a raw 429 JSON response that
        // bypasses the stream entirely. We write the SSE headers manually
        // here because express-rate-limit fires before res.writeHead().
        res.status(429).set({
            'Content-Type': 'application/json',
        }).json({
            error: true,
            text: "You're sending messages too quickly. Please wait a moment before trying again.",
        });
    },
});

// ============================================================================
// 🖼️ IMAGE VALIDATION HELPER
// ============================================================================

/**
 * 🛠️ AUDIT FIX: [ERR-03] — Image Payload Validation Before AI Pipeline Entry
 *
 * BEFORE: `base64Image.length > 100` was the only check. Any string longer
 * than 100 characters — including 49MB of arbitrary non-image data — was
 * forwarded straight to the Groq Vision model, wasting tokens and compute.
 *
 * AFTER: Three-stage validation:
 *   1. MIME type must be a recognized image type via data URI prefix.
 *   2. Decoded byte size must be ≤ 3MB. The in-app camera captures at 512px
 *      width + 0.4 JPEG quality (~30–80KB), so 3MB is 40–100× headroom for
 *      manually uploaded images while still blocking abuse.
 *   3. Returns a structured result object so the calling route can send a
 *      descriptive SSE error event rather than a cryptic 400.
 *
 * @param {string|null} base64Image - Raw data URI string from req.body.image
 * @returns {{ valid: boolean, reason?: string }}
 */
const validateImage = (base64Image) => {
    // No image provided — perfectly valid, continue to text-only path
    if (!base64Image) return { valid: true };
    if (typeof base64Image !== 'string') {
        return { valid: false, reason: 'Invalid image payload.' };
    }

    // Stage 1: Verify it is a well-formed data URI with an image MIME type
    const mimeMatch = base64Image.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
    if (!mimeMatch) {
        return {
            valid: false,
            reason: 'Invalid image format. Expected a base64 data URI (e.g. data:image/jpeg;base64,...).',
        };
    }

    const allowedMimeTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (!allowedMimeTypes.includes(mimeMatch[1].toLowerCase())) {
        return {
            valid: false,
            reason: `Unsupported image type: ${mimeMatch[1]}. Allowed types: JPEG, PNG, WebP, GIF.`,
        };
    }

    // Stage 2: Estimate the decoded byte size (base64 overhead ≈ 33%)
    const base64Data = base64Image.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
    const estimatedBytes = Math.ceil((base64Data.length * 3) / 4);
    const MAX_IMAGE_BYTES = 3 * 1024 * 1024; // 3 MB

    if (estimatedBytes > MAX_IMAGE_BYTES) {
        const sizeMB = (estimatedBytes / (1024 * 1024)).toFixed(1);
        return {
            valid: false,
            reason: `Image is too large (${sizeMB}MB). Maximum allowed size is 3MB.`,
        };
    }

    return { valid: true };
};

// ============================================================================
// 📜 ROUTE: GET /api/chat/history
// ============================================================================

router.get('/history', protect, async (req, res) => {
    try {
        const history = await Message.find({ user: req.user._id })
            .select('role text timestamp')
            .sort({ timestamp: -1 })
            .limit(50)
            .lean();
        res.json(history);
    } catch (error) {
        console.error('History Fetch Error:', error);
        res.status(500).json({ error: 'Failed to fetch chat history' });
    }
});

// 🧹 DELETE /api/chat/history/today — Privacy shortcut to erase today's chat messages
router.delete('/history/today', protect, async (req, res) => {
    try {
        const startOfToday = new Date();
        startOfToday.setHours(0, 0, 0, 0);
        const result = await Message.deleteMany({
            user: req.user._id,
            timestamp: { $gte: startOfToday },
        });
        res.json({ success: true, deletedCount: result.deletedCount || 0 });
    } catch (error) {
        console.error('Clear Today History Error:', error);
        res.status(500).json({ error: "Failed to clear today's chat history" });
    }
});

// ============================================================================
// 🔊 ROUTE: POST /api/chat/tts-preview — Free Neural Voice Sample Preview
// ============================================================================

const VOICE_PREVIEW_SAMPLES = {
    female: "Hi, I'm Nova. Ready whenever you are.",
    male: "Hey, I'm Orion. How can I help you today?",
    british: "Hello, I'm Jarvis. All systems are ready.",
    indian: "Hi, I'm Aanya. Ask me anything you need.",
};

router.post('/tts-preview', protect, chatLimiter, async (req, res) => {
    try {
        const requested = String(req.body?.voice || 'female').toLowerCase().trim();
        const voice = Object.prototype.hasOwnProperty.call(VOICE_PREVIEW_SAMPLES, requested)
            ? requested
            : 'female';
        const sampleText = VOICE_PREVIEW_SAMPLES[voice];
        const audio = await generateSpeech(sampleText, voice);
        return res.json({ voice, text: sampleText, audio: audio || null });
    } catch (error) {
        console.error('TTS Preview Error:', error.message);
        return res.status(500).json({ error: 'Failed to generate voice preview.' });
    }
});

// ============================================================================
// 🎙️ ROUTE: POST /api/chat/transcribe — Free Universal Groq Whisper STT
// ============================================================================

const WHISPER_MIME_EXT = {
    'audio/webm': 'webm',
    'audio/mp4': 'm4a',
    'audio/x-m4a': 'm4a',
    'audio/ogg': 'ogg',
    'audio/wav': 'wav',
    'audio/mpeg': 'mp3',
};

let whisperKeyRr = 0;

router.post('/transcribe', protect, chatLimiter, async (req, res) => {
    try {
        const { audioBase64, mimeType, language } = req.body || {};
        if (!audioBase64 || typeof audioBase64 !== 'string') {
            return res.status(400).json({ error: 'Audio payload is required.' });
        }

        const dataUriMatch = audioBase64.match(/^data:([^;]+);base64,(.+)$/);
        const rawBase64 = dataUriMatch ? dataUriMatch[2] : audioBase64;
        const rawMime = (mimeType || dataUriMatch?.[1] || 'audio/webm').split(';')[0].trim().toLowerCase();
        const ext = WHISPER_MIME_EXT[rawMime] || 'webm';

        const audioBuffer = Buffer.from(rawBase64, 'base64');
        const MAX_AUDIO_BYTES = 6 * 1024 * 1024;
        if (!audioBuffer.length || audioBuffer.length > MAX_AUDIO_BYTES) {
            return res.status(400).json({ error: 'Audio must be between 1 byte and 6MB.' });
        }

        const keys = loadGroqKeys();
        if (keys.length === 0) {
            return res.status(503).json({ error: 'Speech transcription service is not configured.' });
        }

        const startOffset = whisperKeyRr % keys.length;
        whisperKeyRr = (whisperKeyRr + 1) % keys.length;
        let lastErrorMsg = 'Transcription failed';

        for (let attempt = 0; attempt < keys.length; attempt++) {
            const key = keys[(startOffset + attempt) % keys.length];
            const form = new FormData();
            form.append('file', new Blob([audioBuffer], { type: rawMime }), `speech.${ext}`);
            form.append('model', 'whisper-large-v3-turbo');
            form.append('response_format', 'json');
            if (typeof language === 'string' && /^[a-z]{2}(-[A-Z]{2})?$/i.test(language.trim())) {
                form.append('language', language.trim().slice(0, 2).toLowerCase());
            }

            try {
                const upstream = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
                    method: 'POST',
                    headers: { Authorization: `Bearer ${key}` },
                    body: form,
                    signal: AbortSignal.timeout(15000),
                });

                if (upstream.ok) {
                    const data = await upstream.json();
                    return res.json({ text: String(data.text || '').trim() });
                }

                const errBody = await upstream.text().catch(() => '');
                lastErrorMsg = `Whisper HTTP ${upstream.status}`;
                const classified = classifyKeyError({ status: upstream.status, message: errBody });
                if (!classified.shouldRotate) {
                    return res.status(upstream.status >= 400 && upstream.status < 500 ? 400 : 502).json({
                        error: 'Could not transcribe audio cleanly.',
                    });
                }
            } catch (fetchErr) {
                lastErrorMsg = fetchErr.message;
            }
        }

        return res.status(502).json({ error: `Speech transcription unavailable (${lastErrorMsg}).` });
    } catch (error) {
        console.error('❌ Transcribe Route Error:', error);
        return res.status(500).json({ error: 'Failed to transcribe audio.' });
    }
});

// ============================================================================
// 📄 ROUTE: POST /api/chat/extract-doc — Free Zero-Dependency PDF/Text Extractor
// ============================================================================

router.post('/extract-doc', protect, chatLimiter, async (req, res) => {
    try {
        const { fileName = 'document.txt', mimeType = '', fileBase64 } = req.body || {};
        if (!fileBase64 || typeof fileBase64 !== 'string') {
            return res.status(400).json({ error: 'Document payload is required.' });
        }

        const dataUriMatch = fileBase64.match(/^data:([^;]+);base64,(.+)$/);
        const rawBase64 = dataUriMatch ? dataUriMatch[2] : fileBase64;
        const resolvedMime = mimeType || dataUriMatch?.[1] || '';

        const buffer = Buffer.from(rawBase64, 'base64');
        const MAX_DOC_BYTES = 4 * 1024 * 1024;
        if (!buffer.length || buffer.length > MAX_DOC_BYTES) {
            return res.status(400).json({ error: 'Document must be under 4MB.' });
        }

        const extracted = extractDocumentText({ fileName, mimeType: resolvedMime, buffer });
        if (!extracted) {
            return res.status(422).json({
                error: 'Could not extract selectable text from this file (scanned image PDFs can be uploaded as a screenshot).',
            });
        }

        return res.json({
            fileName: String(fileName).slice(0, 120),
            text: extracted,
            charCount: extracted.length,
        });
    } catch (error) {
        console.error('❌ Document Extract Error:', error);
        return res.status(500).json({ error: 'Failed to read document.' });
    }
});

// ============================================================================
// 💬 ROUTE: POST /api/chat  — Server-Sent Events (SSE) Streaming Route
// ============================================================================

/**
 * Middleware chain: protect → chatLimiter → handler
 *   protect     — verifies JWT, attaches req.user (null-guarded post SEC-03)
 *   chatLimiter — enforces 20 req/min per user ID (SEC-02)
 *   handler     — validates image, calls AI pipeline, streams SSE events
 */
router.post('/', protect, chatLimiter, async (req, res) => {
    res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no',
    });

    // Track actual client disconnect on response stream (req 'close' fires when body finishes)
    let clientDisconnected = false;
    res.on('close', () => {
        if (!res.writableEnded) clientDisconnected = true;
    });

    const safeEnd = () => {
        if (!res.writableEnded) res.end();
    };

    const sendStreamEvent = (type, payload) => {
        if (clientDisconnected || res.writableEnded) return; // Guard all writes to closed stream
        try {
            res.write(`data: ${JSON.stringify({ type, ...payload })}\n\n`);
        } catch (e) {
            clientDisconnected = true;
        }
    };

    try {
        const { prompt, image, voice, mood, mode, documentContext } = req.body || {};

        if (prompt !== undefined && prompt !== null && typeof prompt !== 'string') {
            sendStreamEvent('error', { text: 'Invalid prompt format' });
            return safeEnd();
        }

        if (!prompt && !image) {
            sendStreamEvent('error', { text: 'Prompt or image is required' });
            return safeEnd();
        }

        // ── 🛠️ AUDIT FIX: [ERR-03] — Validate image before touching the AI pipeline
        // Any invalid or oversized image produces a clean SSE error event and
        // terminates the request before a single Groq token is consumed.
        const imageValidation = validateImage(image);
        if (!imageValidation.valid) {
            console.warn(
                `🖼️ [Chat] Image validation failed for user [${req.user.name}]: ${imageValidation.reason}`
            );
            sendStreamEvent('error', { text: imageValidation.reason });
            return safeEnd();
        }

        const logPrompt = prompt || '[Image Uploaded]';
        const userMsgTimestamp = new Date();
        console.log(
            `🗣️ User [${req.user.name}] said: "${logPrompt}" (Mood: ${mood || 'neutral'})`
        );

        const persistMessages = (messagesToSave) =>
            Promise.all(
                messagesToSave.map((msg) =>
                    Message.create(msg).catch((dbErr) => {
                        console.error(`❌ Failed to save ${msg.role} message:`, dbErr);
                    })
                )
            );

        // ── System command fast-path (local commands bypass the AI entirely) ──
        // 🚀 DEPLOYMENT FIX: Safely bypass local command execution in production cloud environments
        if (prompt && process.env.NODE_ENV !== 'production') {
            const commandResponse = executeCommand(prompt);
            if (commandResponse) {
                sendStreamEvent('text', { text: commandResponse });

                await Promise.all([
                    streamSpeechChunks(
                        commandResponse,
                        voice || 'female',
                        ({ audio, index, total, chunkText, startChar, endChar, totalChars }) => {
                            sendStreamEvent('audio_chunk', {
                                audio,
                                index,
                                total,
                                chunkText,
                                startChar,
                                endChar,
                                totalChars,
                            });
                        },
                        () => clientDisconnected || res.writableEnded
                    ),
                    persistMessages([
                        { user: req.user._id, role: 'user', text: logPrompt, timestamp: userMsgTimestamp },
                        { user: req.user._id, role: 'ai', text: commandResponse, timestamp: new Date() },
                    ]),
                ]);

                return safeEnd();
            }
        }

        sendStreamEvent('status', { text: 'Thinking...' });

        const aiResponse = await generateAIResponse(
            prompt,
            image,
            req.user._id,
            (statusMessage) => {
                sendStreamEvent('status', { text: statusMessage });
            },
            mood,
            mode || 'default',
            (savedMemory) => {
                if (savedMemory?.id && savedMemory?.fact) {
                    sendStreamEvent('memory', { id: savedMemory.id, fact: savedMemory.fact });
                }
            },
            documentContext || null
        );

        if (aiResponse.error) {
            await persistMessages([
                { user: req.user._id, role: 'user', text: logPrompt, timestamp: userMsgTimestamp },
            ]);
            sendStreamEvent('error', { text: aiResponse.text });
            return safeEnd();
        }

        // ⚡ INSTANT TEXT + CARD DELIVERY — sentence-streamed neural audio and DB persistence run in parallel below
        sendStreamEvent('text', { text: aiResponse.text, card: aiResponse.card });

        const [{ streamedCount }] = await Promise.all([
            streamSpeechChunks(
                aiResponse.text,
                voice || 'female',
                ({ audio, index, total, chunkText, startChar, endChar, totalChars }) => {
                    sendStreamEvent('audio_chunk', {
                        audio,
                        index,
                        total,
                        chunkText,
                        startChar,
                        endChar,
                        totalChars,
                    });
                },
                () => clientDisconnected || res.writableEnded
            ),
            persistMessages([
                { user: req.user._id, role: 'user', text: logPrompt, timestamp: userMsgTimestamp },
                { user: req.user._id, role: 'ai', text: aiResponse.text, timestamp: new Date() },
            ]),
        ]);

        if (streamedCount === 0) {
            console.warn(
                `⚠️ [Chat] Streaming TTS returned 0 chunks for user [${req.user.name}] — ` +
                `browser SpeechSynthesis fallback will fire automatically.`
            );
        }

        safeEnd();
    } catch (error) {
        console.error('❌ Route Error:', error);
        sendStreamEvent('error', { text: 'Failed to process request' });
        safeEnd();
    }
});

export default router;