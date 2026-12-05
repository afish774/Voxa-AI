import nodemailer from 'nodemailer';

let cachedTransporter = null;
let cachedConfigKey = '';

const escapeHtml = (str = '') =>
    String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

const formatCodeDisplay = (code = '') => {
    const clean = String(code).trim();
    return clean.length === 6 ? `${clean.slice(0, 3)} ${clean.slice(3)}` : clean;
};

const EMAIL_TIMEOUT_MS = 12000;

export function getEmailProviderStatus() {
    if (process.env.BREVO_API_KEY?.trim()) {
        return { configured: true, provider: 'brevo', label: 'Brevo HTTPS API', from: getFromAddress('brevo') };
    }
    if (process.env.RESEND_API_KEY?.trim()) {
        return { configured: true, provider: 'resend', label: 'Resend HTTPS API', from: getFromAddress('resend') };
    }
    if (process.env.SMTP_HOST?.trim() && process.env.SMTP_USER?.trim() && process.env.SMTP_PASS) {
        return {
            configured: true,
            provider: 'smtp',
            label: `SMTP (${process.env.SMTP_HOST.trim()})`,
            from: getFromAddress('smtp'),
        };
    }
    if (process.env.GMAIL_USER?.trim() && process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, '')) {
        return {
            configured: true,
            provider: 'gmail',
            label: `Gmail SMTP (${process.env.GMAIL_USER.trim()})`,
            from: getFromAddress('gmail'),
        };
    }
    return {
        configured: false,
        provider: 'dev-preview',
        label: process.env.NODE_ENV === 'production' ? 'Not configured' : 'Dev Console Preview',
        from: getFromAddress('dev-preview'),
    };
}

export function isEmailConfigured() {
    return getEmailProviderStatus().configured;
}

function getTransporter() {
    const status = getEmailProviderStatus();
    if (status.provider !== 'smtp' && status.provider !== 'gmail') return null;

    const smtpHost = process.env.SMTP_HOST?.trim();
    const smtpPort = Number(process.env.SMTP_PORT) || 587;
    const smtpUser = process.env.SMTP_USER?.trim();
    const smtpPass = process.env.SMTP_PASS;
    const gmailUser = process.env.GMAIL_USER?.trim();
    const gmailPass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, '');

    const nextKey = status.provider === 'smtp'
        ? `smtp:${smtpHost}:${smtpPort}:${smtpUser}`
        : `gmail:${gmailUser}:${gmailPass?.length || 0}`;

    if (cachedTransporter && cachedConfigKey === nextKey) {
        return cachedTransporter;
    }

    const timeouts = {
        connectionTimeout: EMAIL_TIMEOUT_MS,
        greetingTimeout: EMAIL_TIMEOUT_MS,
        socketTimeout: 15000,
    };

    if (status.provider === 'smtp') {
        cachedTransporter = nodemailer.createTransport({
            host: smtpHost,
            port: smtpPort,
            secure: smtpPort === 465,
            auth: { user: smtpUser, pass: smtpPass },
            ...timeouts,
        });
    } else {
        cachedTransporter = nodemailer.createTransport({
            service: 'gmail',
            auth: { user: gmailUser, pass: gmailPass },
            ...timeouts,
        });
    }

    cachedConfigKey = nextKey;
    return cachedTransporter;
}

function getFromAddress(provider) {
    if (process.env.EMAIL_FROM?.trim()) return process.env.EMAIL_FROM.trim();
    const fallbackUser = process.env.SMTP_USER?.trim() || process.env.GMAIL_USER?.trim();
    if (fallbackUser) return `Voxa AI <${fallbackUser}>`;
    if (provider === 'resend') return 'Voxa AI <onboarding@resend.dev>';
    return 'Voxa AI <no-reply@voxa.ai>';
}

