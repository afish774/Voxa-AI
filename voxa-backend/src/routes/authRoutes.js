import express from 'express';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import passport from 'passport';
import rateLimit from 'express-rate-limit';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import { Strategy as GitHubStrategy } from 'passport-github2';
import { Strategy as FacebookStrategy } from 'passport-facebook';
import User from '../models/User.js';
import dotenv from 'dotenv';
import { safeSerializeError } from '../utils/errorSerializer.js';
import { sendVerificationEmail, sendPasswordResetEmail } from '../services/emailService.js';

dotenv.config();
const router = express.Router();

// ═══════════════════════════════════════════════════════════════════════════════
// 🛡️ TITANIUM AUTH — Backend (authRoutes.js)
// ═══════════════════════════════════════════════════════════════════════════════

// 🌟 SPRINT 2 FIX: Externalize hardcoded URLs to environment variables.
// Add CLIENT_URL and BACKEND_URL to your .env / Hugging Face Spaces Secrets.
const CLIENT_URL = (process.env.CLIENT_URL || 'https://voxa-ai-chi.vercel.app').replace(/\/+$/, '');
const BACKEND_URL = (
    process.env.BACKEND_URL
    || (process.env.SPACE_HOST ? `https://${process.env.SPACE_HOST}` : 'https://voxa-ai-zh5o.onrender.com')
).replace(/\/+$/, '');

// 🛠️ SURGICAL FIX: [V-02] Fail hard at boot if JWT_SECRET is missing
if (!process.env.JWT_SECRET) {
    console.error('🚨 FATAL: JWT_SECRET environment variable is not set. Server cannot start securely.');
    process.exit(1);
}

const generateToken = (id) => jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: '30d' });

const VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TTL_MS = 15 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

const sha256 = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');

const timingSafeHashMatch = (candidateRaw, storedHash) => {
    if (!candidateRaw || !storedHash || typeof candidateRaw !== 'string' || typeof storedHash !== 'string') {
        return false;
    }
    const candidateHash = sha256(candidateRaw);
    const bufA = Buffer.from(candidateHash, 'utf8');
    const bufB = Buffer.from(storedHash, 'utf8');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
};

const issueCodeAndToken = () => {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const rawCode = crypto.randomInt(100000, 1000000).toString();
    return {
        rawToken,
        rawCode,
        tokenHash: sha256(rawToken),
        codeHash: sha256(rawCode),
    };
};

const validateEmailOnly = (emailRaw) => {
    if (typeof emailRaw !== 'string' || !/^\S+@\S+\.\S+$/.test(emailRaw.trim()) || emailRaw.length > 255) {
        return { valid: false, message: 'Invalid or missing email' };
    }
    return { valid: true, email: emailRaw.toLowerCase().trim() };
};

const validatePasswordOnly = (passwordRaw) => {
    // 72 bytes is the absolute maximum for Bcrypt. Anything larger is an attempted DoS.
    if (typeof passwordRaw !== 'string' || passwordRaw.length < 6 || passwordRaw.length > 72) {
        return { valid: false, message: 'Password must be between 6 and 72 characters' };
    }
    return { valid: true, password: passwordRaw };
};

const normalizeOtpCode = (codeRaw) => {
    if (typeof codeRaw !== 'string' && typeof codeRaw !== 'number') return '';
    return String(codeRaw).replace(/\s+/g, '');
};

const authStrictLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Too many authentication attempts. Please try again in 15 minutes.' },
});

const emailSendLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Too many email requests. Please wait a few minutes before trying again.' },
});

// 🛠️ AUDIT FIX: Strict Input Sanitization to prevent NoSQL Injection & Bcrypt DoS
const validateAuthInput = (req, res, isRegister = false) => {
    const body = req.body || {};
    if (isRegister && (typeof body.name !== 'string' || body.name.trim().length === 0 || body.name.trim().length > 100)) {
        return { valid: false, message: 'Invalid or missing name' };
    }
    const emailCheck = validateEmailOnly(body.email);
    if (!emailCheck.valid) return emailCheck;
    const passwordCheck = validatePasswordOnly(body.password);
    if (!passwordCheck.valid) return passwordCheck;
    return {
        valid: true,
        name: isRegister ? body.name.trim() : null,
        email: emailCheck.email,
        password: passwordCheck.password,
    };
};

// ============================================================================
// 🧠 PASSPORT STRATEGY CONFIGURATION
// ============================================================================

