import mongoose from 'mongoose';
import { LRUCache } from 'lru-cache';

const isLocalEmbeddingsEnabled = () => {
    const raw = String(process.env.ENABLE_LOCAL_EMBEDDINGS || '').trim().toLowerCase();
    if (raw === 'true' || raw === '1') return true;
    if (raw === 'false' || raw === '0') return false;
    // Render Free Tier enforces a 512 MB RAM cap; default OFF on Render unless explicitly enabled
    return process.env.RENDER !== 'true';
};

const embeddingCache = new LRUCache({
    max: 256,
    ttl: 15 * 60 * 1000,
});
const inFlightEmbeddings = new Map();

// ============================================================================
// 🧠 1. LOCAL AI EMBEDDING ENGINE
// ============================================================================

/**
 * 🛠️ AUDIT FIX: [BUG-02] — TOCTOU Race Condition Eliminated
 */
class EmbeddingPipeline {
    static _instance = null;
    static _initPromise = null;

    static async getInstance() {
        if (this._instance) return this._instance;

        if (!this._initPromise) {
            this._initPromise = import('@xenova/transformers')
                .then(({ pipeline }) => pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2'))
                .then((loadedPipeline) => {
                    this._instance = loadedPipeline;
                    this._initPromise = null;
                    console.log('✅ [Memory] Embedding model loaded successfully (Xenova/all-MiniLM-L6-v2)');
                    return loadedPipeline;
                })
                .catch((err) => {
                    this._initPromise = null;
                    console.error('❌ [Memory] Embedding model failed to load:', err.message);
                    throw err;
                });
        }

        return this._initPromise;
    }
}

export const warmUpEmbeddings = () => {
    if (!isLocalEmbeddingsEnabled()) {
        console.log('ℹ️ [Memory] Local ONNX embeddings disabled (RAM-safe mode) — using lightweight recency & dedup memory.');
        return Promise.resolve(null);
    }
    return EmbeddingPipeline.getInstance().catch(() => null);
};

export const generateEmbedding = async (text) => {
    if (!isLocalEmbeddingsEnabled()) return [];
    const key = String(text || '').trim();
    const cached = key ? embeddingCache.get(key) : undefined;
    if (cached) return cached;

    if (key && inFlightEmbeddings.has(key)) {
        return inFlightEmbeddings.get(key);
    }

    const work = (async () => {
        const embedder = await EmbeddingPipeline.getInstance();
        const output = await embedder(key || text, { pooling: 'mean', normalize: true });
        const vec = Array.from(output.data);
        if (key) embeddingCache.set(key, vec);
        return vec;
    })();

    if (key) {
        inFlightEmbeddings.set(key, work);
    }

    try {
        return await work;
    } finally {
        if (key) inFlightEmbeddings.delete(key);
    }
};

// ============================================================================
// 💾 2. MONGOOSE SCHEMAS
// ============================================================================

const messageSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    role: String,
    text: String,
    timestamp: { type: Date, default: Date.now },
});
messageSchema.index({ user: 1, timestamp: -1 });
export const Message = mongoose.model('Message', messageSchema);

const factSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    fact: String,
    embedding: { type: [Number], default: [] },
    timestamp: { type: Date, default: Date.now },
});
factSchema.index({ user: 1, timestamp: -1 });
export const Fact = mongoose.model('Fact', factSchema);

// ============================================================================
// 🛠️ 3. MEMORY CONTROLLERS
// ============================================================================

export const saveToMemory = async (userId, role, text) => {
    try {
        await Message.create({ user: userId, role, text });
    } catch (err) {
        console.error('Memory Save Error:', err);
    }
};

export const getChatHistory = async (userId) => {
    try {
        const history = await Message.find({ user: userId })
            .select('role text timestamp')
            .sort({ timestamp: -1 })
            .limit(10)
            .lean();
        return history.reverse();
    } catch (err) {
        return [];
    }
};

// ============================================================================
// 🧠 4. RAG ENGINE — SEMANTIC FACT STORAGE & RETRIEVAL
// ============================================================================

let vectorSearchUnsupported = false;

const isAtlasVectorUnavailable = (err) =>
    /\$vectorSearch|Atlas/i.test(String(err?.message || ''));

const markVectorSearchUnavailable = () => {
    if (!vectorSearchUnsupported) {
        vectorSearchUnsupported = true;
        console.info('ℹ️ [Memory] MongoDB Atlas $vectorSearch unavailable on local instance — using recency & exact-string fallback.');
    }
};

