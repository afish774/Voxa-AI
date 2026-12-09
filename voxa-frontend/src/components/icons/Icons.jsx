// src/components/icons/Icons.jsx
import React, { useId } from 'react';

export const IconUser = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>;
export const IconMail = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>;
export const IconClock = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>;
export const IconTrash = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>;
export const IconImage = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>;

// Pure zero-latency inline SVG recreation of the 3D obsidian squircle + brushed platinum ribbon "V" logo
export const VoxaLogo = ({ size = 28, isDark = true, className = '', style = {} }) => {
    const rawId = useId();
    const p = `vx-${rawId.replace(/:/g, '')}`;
    const dim = typeof size === 'number' ? size : undefined;

    return (
        <svg
            width={dim}
            height={dim}
            viewBox="0 0 120 120"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className={className}
            aria-label="Voxa"
            role="img"
            style={{
                width: size,
                height: size,
                display: 'block',
                flexShrink: 0,
                userSelect: 'none',
                filter: isDark
                    ? 'drop-shadow(0 2px 8px rgba(0, 0, 0, 0.45))'
                    : 'drop-shadow(0 2px 6px rgba(15, 23, 42, 0.2))',
                ...style,
            }}
        >
            <defs>
                {/* Obsidian Squircle Base */}
                <linearGradient id={`${p}-bg`} x1="60" y1="2" x2="60" y2="118" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#1b1d23" />
                    <stop offset="32%" stopColor="#0a0b0f" />
                    <stop offset="100%" stopColor="#030305" />
                </linearGradient>
                {/* Specular Bevel Rim */}
                <linearGradient id={`${p}-rim`} x1="60" y1="2" x2="60" y2="118" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#ffffff" stopOpacity="0.34" />
                    <stop offset="35%" stopColor="#ffffff" stopOpacity="0.06" />
                    <stop offset="100%" stopColor="#ffffff" stopOpacity="0.14" />
                </linearGradient>
                {/* Sapphire-Cyan Underglow */}
                <radialGradient id={`${p}-glow`} cx="60" cy="64" r="38" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#0ea5e9" stopOpacity="0.58" />
                    <stop offset="48%" stopColor="#0369a1" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#0284c7" stopOpacity="0" />
                </radialGradient>
                {/* Left Brushed Pearl-Silver Ribbon */}
                <linearGradient id={`${p}-left`} x1="25" y1="28" x2="54" y2="78" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#ffffff" />
                    <stop offset="42%" stopColor="#ecebe4" />
                    <stop offset="78%" stopColor="#b9b8b0" />
                    <stop offset="100%" stopColor="#6c727a" />
                </linearGradient>
                {/* Inner Fold Shadow + Cyan Reflection */}
                <linearGradient id={`${p}-fold`} x1="42" y1="54" x2="63" y2="79" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#1f2937" />
                    <stop offset="50%" stopColor="#6b7785" />
                    <stop offset="85%" stopColor="#bae6fd" />
                    <stop offset="100%" stopColor="#e0f2fe" />
                </linearGradient>
                {/* Right Outer Bevel Metallic */}
                <linearGradient id={`${p}-right-bevel`} x1="94" y1="28" x2="54" y2="94" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#b0aea5" />
                    <stop offset="38%" stopColor="#e5e4dc" />
                    <stop offset="72%" stopColor="#9c9b93" />
                    <stop offset="100%" stopColor="#565550" />
                </linearGradient>
                {/* Right Main Pearl-White Sweep */}
                <linearGradient id={`${p}-right-face`} x1="88" y1="28" x2="52" y2="94" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#ffffff" />
                    <stop offset="48%" stopColor="#f4f3ec" />
                    <stop offset="82%" stopColor="#d4d3cb" />
                    <stop offset="100%" stopColor="#9e9c94" />
                </linearGradient>
            </defs>

            {/* Apple-Style Obsidian Squircle */}
            <path
                d="M 60 2 C 102 2 118 18 118 60 C 118 102 102 118 60 118 C 18 118 2 102 2 60 C 2 18 18 2 60 2 Z"
                fill={`url(#${p}-bg)`}
                stroke={`url(#${p}-rim)`}
                strokeWidth="1.5"
            />

            {/* Deep Sapphire-Cyan Ambient Aura Behind the Ribbon Fold */}
            <circle cx="60" cy="64" r="38" fill={`url(#${p}-glow)`} />

            {/* Inner Fold Back Ribbon (creates the twisted 3D pocket) */}
            <path
                d="M 52 44 C 57 52 60 62 63 72 L 53 78 C 44 77 42 68 47 59 C 50 54 52 49 52 44 Z"
                fill={`url(#${p}-fold)`}
            />

            {/* Left Sweeping Pearl-Silver Ribbon Arm */}
            <path
                d="M 25 28 L 41 28 C 49 28 54 34 55 43 C 56 51 50 58 46 65 C 43 70 43 76 47 80 C 42 78 39 73 37 66 L 25 28 Z"
                fill={`url(#${p}-left)`}
            />

            {/* Right Sculpted Ribbon Arm — Outer Metallic Bevel */}
            <path
                d="M 95 28 L 76 28 C 68 28 63 34 59 44 L 49 71 C 46 77 44 79 44 79 C 47 88 53 94 61 94 C 70 94 75 86 79 75 L 95 28 Z"
                fill={`url(#${p}-right-bevel)`}
            />

            {/* Right Sculpted Ribbon Arm — Bright Pearl-White Front Face */}
            <path
                d="M 90 29 C 80 30 74 35 70 46 L 60 74 C 56 85 51 90 45 83 C 49 91 55 94 61 94 C 69 94 74 86 78 75 L 90 29 Z"
                fill={`url(#${p}-right-face)`}
            />

            {/* Crisp Luminous Rim Highlight Inside the Bottom Twist */}
            <path
                d="M 46 68 C 44 75 47 81 54 81 C 59 81 62 76 65 68 L 75 41 C 78 33 83 29 91 29"
                stroke="#e0f2fe"
                strokeOpacity="0.72"
                strokeWidth="1.6"
                strokeLinecap="round"
            />
        </svg>
    );
};