if (process.env.GOOGLE_CLIENT_ID) {
    passport.use(new GoogleStrategy({
        clientID: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        callbackURL: process.env.GOOGLE_REDIRECT_URI || `${BACKEND_URL}/api/auth/google/callback`,
        proxy: true,
    }, async (accessToken, refreshToken, profile, done) => {
        try {
            const email = profile.emails?.[0]?.value?.toLowerCase()?.trim();
            if (!email) {
                return done(new Error('Google profile did not provide an email address'), null);
            }
            let user = await User.findOne({ email });
            if (!user) {
                user = await User.create({
                    name: profile.displayName || email.split('@')[0],
                    email,
                    googleId: profile.id,
                    isEmailVerified: true,
                    gmailAccessToken: accessToken,
                    gmailRefreshToken: refreshToken,
                });
            } else {
                user.googleId = profile.id;
                user.isEmailVerified = true;
                user.gmailAccessToken = accessToken;
                if (refreshToken) user.gmailRefreshToken = refreshToken;
                await user.save();
            }
            return done(null, user);
        } catch (error) { return done(error, null); }
    }));
}

if (process.env.GITHUB_CLIENT_ID) {
    passport.use(new GitHubStrategy({
        clientID: process.env.GITHUB_CLIENT_ID,
        clientSecret: process.env.GITHUB_CLIENT_SECRET,
        callbackURL: `${BACKEND_URL}/api/auth/github/callback`,
        proxy: true,
    }, async (accessToken, refreshToken, profile, done) => {
        try {
            const rawEmail = profile.emails?.[0]?.value || (profile.username ? `${profile.username}@github.com` : `${profile.id}@github.com`);
            const email = rawEmail.toLowerCase().trim();
            let user = await User.findOne({ email });
            if (!user) {
                user = await User.create({ name: profile.displayName || profile.username || 'GitHub User', email, githubId: profile.id, isEmailVerified: true });
            } else { user.githubId = profile.id; user.isEmailVerified = true; await user.save(); }
            return done(null, user);
        } catch (error) { return done(error, null); }
    }));
}

if (process.env.FACEBOOK_CLIENT_ID) {
    passport.use(new FacebookStrategy({
        clientID: process.env.FACEBOOK_CLIENT_ID,
        clientSecret: process.env.FACEBOOK_CLIENT_SECRET,
        callbackURL: `${BACKEND_URL}/api/auth/facebook/callback`,
        profileFields: ['id', 'displayName', 'emails'],
        proxy: true,
    }, async (accessToken, refreshToken, profile, done) => {
        try {
            const rawEmail = profile.emails?.[0]?.value || `${profile.id}@facebook.com`;
            const email = rawEmail.toLowerCase().trim();
            let user = await User.findOne({ email });
            if (!user) {
                user = await User.create({ name: profile.displayName || 'Facebook User', email, facebookId: profile.id, isEmailVerified: true });
            } else { user.facebookId = profile.id; user.isEmailVerified = true; await user.save(); }
            return done(null, user);
        } catch (error) { return done(error, null); }
    }));
}

// ============================================================================
// 🚀 OAUTH CALLBACK HANDLER (Sessionless JWT)
// ============================================================================

const processManualLogin = (req, res, next, provider) => {
    passport.authenticate(provider, { session: false }, (err, user, info) => {
        try {
            if (err) {
                console.error(`🚨 ${provider} Auth Error:`, safeSerializeError(err));
                return res.redirect(`${CLIENT_URL}/?error=server_auth_error`);
            }
            if (!user) {
                console.error(`🚨 ${provider} Auth Failed: No user returned.`);
                return res.redirect(`${CLIENT_URL}/?error=user_not_found_or_rejected`);
            }
            const token = generateToken(user._id);
            const userObj = { _id: user._id, name: user.name, email: user.email };
            const userEncoded = encodeURIComponent(Buffer.from(JSON.stringify(userObj)).toString('base64'));

            // 🛠️ AUDIT FIX: Using hash fragment (#) instead of query params (?)
            // prevents the JWT token from being logged in proxy/server access logs.
            return res.redirect(`${CLIENT_URL}/#token=${token}&user=${userEncoded}`);
        } catch (syncError) {
            console.error(`🚨 ${provider} Auth Sync Error:`, safeSerializeError(syncError));
            return res.redirect(`${CLIENT_URL}/?error=internal_server_error`);
        }
    })(req, res, next);
};

// ============================================================================
// 🔗 OAUTH ROUTE DEFINITIONS
// ============================================================================

const requireOAuthConfigured = (envVarName) => (req, res, next) => {
    if (!process.env[envVarName]) {
        return res.redirect(`${CLIENT_URL}/?error=oauth_not_configured`);
    }
    return next();
};

