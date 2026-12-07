import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import passport from 'passport';
import helmet from 'helmet';
import hpp from 'hpp';
import connectDB from './config/db.js';
import authRoutes from './routes/authRoutes.js';
import chatRoutes from './routes/chatRoutes.js';
import memoryRoutes from './routes/memoryRoutes.js';
import sportsRoutes from './routes/sportsRoutes.js';
import learnRoutes from './routes/learnRoutes.js';
import reminderRoutes from './routes/reminderRoutes.js';
import { warmUpEmbeddings } from './services/memory.js';
import { getEmailProviderStatus } from './services/emailService.js';
import { getTtsProviderStatus } from './services/tts.js';

dotenv.config();

// ============================================================================
// 🛡️ OMNI-AUDIT FIX: [MEM-LEAK-03] Global Process Safety Net
// ============================================================================

let server = null;

process.on('unhandledRejection', (reason, promise) => {
    console.error('🚨 [PROCESS] Unhandled Promise Rejection:', reason);
});

process.on('uncaughtException', (err) => {
    console.error('🚨 [PROCESS] Uncaught Exception — shutting down gracefully:', err);
    server?.close();
    setTimeout(() => process.exit(1), 1000);
});

connectDB();

const app = express();

app.set('trust proxy', 1);

// 🛠️ AUDIT FIX: Harden Helmet defaults for API servers
app.use(helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
    contentSecurityPolicy: false // Required for cross-origin API serving
}));

// ============================================================================
// 🛡️ CORS CONFIGURATION
// ============================================================================

const ALLOWED_ORIGINS = Array.from(new Set([
    ...(process.env.ALLOWED_ORIGINS
        ? process.env.ALLOWED_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean)
        : [
            'https://voxa-ai-git-main-afishmv-7650s-projects.vercel.app',
            'http://localhost:5173',
            'http://localhost:3000',
            'https://voxa-ai-chi.vercel.app',
        ]),
    ...(process.env.CLIENT_URL ? [process.env.CLIENT_URL.trim().replace(/\/+$/, '')] : []),
]));

console.log(`🌐 [CORS] Allowed origins (${ALLOWED_ORIGINS.length}):`, ALLOWED_ORIGINS);

app.use(
    cors({
        origin: function (origin, callback) {
            if (!origin || ALLOWED_ORIGINS.includes(origin)) {
                callback(null, true);
            } else {
                console.warn(`🛡️ [CORS] Blocked request from unlisted origin: ${origin}`);
                callback(new Error('Not allowed by CORS'));
            }
        },
        methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
        credentials: true,
        allowedHeaders: ['Content-Type', 'Authorization'],
    })
);

// ============================================================================
// 📦 BODY PARSERS
// ============================================================================

// 🛠️ AUDIT FIX: Dropped limit from 10mb to 3mb globally. 
// A massive payload passed into express.json() will synchronously block the Node 
// thread. A 3mb limit secures the event loop while still accommodating base64 images.
app.use(express.json({ limit: '3mb' }));
app.use(express.urlencoded({ limit: '3mb', extended: true }));

app.use(hpp());

// ============================================================================
// 🔐 PASSPORT (Sessionless OAuth)
// ============================================================================

app.use(passport.initialize());

// ============================================================================
// 🛣️ API ROUTES
// ============================================================================

app.use('/api/auth', authRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/memory', memoryRoutes);
app.use('/api/sports', sportsRoutes);
app.use('/api/learn', learnRoutes);
app.use('/api/reminders', reminderRoutes);

// ============================================================================
// 💚 HEALTH CHECK
// ============================================================================

app.get('/', (req, res) => {
    res.send('Voxa AI Backend is running securely with sessionless OAuth.');
});

app.get('/health', (req, res) => {
    res.status(200).json({ status: 'ok', uptime: Math.round(process.uptime()) });
});

// ============================================================================
// 🛡️ OMNI-AUDIT FIX: [SEC-ERR-01] Global Error Boundary
// ============================================================================

app.use((err, req, res, next) => {
    console.error('🚨 [EXPRESS] Unhandled Error:', err.message);
    if (err.message === 'Not allowed by CORS') {
        return res.status(403).json({ error: true, message: 'Not allowed by CORS' });
    }
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
        return res.status(400).json({ error: true, message: 'Malformed JSON payload' });
    }
    res.status(500).json({ error: true, message: 'Internal Server Error' });
});

// ============================================================================
// 🚀 SERVER BOOT
// ============================================================================

const PORT = Number(process.env.PORT) || 5000;

server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Voxa Engine live on port ${PORT}`);
    const emailStatus = getEmailProviderStatus();
    console.log(
        emailStatus.configured
            ? `📧 [Email] Provider: ${emailStatus.label} (from: ${emailStatus.from})`
            : `⚠️ [Email] No email provider configured — running in ${emailStatus.label} mode`
    );
    const ttsStatus = getTtsProviderStatus();
    console.log(`🔊 [TTS] Primary: ${ttsStatus.label} | Fallback: ${ttsStatus.fallback}`);
    warmUpEmbeddings();
});