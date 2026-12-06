const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export function fmtTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  sec = Math.floor(sec);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = String(sec % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

export function hue(str) {
  let h = 0;
  for (const c of String(str)) h = (h * 31 + c.codePointAt(0)) >>> 0;
  return h % 360;
}

export const initial = (s) => ([...String(s ?? '').trim()][0] ?? '?');

/** 이미지가 있으면 <img>, 없으면 이름 첫 글자로 만든 그라데이션 커버 */
export function coverHTML(item, cls = '') {
  const src = item?.cover ?? item?.image;
  if (src) return `<img class="cover ${cls}" src="${esc(src)}" alt="" loading="lazy">`;
  const label = item?.title ?? item?.name ?? '?';
  return `<div class="cover cover-fallback ${cls}" style="--h:${hue(item?.id ?? label)}" aria-hidden="true">${esc(initial(label))}</div>`;
}

export function timeAgo(iso) {
  const d = new Date(iso);
  const s = (Date.now() - d.getTime()) / 1000;
  if (s < 60) return '방금 전';
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}일 전`;
  return d.toLocaleDateString('ko-KR');
}