// ── Google ─────────────────────────────────────────────────────────────────────
router.get('/google', requireOAuthConfigured('GOOGLE_CLIENT_ID'), passport.authenticate('google', {
    scope: [
        'profile',
        'email',
        'https://www.googleapis.com/auth/gmail.send',
        'https://www.googleapis.com/auth/calendar', // 🌟 SPRINT 2
    ],
    accessType: 'offline',
    prompt: 'consent',
    session: false,
}));
router.get('/google/callback', requireOAuthConfigured('GOOGLE_CLIENT_ID'), (req, res, next) => processManualLogin(req, res, next, 'google'));

// ── GitHub ──────────────────────────────────────────────────────────────────────
router.get('/github', requireOAuthConfigured('GITHUB_CLIENT_ID'), passport.authenticate('github', { scope: ['user:email'], session: false }));
router.get('/github/callback', requireOAuthConfigured('GITHUB_CLIENT_ID'), (req, res, next) => processManualLogin(req, res, next, 'github'));

// ── Facebook ────────────────────────────────────────────────────────────────────
router.get('/facebook', requireOAuthConfigured('FACEBOOK_CLIENT_ID'), passport.authenticate('facebook', { scope: ['email'], session: false }));
router.get('/facebook/callback', requireOAuthConfigured('FACEBOOK_CLIENT_ID'), (req, res, next) => processManualLogin(req, res, next, 'facebook'));

// ============================================================================
// 🔒 STANDARD EMAIL/PASSWORD, VERIFICATION & PASSWORD RESET ROUTES
// ============================================================================

const clearVerificationFields = (user) => {
    user.emailVerificationTokenHash = undefined;
    user.emailVerificationCodeHash = undefined;
    user.emailVerificationExpires = undefined;
    user.emailVerificationAttempts = 0;
};

const clearResetFields = (user) => {
    user.passwordResetTokenHash = undefined;
    user.passwordResetCodeHash = undefined;
    user.passwordResetExpires = undefined;
    user.passwordResetAttempts = 0;
};

router.post('/register', authStrictLimiter, async (req, res) => {
    try {
        const input = validateAuthInput(req, res, true);
        if (!input.valid) return res.status(400).json({ message: input.message });

        const existingUser = await User.findOne({ email: input.email });
        if (existingUser && existingUser.isEmailVerified !== false) {
            return res.status(400).json({ message: 'User already exists' });
        }

        const { rawToken, rawCode, tokenHash, codeHash } = issueCodeAndToken();
        const verifyUrl = `${CLIENT_URL}/#verify-email=${encodeURIComponent(rawToken)}&email=${encodeURIComponent(input.email)}`;

        if (existingUser && existingUser.isEmailVerified === false) {
            existingUser.name = input.name;
            existingUser.password = input.password;
            existingUser.emailVerificationTokenHash = tokenHash;
            existingUser.emailVerificationCodeHash = codeHash;
            existingUser.emailVerificationExpires = new Date(Date.now() + VERIFY_TTL_MS);
            existingUser.emailVerificationAttempts = 0;
            existingUser.emailVerificationSentAt = new Date();
            await existingUser.save();

            await sendVerificationEmail({ to: existingUser.email, name: existingUser.name, code: rawCode, verifyUrl });
            return res.status(200).json({
                requiresVerification: true,
                email: existingUser.email,
                message: 'Verification email resent. Enter the 6-digit code or open the link in your inbox.',
            });
        }

        const user = await User.create({
            name: input.name,
            email: input.email,
            password: input.password,
            isEmailVerified: false,
            emailVerificationTokenHash: tokenHash,
            emailVerificationCodeHash: codeHash,
            emailVerificationExpires: new Date(Date.now() + VERIFY_TTL_MS),
            emailVerificationAttempts: 0,
            emailVerificationSentAt: new Date(),
        });

        try {
            await sendVerificationEmail({ to: user.email, name: user.name, code: rawCode, verifyUrl });
        } catch (mailError) {
            await User.deleteOne({ _id: user._id });
            console.error('Verification Email Delivery Failed:', safeSerializeError(mailError));
            return res.status(502).json({ message: 'Could not send verification email. Please check email server settings.' });
        }

        return res.status(201).json({
            requiresVerification: true,
            email: user.email,
            message: 'Account created! Please check your email for your 6-digit verification code or link.',
        });
    } catch (error) {
        console.error('Registration Error:', safeSerializeError(error));
        res.status(500).json({ message: 'Server error' });
    }
});

