import zlib from 'zlib';

const MAX_EXTRACTED_CHARS = 14000;

function decodePdfLiteralString(raw) {
    return raw
        .replace(/\\n/g, '\n')
        .replace(/\\r/g, '\r')
        .replace(/\\t/g, '\t')
        .replace(/\\([()\\])/g, '$1')
        .replace(/\\([0-7]{1,3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)));
}

function extractTextTokensFromStream(streamText) {
    const pieces = [];
    // Extract literal strings inside TJ arrays: [(Hello) -20 ( world)] TJ
    const tjArrayRe = /\[([^\]]{1,4000})\]\s*TJ/g;
    let m;
    while ((m = tjArrayRe.exec(streamText)) !== null) {
        const inner = m[1];
        const strRe = /\(([^)\\]*(?:\\.[^)\\]*)*)\)/g;
        let sm;
        let line = '';
        while ((sm = strRe.exec(inner)) !== null) {
            line += decodePdfLiteralString(sm[1]);
        }
        if (line.trim()) pieces.push(line);
    }

    // Extract single literal strings: (Hello world) Tj
    const tjSingleRe = /\(([^)\\]*(?:\\.[^)\\]*)*)\)\s*(?:Tj|'|")/g;
    while ((m = tjSingleRe.exec(streamText)) !== null) {
        const decoded = decodePdfLiteralString(m[1]);
        if (decoded.trim()) pieces.push(decoded);
    }

    return pieces.join(' ');
}

export function extractTextFromPdfBuffer(buffer) {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) return '';
    const rawLatin = buffer.toString('latin1');
    const extractedParts = [];

    // Locate PDF stream blocks and inflate FlateDecode payloads when compressed
    const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
    let match;
    while ((match = streamRe.exec(rawLatin)) !== null) {
        const chunkStr = match[1];
        const chunkBuf = Buffer.from(chunkStr, 'latin1');
        let decodedStream = null;
        try {
            decodedStream = zlib.inflateSync(chunkBuf).toString('latin1');
        } catch {
            try {
                decodedStream = zlib.inflateRawSync(chunkBuf).toString('latin1');
            } catch {
                decodedStream = chunkStr;
            }
        }
        const text = extractTextTokensFromStream(decodedStream);
        if (text.trim()) extractedParts.push(text.trim());
        if (extractedParts.join('\n').length >= MAX_EXTRACTED_CHARS) break;
    }

    // Fallback for uncompressed PDFs without stream delimiters
    if (extractedParts.length === 0) {
        const fallback = extractTextTokensFromStream(rawLatin);
        if (fallback.trim()) extractedParts.push(fallback.trim());
    }

    return extractedParts
        .join('\n')
        .replace(/[^\x20-\x7E\n\t\u00A0-\u024F\u0900-\u0D7F]/g, ' ')
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
        .slice(0, MAX_EXTRACTED_CHARS);
}

export function extractDocumentText({ fileName = 'document.txt', mimeType = '', buffer }) {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) return '';
    const isPdf = /pdf/i.test(mimeType) || /\.pdf$/i.test(fileName) || buffer.subarray(0, 5).toString('ascii') === '%PDF-';
    if (isPdf) {
        return extractTextFromPdfBuffer(buffer);
    }
    return buffer
        .toString('utf8')
        .replace(/\u0000/g, '')
        .trim()
        .slice(0, MAX_EXTRACTED_CHARS);
}
