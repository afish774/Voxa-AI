let sharedAudioCtx = null;

function getAudioContext() {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
        sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
        sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
}

function playTwoTone({ f1, f2, duration = 0.12, gainPeak = 0.05 }) {
    try {
        const ctx = getAudioContext();
        if (!ctx) return;
        const now = ctx.currentTime;

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(f1, now);
        osc.frequency.exponentialRampToValueAtTime(f2, now + duration * 0.65);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now);
        osc.stop(now + duration + 0.01);
    } catch {
        // Silently ignore if AudioContext is blocked prior to user interaction
    }
}

export function playListenStartCue() {
    playTwoTone({ f1: 523.25, f2: 659.25, duration: 0.115, gainPeak: 0.055 });
}

export function playReplyReadyCue() {
    playTwoTone({ f1: 440, f2: 587.33, duration: 0.095, gainPeak: 0.04 });
}

export function playCallEndCue() {
    playTwoTone({ f1: 523.25, f2: 392, duration: 0.14, gainPeak: 0.05 });
}

export function playPreCloseWarningCue() {
    playTwoTone({ f1: 440, f2: 415.3, duration: 0.085, gainPeak: 0.03 });
}

export function playReminderAlertCue() {
    playTwoTone({ f1: 587.33, f2: 880, duration: 0.14, gainPeak: 0.065 });
    setTimeout(() => {
        playTwoTone({ f1: 659.25, f2: 987.77, duration: 0.16, gainPeak: 0.065 });
    }, 170);
}
