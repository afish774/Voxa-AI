const trimVal = (v, fallback = '') => (typeof v === 'string' && v.trim() ? v.trim() : fallback);

const EXPLICIT_HANGUP_PHRASE_RE = /\b(goodbye|bye\s+voxa|see\s+ya|see\s+you\s+later|good\s+night|end\s+(?:the\s+)?(?:conversation|voice\s+call|call|chat)|hang\s+up|close\s+(?:the\s+)?chat|stop\s+listening|stop\s+the\s+mic|turn\s+off\s+(?:the\s+)?mic|we(?:'re|\s+are)\s+done|that'?s\s+all\s+for\s+now)\b/i;
const STANDALONE_HANGUP_RE = /^(?:okay|ok|alright|hey\s+voxa|voxa)?[\s,]*(?:bye|goodbye|stop|exit|quit|done|end)[\s.!?]*$/i;

export function isExplicitHangupPhrase(text = '') {
    const clean = trimVal(text);
    if (!clean) return false;
    return EXPLICIT_HANGUP_PHRASE_RE.test(clean) || STANDALONE_HANGUP_RE.test(clean);
}

export function getFollowUpSuggestions({ card, prompt, response } = {}) {
    const cleanResp = trimVal(response);
    if (!cleanResp || cleanResp.length < 12) return [];
    if (card?.error) return [];
    if (/sorry|couldn't|failed|unable|connection disruption|please try again/i.test(cleanResp) && !card) {
        return ['Try again', 'Search the web instead'];
    }

    const type = trimVal(card?.type).toLowerCase();

    switch (type) {
        case 'weather': {
            const loc = trimVal(card.location, 'here');
            return [
                `7-day forecast for ${loc}`,
                `What should I wear in ${loc}?`,
                'Check weather in another city',
            ];
        }
        case 'forecast': {
            const loc = trimVal(card.location, 'here');
            return [
                `Current weather in ${loc}`,
                `Will it rain tomorrow in ${loc}?`,
                'Best day to go out this week?',
            ];
        }
        case 'currency': {
            const from = trimVal(card.from, 'USD');
            const to = trimVal(card.to, 'INR');
            return [
                `Convert 100 ${from} to ${to}`,
                `Convert 1000 ${from} to ${to}`,
                `Convert 100 ${to} to ${from}`,
            ];
        }
        case 'nasa':
        case 'apod': {
            const sub = trimVal(card.type).toLowerCase();
            if (sub === 'mars') {
                return [
                    'NASA Astronomy Picture of the Day',
                    'Near-Earth asteroids today',
                    'Tell me about Mars rovers',
                ];
            }
            return [
                'Show Mars rover photos',
                'Near-Earth asteroids today',
                'Explain this space image simply',
            ];
        }
        case 'news':
            return [
                'Top tech news today',
                'Latest sports headlines',
                'Summarize the top story',
            ];
        case 'stock': {
            const sym = trimVal(card.symbol, 'this stock');
            return [
                `Latest news about ${sym}`,
                'Check Bitcoin price',
                `Explain ${sym} performance simply`,
            ];
        }
        case 'crypto': {
            const coin = trimVal(card.coin, 'Bitcoin');
            const alt = /bitcoin|btc/i.test(coin) ? 'Ethereum' : 'Bitcoin';
            return [
                `Check ${alt} price`,
                `Latest news on ${coin}`,
                'Convert 100 USD to INR',
            ];
        }
        case 'image': {
            const basePrompt = trimVal(card.prompt || prompt, 'that scene');
            const shortPrompt = basePrompt.length > 42 ? `${basePrompt.slice(0, 42).trim()}...` : basePrompt;
            return [
                `Generate "${shortPrompt}" in cinematic style`,
                `Generate "${shortPrompt}" in anime style`,
                `Generate "${shortPrompt}" in watercolor style`,
            ];
        }
        case 'recipe': {
            const name = trimVal(card.name, 'this dish');
            return [
                `Quick summary of ${name} steps`,
                `Healthier ingredient swaps for ${name}`,
                'Suggest another quick recipe',
            ];
        }
        case 'movie': {
            const title = trimVal(card.title, 'this movie');
            return [
                `Movies similar to ${title}`,
                `Main cast of ${title}`,
                'Recommend a top-rated movie',
            ];
        }
        case 'fitness':
            return [
                'Show my weekly fitness summary',
                'Calories in 2 boiled eggs',
                'Suggest a 10-minute workout',
            ];
        case 'finance':
            return [
                'Show my monthly finance summary',
                'Tips to reduce daily expenses',
                'Show my weekly finance summary',
            ];
        case 'translate':
            return [
                'Translate that into Hindi',
                'Translate that into Malayalam',
                'Say that more formally',
            ];
        case 'sports':
            return [
                'Latest sports news today',
                'Upcoming cricket matches',
                'Explain the current standings',
            ];
        case 'music':
            return [
                'Find lyrics for this song',
                'More songs by this artist',
                'Recommend similar music',
            ];
        case 'places':
            return [
                'Find cafes nearby',
                'What is the weather here?',
                'Check traffic or directions',
            ];
        case 'medicine':
            return [
                'Common side effects?',
                'Any major drug interactions?',
                'Explain dosage simply',
            ];
        case 'system_action':
            return [];
        default: {
            if (/good morning|good afternoon|good evening|how can i help/i.test(cleanResp)) {
                return [];
            }
            return [
                'Explain that simpler',
                'Give me 3 key takeaways',
                'Tell me more',
            ];
        }
    }
}
