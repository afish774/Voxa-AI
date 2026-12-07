import React from 'react';
import ReactDOM from 'react-dom/client';
import { VoxaRoot } from './App';
import './index.css';

// ═══════════════════════════════════════════════════════════════════════════════
// 🛡️ TITANIUM AUTH — MODULE-LEVEL SYNCHRONOUS BOOT SEQUENCE
// ═══════════════════════════════════════════════════════════════════════════════

let __bootUser = null;
let __bootError = null;
let __bootAuthIntent = null;

function decodeBase64Utf8(b64) {
  const normalized = b64.replace(/-/g, '+').replace(/_/g, '/');
  const binStr = atob(normalized);
  const bytes = Uint8Array.from(binStr, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

(function titaniumBoot() {
  // ── STAGE 1: Check hash fragment first (primary OAuth / verify / reset format), then query string ──
  const hashStr = window.location.hash && window.location.hash.length > 1
    ? window.location.hash.substring(1)
    : '';
  const hashParams = hashStr ? new URLSearchParams(hashStr) : null;
  const searchParams = new URLSearchParams(window.location.search);

  const urlToken = hashParams?.get('token') || searchParams.get('token');
  const urlUser = hashParams?.get('user') || searchParams.get('user');
  const urlError = hashParams?.get('error') || searchParams.get('error');

  const verifyToken = hashParams?.get('verify-email') || searchParams.get('verify-email');
  const resetToken = hashParams?.get('reset-password') || searchParams.get('reset-password');
  const intentEmail = hashParams?.get('email') || searchParams.get('email') || '';

  if (verifyToken) {
    __bootAuthIntent = { mode: 'verify', token: verifyToken, email: intentEmail };
    try {
      window.history.replaceState({}, document.title, window.location.pathname);
    } catch { /* Edge case: sandboxed iframe */ }
  } else if (resetToken) {
    __bootAuthIntent = { mode: 'reset', token: resetToken, email: intentEmail };
    try {
      window.history.replaceState({}, document.title, window.location.pathname);
    } catch { /* Edge case: sandboxed iframe */ }
  }

  if (urlError) {
    __bootError = urlError.replace(/_/g, ' ');
    try {
      window.history.replaceState({}, document.title, window.location.pathname);
    } catch { /* Edge case: sandboxed iframe */ }
  }

  if (urlToken && urlUser) {
    try {
      const uriDecoded = decodeURIComponent(urlUser);
      const userJson = decodeBase64Utf8(uriDecoded);
      const parsedUser = JSON.parse(userJson);

      if (parsedUser?._id && parsedUser?.name) {
        __bootUser = parsedUser;
        try { localStorage.setItem('voxa_token', urlToken); } catch { /* Private mode */ }
        try { localStorage.setItem('voxa_user', JSON.stringify(parsedUser)); } catch { /* Private mode */ }
      }
    } catch (err) {
      console.error('🛡️ Titanium Boot: OAuth payload decode failed:', err);
    }

    try {
      window.history.replaceState({}, document.title, window.location.pathname);
    } catch { /* Edge case: sandboxed iframe */ }
  }

  // ── STAGE 5: If no OAuth redirect, try restoring from localStorage ──
  if (!__bootUser) {
    try {
      const savedUser = localStorage.getItem('voxa_user');
      const savedToken = localStorage.getItem('voxa_token');
      if (savedUser && savedToken) {
        __bootUser = JSON.parse(savedUser);
      }
    } catch (err) {
      console.warn('🛡️ Titanium Boot: localStorage restore failed (non-fatal):', err);
    }
  }
})();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <VoxaRoot initialUser={__bootUser} initialError={__bootError} initialAuthIntent={__bootAuthIntent} />
  </React.StrictMode>
);

// Silent backend pre-warm on initial page load (wakes Render cold starts before user speaks)
(function prewarmBackend() {
  try {
    const apiBase = (import.meta.env.VITE_API_URL || 'https://voxa-ai-zh5o.onrender.com').replace(/\/+$/, '');
    fetch(`${apiBase}/health`, { method: 'GET', cache: 'no-store', keepalive: true }).catch(() => {});
  } catch { /* ignore */ }
})();

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}