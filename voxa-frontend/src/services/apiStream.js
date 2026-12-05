// ============================================================================
// 🌐 API STREAM SERVICE — SSE Client & History Fetch
// ============================================================================

// 🛠️ AUDIT FIX: [QW-05] — Externalize Backend URL via Vite Environment Variable
const API_BASE_URL = import.meta.env.VITE_API_URL || 'https://voxa-ai-zh5o.onrender.com';

/**
 * Opens an SSE (Server-Sent Events) stream to the Voxa chat endpoint.
 * Dispatches typed events to the provided callbacks as they arrive.
 *
 * @param {object} payload   - { prompt, image, voice, mood, token }
 * @param {object} callbacks - { onStatus, onText, onAudio, onError }
 * @returns {AbortController} - Returns the controller so React can abort on unmount
 */
export const streamChatResponse = async (payload, callbacks) => {
    const { prompt, image, voice, mood, mode, documentContext, token, signal: externalSignal } = payload;
    const { onStatus, onText, onAudio, onAudioChunk, onMemory, onError, onUnauthorized } = callbacks;

    // 🛠️ AUDIT FIX: Master AbortController to instantly sever TCP socket if React unmounts
    const abortController = new AbortController();
    const { signal } = abortController;

    const onExternalAbort = () => abortController.abort();
    if (externalSignal) {
        if (externalSignal.aborted) abortController.abort();
        else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    // 🛠️ SURGICAL FIX: [V-12] Client-side SSE timeout
    let streamTimeoutId = null;
    let errored = false;
    const STREAM_TIMEOUT_MS = 30000;

    const emitError = (msg) => {
        if (errored) return;
        errored = true;
        onError(msg);
    };

    const resetStreamTimeout = (reader) => {
        if (streamTimeoutId) clearTimeout(streamTimeoutId);
        streamTimeoutId = setTimeout(() => {
            console.error('🚨 SSE STREAM TIMEOUT: No events received for 30s. Aborting.');
            abortController.abort(); // Forcefully kill the fetch connection
            try { reader?.cancel(); } catch { /* ignore cancel errors on already-closed streams */ }
            emitError('Request timed out. The server may be overloaded — please try again.');
        }, STREAM_TIMEOUT_MS);
    };

    const processLine = (line, reader) => {
        if (!line.startsWith('data: ')) return;
        try {
            const data = JSON.parse(line.substring(6));
            resetStreamTimeout(reader);

            if (data.type === 'status') onStatus(data.text);
            else if (data.type === 'text') onText(data.text, data.card);
            else if (data.type === 'audio_chunk') onAudioChunk?.(data.audio, data);
            else if (data.type === 'audio') onAudio?.(data.audio);
            else if (data.type === 'memory') onMemory?.({ id: data.id, fact: data.fact });
            else if (data.type === 'error') {
                console.error('🚨 ENGINE STREAM ERROR:', data.text);
                emitError(data.text);
            }
        } catch (e) {
            console.warn(
                '⚠️ SSE JSON parse error (malformed frame):',
                e.message,
                '| Raw line:',
                line
            );
        }
    };

    try {
        resetStreamTimeout(null);

        const response = await fetch(`${API_BASE_URL}/api/chat`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`,
            },
            body: JSON.stringify({ prompt, image, voice, mood, mode, documentContext }),
            signal, // Wire up the abort signal
        });

        if (!response.ok) {
            const errorDetails = await response.text();
            console.error(`🚨 BACKEND CRASH (${response.status}):`, errorDetails);

            if (response.status === 401) {
                emitError('Your session expired. Please log in again.');
                onUnauthorized?.();
                return abortController;
            }

            if (response.status === 429) {
                try {
                    const parsed = JSON.parse(errorDetails);
                    emitError(parsed.text || "You're sending messages too quickly. Please wait a moment.");
                } catch {
                    emitError("You're sending messages too quickly. Please wait a moment.");
                }
                return abortController;
            }

            throw new Error(`Server rejected the request with status ${response.status}.`);
        }

        if (!response.body) throw new Error('No readable stream');

        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let done = false;
        let buffer = '';

        resetStreamTimeout(reader);

        while (!done) {
            const { value, done: readerDone } = await reader.read();
            done = readerDone;

            if (value) {
                buffer += decoder.decode(value, { stream: true });
                const events = buffer.split(/\r?\n\r?\n/);
                buffer = events.pop() || '';

                for (const event of events) {
                    const lines = event.split(/\r?\n/);
                    for (const line of lines) {
                        processLine(line, reader);
                    }
                }
            }
        }

        buffer += decoder.decode();
        if (buffer.trim()) {
            const remainingLines = buffer.split(/\r?\n/);
            for (const line of remainingLines) {
                processLine(line, reader);
            }
        }
    } catch (err) {
        if (err.name === 'AbortError') {
            console.log('🛑 Client forcefully aborted the stream.');
        } else {
            console.error('🚨 FETCH FAILED:', err);
            emitError('Network connection dropped. Check the console.');
        }
    } finally {
        if (streamTimeoutId) clearTimeout(streamTimeoutId);
        if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
    }

    return abortController;
};

/**
 * Fetches the user's full chat history for the History UI tab.
 *
 * @param {string} token - The user's JWT Bearer token
 * @returns {Array}       Array of message objects, or [] on failure
 */
export const fetchChatHistory = async (token) => {
    try {
        const response = await fetch(`${API_BASE_URL}/api/chat/history`, {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`,
            },
        });

        if (!response.ok) {
            console.error(
                `History fetch rejected by server (${response.status}).`
            );
            return [];
        }

        const data = await response.json();
        // Filter out any null/empty documents that may have slipped into the DB
        return data.filter((msg) => msg && msg.text);
    } catch (err) {
        console.error('🚨 FETCH HISTORY FAILED:', err);
        return [];
    }
};