router.post('/login', authStrictLimiter, async (req, res) => {
    try {
        const input = validateAuthInput(req, res, false);
        if (!input.valid) return res.status(400).json({ message: input.message });

        const user = await User.findOne({ email: input.email });
        if (user && user.password && (await user.matchPassword(input.password))) {
            if (user.isEmailVerified === false) {
                return res.status(403).json({
                    code: 'EMAIL_NOT_VERIFIED',
                    email: user.email,
                    message: 'Please verify your email address before signing in.',
                });
            }
            return res.json({
                _id: user._id,
                name: user.name,
                email: user.email,
                isEmailVerified: true,
                token: generateToken(user._id),
            });
        }
        // Mitigate timing attacks by returning identical response shape
        return res.status(401).json({ message: 'Invalid email or password' });
    } catch (error) {
        console.error('Login Error:', safeSerializeError(error));
        res.status(500).json({ message: 'Server error' });
    }
});

router.post('/verify-email', authStrictLimiter, async (req, res) => {
    try {
        const body = req.body || {};
        const emailCheck = validateEmailOnly(body.email);
        if (!emailCheck.valid) return res.status(400).json({ message: emailCheck.message });

        const rawToken = typeof body.token === 'string' ? body.token.trim() : '';
        const cleanCode = normalizeOtpCode(body.code);

        if (!rawToken && !/^\d{6}$/.test(cleanCode)) {
            return res.status(400).json({ message: 'Please enter a valid 6-digit verification code.' });
        }

        const user = await User.findOne({ email: emailCheck.email }).select(
            '+emailVerificationTokenHash +emailVerificationCodeHash +emailVerificationExpires +emailVerificationAttempts'
        );

        if (!user) {
            return res.status(400).json({ message: 'Invalid verification request.' });
        }
        if (user.isEmailVerified !== false) {
            return res.status(400).json({ message: 'Email is already verified. Please sign in.' });
        }
        if (!user.emailVerificationExpires || user.emailVerificationExpires.getTime() < Date.now()) {
            return res.status(400).json({ message: 'Verification code has expired. Please request a new one.' });
        }
        if ((user.emailVerificationAttempts || 0) >= MAX_OTP_ATTEMPTS) {
            return res.status(429).json({ message: 'Too many incorrect attempts. Please request a new verification code.' });
        }

        const matchedByToken = Boolean(rawToken && timingSafeHashMatch(rawToken, user.emailVerificationTokenHash));
        const matchedByCode = Boolean(/^\d{6}$/.test(cleanCode) && timingSafeHashMatch(cleanCode, user.emailVerificationCodeHash));

        if (!matchedByToken && !matchedByCode) {
            user.emailVerificationAttempts = (user.emailVerificationAttempts || 0) + 1;
            if (user.emailVerificationAttempts >= MAX_OTP_ATTEMPTS) {
                clearVerificationFields(user);
            }
            await user.save();
            return res.status(400).json({ message: 'Invalid verification code or link.' });
        }

        user.isEmailVerified = true;
        clearVerificationFields(user);
        await user.save();

        return res.json({
            verified: true,
            _id: user._id,
            name: user.name,
            email: user.email,
            isEmailVerified: true,
            token: generateToken(user._id),
            message: 'Email verified successfully!',
        });
    } catch (error) {
        console.error('Verify Email Error:', safeSerializeError(error));
        res.status(500).json({ message: 'Server error' });
    }
});

router.post('/resend-verification', emailSendLimiter, async (req, res) => {
    try {
        const emailCheck = validateEmailOnly(req.body?.email);
        if (!emailCheck.valid) return res.status(400).json({ message: emailCheck.message });

        const user = await User.findOne({ email: emailCheck.email }).select('+emailVerificationSentAt');
        if (user && user.isEmailVerified === false) {
            if (user.emailVerificationSentAt) {
                const elapsedMs = Date.now() - user.emailVerificationSentAt.getTime();
                if (elapsedMs < RESEND_COOLDOWN_MS) {
                    const retryAfterSeconds = Math.ceil((RESEND_COOLDOWN_MS - elapsedMs) / 1000);
                    return res.status(429).json({
                        message: `Please wait ${retryAfterSeconds}s before requesting another code.`,
                        retryAfterSeconds,
                    });
                }
            }

            const { rawToken, rawCode, tokenHash, codeHash } = issueCodeAndToken();
            user.emailVerificationTokenHash = tokenHash;
            user.emailVerificationCodeHash = codeHash;
            user.emailVerificationExpires = new Date(Date.now() + VERIFY_TTL_MS);
            user.emailVerificationAttempts = 0;
            user.emailVerificationSentAt = new Date();
            await user.save();

            const verifyUrl = `${CLIENT_URL}/#verify-email=${encodeURIComponent(rawToken)}&email=${encodeURIComponent(user.email)}`;
            await sendVerificationEmail({ to: user.email, name: user.name, code: rawCode, verifyUrl });
        }

        return res.json({
            message: 'If your account requires verification, a fresh 6-digit code and link have been sent.',
        });
    } catch (error) {
        console.error('Resend Verification Error:', safeSerializeError(error));
        res.status(500).json({ message: 'Server error' });
    }
});