function parseFromAddress(rawFrom) {
    const clean = String(rawFrom || '').trim();
    const match = clean.match(/^(?:"?([^"]*?)"?\s*)?<([^>]+)>$/);
    if (match) {
        return {
            name: (match[1] || '').trim() || 'Voxa AI',
            email: match[2].trim(),
        };
    }
    return {
        name: 'Voxa AI',
        email: clean || 'no-reply@voxa.ai',
    };
}

async function sendViaBrevo({ to, subject, text, html, from }) {
    const apiKey = process.env.BREVO_API_KEY?.trim();
    const sender = parseFromAddress(from);
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
            accept: 'application/json',
            'content-type': 'application/json',
            'api-key': apiKey,
        },
        body: JSON.stringify({
            sender,
            to: [{ email: to }],
            subject,
            htmlContent: html,
            textContent: text,
        }),
        signal: AbortSignal.timeout(EMAIL_TIMEOUT_MS),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        throw new Error(`Brevo API error (${res.status}): ${data.message || res.statusText}`);
    }
    return { delivered: true, provider: 'brevo', messageId: data.messageId || null };
}

async function sendViaResend({ to, subject, text, html, from }) {
    const apiKey = process.env.RESEND_API_KEY?.trim();
    const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            from,
            to: [to],
            subject,
            html,
            text,
        }),
        signal: AbortSignal.timeout(EMAIL_TIMEOUT_MS),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        throw new Error(`Resend API error (${res.status}): ${data.message || res.statusText}`);
    }
    return { delivered: true, provider: 'resend', messageId: data.id || null };
}

function buildEmailHtml({ name, badge, heading, intro, code, buttonLabel, actionUrl, expiryText, footerNote }) {
    const safeName = escapeHtml(name || 'there');
    const safeHeading = escapeHtml(heading);
    const safeIntro = escapeHtml(intro);
    const safeBadge = escapeHtml(badge);
    const safeButtonLabel = escapeHtml(buttonLabel);
    const safeExpiry = escapeHtml(expiryText);
    const safeFooter = escapeHtml(footerNote);
    const displayCode = escapeHtml(formatCodeDisplay(code));

    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeHeading}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f8;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Display','Segoe UI',Roboto,sans-serif;color:#09090b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4f4f8;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px;background-color:#ffffff;border:1px solid #e4e4ec;border-radius:24px;overflow:hidden;box-shadow:0 18px 44px -18px rgba(15,23,42,0.12);">
          <tr>
            <td style="padding:32px 32px 20px 32px;background:linear-gradient(135deg,#120d22 0%,#1d1336 100%);color:#ffffff;">
              <div style="font-size:12px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#c4b5fd;margin-bottom:10px;">${safeBadge}</div>
              <h1 style="margin:0;font-size:24px;font-weight:700;letter-spacing:-0.02em;color:#ffffff;">${safeHeading}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px 32px 32px;">
              <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#27272a;">Hi ${safeName},</p>
              <p style="margin:0 0 22px 0;font-size:15px;line-height:1.6;color:#52525b;">${safeIntro}</p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 22px 0;background-color:#f8f7fc;border:1px solid #e9e4f8;border-radius:16px;">
                <tr>
                  <td align="center" style="padding:18px 16px;">
                    <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#71717a;margin-bottom:8px;">6-Digit Security Code</div>
                    <div style="font-size:32px;font-weight:800;letter-spacing:0.18em;color:#09090b;font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;">${displayCode}</div>
                  </td>
                </tr>
              </table>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 22px 0;">
                <tr>
                  <td align="center">
                    <a href="${actionUrl}" style="display:inline-block;padding:14px 28px;border-radius:999px;background:linear-gradient(135deg,#7c3aed 0%,#db2777 100%);color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;">${safeButtonLabel}</a>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 12px 0;font-size:13px;line-height:1.6;color:#71717a;">${safeExpiry}</p>
              <p style="margin:0 0 18px 0;font-size:12px;line-height:1.5;color:#a1a1aa;word-break:break-all;">If the button doesn't work, open this link in your browser:<br />${escapeHtml(actionUrl)}</p>
              <div style="border-top:1px solid #f4f4f5;padding-top:16px;font-size:12px;line-height:1.5;color:#a1a1aa;">${safeFooter}</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function deliverMail({ to, subject, text, html, previewMeta }) {
    const status = getEmailProviderStatus();

    if (status.provider === 'brevo') {
        return sendViaBrevo({ to, subject, text, html, from: status.from });
    }
    if (status.provider === 'resend') {
        return sendViaResend({ to, subject, text, html, from: status.from });
    }

    const transporter = getTransporter();
    if (!transporter) {
        if (process.env.NODE_ENV === 'production') {
            throw new Error('Email service is not configured on the server.');
        }
        console.log('\n══════════════════════════════════════════════════════════════');
        console.log(`📧 [DEV EMAIL PREVIEW] ${previewMeta.label}`);
        console.log(`   To   : ${to}`);
        console.log(`   Code : ${previewMeta.code}`);
        console.log(`   Link : ${previewMeta.url}`);
        console.log('══════════════════════════════════════════════════════════════\n');
        return { delivered: false, devPreview: true, provider: 'dev-preview' };
    }

    const info = await transporter.sendMail({
        from: status.from,
        to,
        subject,
        text,
        html,
    });
    return { delivered: true, provider: status.provider, messageId: info.messageId };
}