/**
 * Transcribes recorded user microphone audio via free Groq Whisper STT.
 *
 * @param {object} params - { audioBase64, mimeType, language, token, signal }
 * @returns {Promise<{ text: string }>}
 */
export const transcribeAudio = async ({ audioBase64, mimeType, language, token, signal }) => {
    const response = await fetch(`${API_BASE_URL}/api/chat/transcribe`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ audioBase64, mimeType, language }),
        signal,
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(data.error || `Transcription failed (${response.status})`);
    }
    return { text: typeof data.text === 'string' ? data.text.trim() : '' };
};

/**
 * Fetches a short free neural voice preview sample for the Personalization UI.
 *
 * @param {object} params - { voice, token, signal }
 * @returns {Promise<{ audio: string | null, text: string }>}
 */
export const previewVoice = async ({ voice = 'female', token, signal }) => {
    const response = await fetch(`${API_BASE_URL}/api/chat/tts-preview`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ voice }),
        signal,
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(data.error || `Preview failed (${response.status})`);
    }
    return { audio: data.audio || null, text: data.text || '' };
};

export const deleteMemoryById = async (id, token) => {
    const response = await fetch(`${API_BASE_URL}/api/memory/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json().catch(() => ({ success: true }));
};

export const clearTodayHistory = async (token) => {
    const response = await fetch(`${API_BASE_URL}/api/chat/history/today`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` },
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
    return data;
};

export const fetchDueReminders = async (token, signal) => {
    const response = await fetch(`${API_BASE_URL}/api/reminders/due`, {
        method: 'GET',
        headers: { 'Authorization': `Bearer ${token}` },
        signal,
    });
    if (!response.ok) return [];
    const data = await response.json().catch(() => ({}));
    return Array.isArray(data.reminders) ? data.reminders : [];
};

export const completeReminder = async (id, token) => {
    const response = await fetch(`${API_BASE_URL}/api/reminders/${encodeURIComponent(id)}/complete`, {
        method: 'PATCH',
        headers: { 'Authorization': `Bearer ${token}` },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json().catch(() => ({ success: true }));
};

export const extractDocument = async ({ fileName, mimeType, fileBase64, token }) => {
    const response = await fetch(`${API_BASE_URL}/api/chat/extract-doc`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ fileName, mimeType, fileBase64 }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(data.error || `Document extraction failed (${response.status})`);
    }
    return data;
};