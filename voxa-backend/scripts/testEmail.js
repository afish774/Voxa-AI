import dotenv from 'dotenv';
import { getEmailProviderStatus, sendVerificationEmail } from '../src/services/emailService.js';

dotenv.config();

const recipient = process.argv[2]?.trim() || process.env.TEST_EMAIL?.trim() || process.env.GMAIL_USER?.trim();
const status = getEmailProviderStatus();

console.log('📧 [Email Test] Provider status:', status);

if (!recipient) {
    console.error('❌ Please pass a recipient email: npm run test:email you@example.com');
    process.exit(1);
}

const sampleCode = String(Math.floor(100000 + Math.random() * 900000));
const clientUrl = process.env.CLIENT_URL?.trim() || 'http://localhost:5173';
const verifyUrl = `${clientUrl}/#verify-email=test-token&email=${encodeURIComponent(recipient)}`;

try {
    const result = await sendVerificationEmail({
        to: recipient,
        name: 'Voxa Tester',
        code: sampleCode,
        verifyUrl,
    });
    console.log('✅ [Email Test] Result:', result);
    if (result.devPreview) {
        console.log('ℹ️  Add BREVO_API_KEY, RESEND_API_KEY, SMTP_*, or GMAIL_USER + GMAIL_APP_PASSWORD in .env to deliver real emails.');
    }
} catch (error) {
    console.error('❌ [Email Test] Failed:', error.message);
    if (error.message?.includes('535') || error.message?.includes('BadCredentials')) {
        console.error('ℹ️  Gmail rejected the login. Ensure 2-Step Verification is enabled on the GMAIL_USER account and GMAIL_APP_PASSWORD is a 16-character Google App Password (not your regular Gmail password).');
    }
    process.exit(1);
}