export async function sendVerificationEmail({ to, name, code, verifyUrl }) {
    const formatted = formatCodeDisplay(code);
    const subject = 'Verify your Voxa AI email address';
    const text = [
        `Hi ${name || 'there'},`,
        '',
        'Welcome to Voxa AI! Verify your email address to activate your account.',
        '',
        `Your 6-digit verification code: ${formatted}`,
        `Or click this link to verify instantly: ${verifyUrl}`,
        '',
        'This code and link expire in 24 hours.',
        "If you didn't create a Voxa AI account, you can safely ignore this email.",
    ].join('\n');

    const html = buildEmailHtml({
        name,
        badge: 'Voxa AI · Email Verification',
        heading: 'Verify your email address',
        intro: 'Use the 6-digit security code below or tap the button to confirm your email and unlock your Voxa workspace.',
        code,
        buttonLabel: 'Verify Email Address',
        actionUrl: verifyUrl,
        expiryText: 'This verification code and link remain valid for 24 hours.',
        footerNote: "If you didn't create a Voxa AI account, you can safely ignore this email.",
    });

    return deliverMail({
        to,
        subject,
        text,
        html,
        previewMeta: { label: 'EMAIL VERIFICATION', code, url: verifyUrl },
    });
}

export async function sendPasswordResetEmail({ to, name, code, resetUrl }) {
    const formatted = formatCodeDisplay(code);
    const subject = 'Reset your Voxa AI password';
    const text = [
        `Hi ${name || 'there'},`,
        '',
        'We received a request to reset the password for your Voxa AI account.',
        '',
        `Your 6-digit reset code: ${formatted}`,
        `Or click this link to choose a new password: ${resetUrl}`,
        '',
        'This code and link expire in 15 minutes.',
        "If you didn't request a password reset, you can safely ignore this email.",
    ].join('\n');

    const html = buildEmailHtml({
        name,
        badge: 'Voxa AI · Security Alert',
        heading: 'Reset your password',
        intro: 'Enter the 6-digit security code below or click the button to choose a new password for your account.',
        code,
        buttonLabel: 'Reset Password',
        actionUrl: resetUrl,
        expiryText: 'For your security, this reset code and link expire in 15 minutes.',
        footerNote: "If you didn't request a password reset, no changes were made and you can safely ignore this email.",
    });

    return deliverMail({
        to,
        subject,
        text,
        html,
        previewMeta: { label: 'PASSWORD RESET', code, url: resetUrl },
    });
}
