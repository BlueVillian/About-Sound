// 업로드 비밀번호로 GitHub 토큰을 암호화/복호화한다.
// 암호문(data/upload-key.json)은 공개 저장소에 올라가므로, 비밀번호가 곧 열쇠다.
// PBKDF2-SHA256(반복 횟수가 커서 추측 공격이 느림) → AES-GCM(틀린 비밀번호면 복호화 자체가 실패).

export const KEY_FILE = 'data/upload-key.json';
const ITER = 600000;

const enc = new TextEncoder();
const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function deriveKey(password, salt, iter) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/** 토큰을 비밀번호로 잠근 상자(JSON 객체)를 만든다. */
export async function sealToken(token, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt, ITER);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(token));
  return { v: 1, kdf: 'PBKDF2-SHA256', iter: ITER, salt: toB64(salt), iv: toB64(iv), ct: toB64(ct) };
}

/** 상자를 연다. 비밀번호가 틀리면 null. */
export async function openToken(box, password) {
  try {
    const key = await deriveKey(password, fromB64(box.salt), box.iter);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(box.iv) }, key, fromB64(box.ct));
    return new TextDecoder().decode(pt);
  } catch {
    return null;
  }
}