router.post('/forgot-password', emailSendLimiter, async (req, res) => {
    try {
        const emailCheck = validateEmailOnly(req.body?.email);
        if (!emailCheck.valid) return res.status(400).json({ message: emailCheck.message });

        const user = await User.findOne({ email: emailCheck.email }).select('+passwordResetSentAt');
        if (user) {
            const withinCooldown = Boolean(
                user.passwordResetSentAt && (Date.now() - user.passwordResetSentAt.getTime()) < RESEND_COOLDOWN_MS
            );
            if (!withinCooldown) {
                const { rawToken, rawCode, tokenHash, codeHash } = issueCodeAndToken();
                user.passwordResetTokenHash = tokenHash;
                user.passwordResetCodeHash = codeHash;
                user.passwordResetExpires = new Date(Date.now() + RESET_TTL_MS);
                user.passwordResetAttempts = 0;
                user.passwordResetSentAt = new Date();
                await user.save();

                const resetUrl = `${CLIENT_URL}/#reset-password=${encodeURIComponent(rawToken)}&email=${encodeURIComponent(user.email)}`;
                await sendPasswordResetEmail({ to: user.email, name: user.name, code: rawCode, resetUrl });
            }
        }

        return res.json({
            message: "If an account exists for that email, we've sent a 6-digit reset code and link.",
        });
    } catch (error) {
        console.error('Forgot Password Error:', safeSerializeError(error));
        res.status(500).json({ message: 'Server error' });
    }
});

router.post('/reset-password', authStrictLimiter, async (req, res) => {
    try {
        const body = req.body || {};
        const emailCheck = validateEmailOnly(body.email);
        if (!emailCheck.valid) return res.status(400).json({ message: emailCheck.message });

        const passwordCheck = validatePasswordOnly(body.password);
        if (!passwordCheck.valid) return res.status(400).json({ message: passwordCheck.message });

        const rawToken = typeof body.token === 'string' ? body.token.trim() : '';
        const cleanCode = normalizeOtpCode(body.code);

        if (!rawToken && !/^\d{6}$/.test(cleanCode)) {
            return res.status(400).json({ message: 'Please enter the 6-digit reset code or use the reset link.' });
        }

        const user = await User.findOne({ email: emailCheck.email }).select(
            '+passwordResetTokenHash +passwordResetCodeHash +passwordResetExpires +passwordResetAttempts'
        );

        if (!user || !user.passwordResetExpires || user.passwordResetExpires.getTime() < Date.now()) {
            return res.status(400).json({ message: 'Reset code or link is invalid or has expired. Please request a new one.' });
        }

        if ((user.passwordResetAttempts || 0) >= MAX_OTP_ATTEMPTS) {
            return res.status(429).json({ message: 'Too many incorrect attempts. Please request a new reset code.' });
        }

        const matchedByToken = Boolean(rawToken && timingSafeHashMatch(rawToken, user.passwordResetTokenHash));
        const matchedByCode = Boolean(/^\d{6}$/.test(cleanCode) && timingSafeHashMatch(cleanCode, user.passwordResetCodeHash));

        if (!matchedByToken && !matchedByCode) {
            user.passwordResetAttempts = (user.passwordResetAttempts || 0) + 1;
            if (user.passwordResetAttempts >= MAX_OTP_ATTEMPTS) {
                clearResetFields(user);
            }
            await user.save();
            return res.status(400).json({ message: 'Invalid reset code or link.' });
        }

        user.password = passwordCheck.password;
        user.isEmailVerified = true;
        clearResetFields(user);
        clearVerificationFields(user);
        await user.save();

        return res.json({
            message: 'Password updated successfully! You can now sign in with your new password.',
        });
    } catch (error) {
        console.error('Reset Password Error:', safeSerializeError(error));
        res.status(500).json({ message: 'Server error' });
    }
});

export default router;