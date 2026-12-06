import { CONFIG } from './config.js';

export const supabaseEnabled = () => Boolean(CONFIG.supabase?.url && CONFIG.supabase?.anonKey);
export const commentsEnabled = supabaseEnabled;

const endpoint = (table) => `${CONFIG.supabase.url.replace(/\/+$/, '')}/rest/v1/${table}`;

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
  const r = await check(await fetch(`${endpoint('comments')}?${q}`, { headers: headers() }));
  return r.json();
}

export async function addComment(trackId, name, body) {
  const r = await check(
    await fetch(endpoint('comments'), {
      method: 'POST',
      headers: headers({ Prefer: 'return=representation' }),
      body: JSON.stringify({ track_id: trackId, name, body }),
    }),
  );
  const [row] = await r.json();
  return row;
}

/** 신청서 제출. 신청 내용은 공개 조회가 막혀 있으므로 응답 본문을 받지 않는다. */
export async function submitRequest(data) {
  await check(
    await fetch(endpoint('requests'), {
      method: 'POST',
      headers: headers({ Prefer: 'return=minimal' }),
      body: JSON.stringify(data),
    }),
  );
}
