import crypto from "node:crypto";

// Easy-to-read characters (no 0/O or 1/I/L to avoid confusion)
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateExamCode(length = 6) {
    let code = "";
    const bytes = crypto.randomBytes(length);
    for (let i = 0; i < length; i++) {
        code += ALPHABET[bytes[i] % ALPHABET.length];
    }
    return code;
}
