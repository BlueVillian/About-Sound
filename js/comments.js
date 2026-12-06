import { CONFIG } from './config.js';

export const commentsEnabled = () => Boolean(CONFIG.supabase?.url && CONFIG.supabase?.anonKey);

const endpoint = () => `${CONFIG.supabase.url.replace(/\/+$/, '')}/rest/v1/comments`;

function headers(extra = {}) {
  const key = CONFIG.supabase.anonKey;
  const h = { apikey: key, 'Content-Type': 'application/json', ...extra };
  // 예전 형식(JWT) anon 키는 Authorization 헤더도 함께 보내야 한다.
  if (!key.startsWith('sb_')) h.Authorization = `Bearer ${key}`;
  return h;
}

async function check(r) {
  if (r.ok) return r;
  const data = await r.json().catch(() => ({}));
  throw new Error(data.message || `요청 실패 (${r.status})`);
}

export async function listComments(trackId) {
  const q = `select=id,name,body,created_at&track_id=eq.${encodeURIComponent(trackId)}&order=created_at.desc&limit=200`;
  const r = await check(await fetch(`${endpoint()}?${q}`, { headers: headers() }));
  return r.json();
}

export async function addComment(trackId, name, body) {
  const r = await check(
    await fetch(endpoint(), {
      method: 'POST',
      headers: headers({ Prefer: 'return=representation' }),
      body: JSON.stringify({ track_id: trackId, name, body }),
    }),
  );
  const [row] = await r.json();
  return row;
}
