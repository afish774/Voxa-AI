const STORAGE_KEY = 'voxa_threads_v1';
const MAX_THREADS = 25;

export function loadThreads() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.filter((t) => t && t.id && Array.isArray(t.turns)) : [];
    } catch {
        return [];
    }
}

function persistThreads(threads) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(threads.slice(0, MAX_THREADS)));
    } catch { /* Private browsing or quota full */ }
}

export function deriveThreadTitle(turns = []) {
    const firstPrompt = turns.find((t) => t?.prompt)?.prompt || 'New Conversation';
    const clean = String(firstPrompt).trim();
    return clean.length > 48 ? `${clean.slice(0, 48).trim()}…` : clean;
}

export function upsertThread({ threadId, turns }) {
    if (!Array.isArray(turns) || turns.length === 0) {
        return { threadId, threads: loadThreads() };
    }
    const existing = loadThreads();
    const id = threadId || `thread-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const now = new Date().toISOString();
    const updatedThread = {
        id,
        title: deriveThreadTitle(turns),
        updatedAt: now,
        turns: turns.slice(-20),
    };
    const next = [updatedThread, ...existing.filter((t) => t.id !== id)].slice(0, MAX_THREADS);
    persistThreads(next);
    return { threadId: id, threads: next };
}

export function deleteThreadById(threadId) {
    const next = loadThreads().filter((t) => t.id !== threadId);
    persistThreads(next);
    return next;
}

export function formatThreadAsMarkdown(thread) {
    if (!thread) return '';
    const header = `# ${thread.title || 'Voxa Conversation'}\n_Exported ${new Date().toLocaleString()}_\n\n---\n\n`;
    const body = (thread.turns || [])
        .map((turn) => `### You\n${turn.prompt || ''}\n\n### Voxa\n${turn.response || ''}\n`)
        .join('\n---\n\n');
    return `${header}${body}`;
}