export const saveFact = async (userId, extractedFact) => {
    if (typeof extractedFact !== 'string' || /^\s*none\.?\s*$/i.test(extractedFact) || extractedFact.trim().length < 10) {
        return;
    }

    try {
        // 🛠️ AUDIT FIX: Hard OOM boundary protection. 
        // Xenova pipelines process in-RAM. An excessively long string will crash Node.
        const safeFact = extractedFact.substring(0, 512).trim();
        const useVector = isLocalEmbeddingsEnabled() && !vectorSearchUnsupported;
        const embedding = useVector ? await generateEmbedding(safeFact) : [];

        if (!useVector || embedding.length === 0) {
            const exists = await Fact.findOne({ user: userId, fact: safeFact }).select('_id').lean();
            if (exists) return;
        } else {
            try {
                const nearDuplicates = await Fact.aggregate([
                    {
                        $vectorSearch: {
                            index: 'vector_index',
                            path: 'embedding',
                            queryVector: embedding,
                            numCandidates: 15,
                            limit: 1,
                            filter: {
                                user: new mongoose.Types.ObjectId(userId.toString()),
                            },
                        },
                    },
                    {
                        $project: {
                            fact: 1,
                            score: { $meta: 'vectorSearchScore' },
                        },
                    },
                ]);

                if (nearDuplicates.length > 0 && nearDuplicates[0].score > 0.92) {
                    console.log(
                        `⚡ [Memory] Semantic duplicate skipped` +
                        ` (score: ${nearDuplicates[0].score.toFixed(3)}) — ` +
                        `"${safeFact.substring(0, 60)}..."`
                    );
                    return;
                }
            } catch (vectorErr) {
                if (isAtlasVectorUnavailable(vectorErr)) {
                    markVectorSearchUnavailable();
                } else {
                    console.warn('[Memory] Vector dedup unavailable, falling back to exact-string check:', vectorErr.message);
                }
                const exists = await Fact.findOne({ user: userId, fact: safeFact }).select('_id').lean();
                if (exists) return;
            }
        }

        const created = await Fact.create({ user: userId, fact: safeFact, embedding });
        console.log(`💾 [Memory] Vector embedded & saved: "${safeFact.substring(0, 80)}"`);
        return { id: created._id.toString(), fact: created.fact };
    } catch (err) {
        console.error('Fact Save Error:', err);
        return null;
    }
};

export const getLatestFacts = async (userId, limit = 8) => {
    try {
        const docs = await Fact.find({ user: userId })
            .select('_id fact timestamp')
            .sort({ timestamp: -1 })
            .limit(limit)
            .lean();
        return docs.map((d) => ({ id: d._id.toString(), fact: d.fact, timestamp: d.timestamp }));
    } catch {
        return [];
    }
};

export const deleteLatestFact = async (userId) => {
    try {
        const latest = await Fact.findOne({ user: userId })
            .sort({ timestamp: -1 })
            .select('_id fact')
            .lean();
        if (!latest) return null;
        await Fact.deleteOne({ _id: latest._id, user: userId });
        return { id: latest._id.toString(), fact: latest.fact };
    } catch {
        return null;
    }
};

export const getRelevantFacts = async (userId, query) => {
    try {
        if (!query || typeof query !== 'string' || !query.trim()) return [];
        if (!isLocalEmbeddingsEnabled() || vectorSearchUnsupported) {
            const fallbackFacts = await Fact.find({ user: userId })
                .select('fact')
                .sort({ timestamp: -1 })
                .limit(5)
                .lean();
            return fallbackFacts.map((f) => f.fact);
        }

        // Safe bounding for search queries to prevent OOM
        const safeQuery = query.substring(0, 512).trim();
        const queryEmbedding = await generateEmbedding(safeQuery);

        const facts = await Fact.aggregate([
            {
                $vectorSearch: {
                    index: 'vector_index',
                    path: 'embedding',
                    queryVector: queryEmbedding,
                    numCandidates: 100,
                    limit: 5,
                    filter: {
                        user: new mongoose.Types.ObjectId(userId.toString()),
                    },
                },
            },
            {
                $project: {
                    fact: 1,
                    score: { $meta: 'vectorSearchScore' },
                },
            },
        ]);

        const relevantFacts = facts.filter((f) => f.score > 0.65);

        if (relevantFacts.length < facts.length) {
            console.log(
                `🧠 [Memory] Relevance gate filtered ${facts.length - relevantFacts.length}` +
                ` low-score fact(s) below 0.65 threshold.`
            );
        }

        return relevantFacts.map((f) => f.fact);
    } catch (err) {
        if (isAtlasVectorUnavailable(err)) {
            markVectorSearchUnavailable();
        } else {
            console.warn('[Memory] Vector search unavailable, using recency fallback:', err.message);
        }
        const fallbackFacts = await Fact.find({ user: userId })
            .select('fact')
            .sort({ timestamp: -1 })
            .limit(5)
            .lean();
        return fallbackFacts.map((f) => f.fact);
    }
};