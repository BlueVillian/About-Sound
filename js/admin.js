import { CONFIG } from './config.js';
import { esc, fmtTime, coverHTML, isEmail } from './util.js';
import { KEY_FILE, sealToken, openToken } from './keybox.js';

const $ = (s) => document.querySelector(s);
const STORE_KEY = 'club-admin';
const MAX_BYTES = 95 * 1024 * 1024; // GitHub 파일 하나의 한도는 100MB
const TRACKS = 'data/tracks.json';
const ARTISTS = 'data/artists.json';

let conn = null; // { owner, repo, branch, token, via: 'password' | 'token' }
let tracks = [];
let artists = [];
let editingTrack = null;
let editingArtist = null;
let pendingDuration = null;

/* ---------------- 공통 ---------------- */

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3500);
}

function setStatus(el, msg, kind = '') {
  el.textContent = msg;
  el.className = `status ${kind}`;
}

const newId = (prefix) => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const stamp = () => Date.now().toString(36);
const extOf = (name, fallback) => (/\.([a-z0-9]{1,5})$/i.exec(name)?.[1] ?? fallback).toLowerCase();
const today = () => new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD (로컬 시간)

function blobToB64(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result).split(',')[1] ?? '');
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(blob);
  });
}
function b64ToText(b64) {
  const bin = atob(b64.replace(/\s/g, ''));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

function readDuration(file) {
  return new Promise((resolve) => {
    const a = new Audio();
    const url = URL.createObjectURL(file);
    const done = (v) => {
      URL.revokeObjectURL(url);
      resolve(v);
    };
    a.preload = 'metadata';
    a.onloadedmetadata = () => done(Number.isFinite(a.duration) ? Math.round(a.duration) : null);
    a.onerror = () => done(null);
    a.src = url;
  });
}

/** 큰 이미지는 저장소 용량을 아끼려고 긴 변 기준 maxSize 로 줄여 JPEG 로 저장한다. */
async function prepareImage(file, maxSize = 1000) {
  if (!/^image\/(jpeg|png|webp|bmp)$/.test(file.type)) return { blob: file, ext: extOf(file.name, 'png') };
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, maxSize / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.88));
    if (blob && blob.size < file.size) return { blob, ext: 'jpg' };
  } catch {
    /* 변환에 실패하면 원본을 그대로 올린다 */
  }
  return { blob: file, ext: extOf(file.name, 'jpg') };
}

/* ---------------- GitHub API ---------------- */

async function gh(path, { method = 'GET', body } = {}) {
  const r = await fetch(`https://api.github.com${path}`, {
    method,
    cache: 'no-store',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${conn.token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) {
    const data = await r.json().catch(() => ({}));
    const err = new Error(data.message || r.statusText || `HTTP ${r.status}`);
    err.status = r.status;
    throw err;
  }
  return r.status === 204 ? null : r.json();
}

const repoPath = () => `/repos/${encodeURIComponent(conn.owner)}/${encodeURIComponent(conn.repo)}`;
const encPath = (p) => p.split('/').map(encodeURIComponent).join('/');
const refQuery = () => `?ref=${encodeURIComponent(conn.branch)}`;

async function readJson(path, fallback) {
  try {
    const f = await gh(`${repoPath()}/contents/${encPath(path)}${refQuery()}`);
    return JSON.parse(b64ToText(f.content));
  } catch (e) {
    if (e.status === 404) return fallback;
    throw e;
  }
}

async function exists(path) {
  try {
    await gh(`${repoPath()}/contents/${encPath(path)}${refQuery()}`);
    return true;
  } catch (e) {
    if (e.status === 404) return false;
    throw e;
  }
}

/**
 * 여러 파일 추가/삭제를 커밋 하나로 묶어서 올린다.
 * changes: [{ path, blob, label } | { path, delete: true }]
 */
async function commit(changes, message, onStep = () => {}) {
  const deletions = [];
  for (const c of changes.filter((c) => c.delete && c.path)) {
    if (await exists(c.path)) deletions.push(c);
  }
  const ref = await gh(`${repoPath()}/git/ref/heads/${encPath(conn.branch)}`);
  const base = await gh(`${repoPath()}/git/commits/${ref.object.sha}`);
  const tree = deletions.map((c) => ({ path: c.path, mode: '100644', type: 'blob', sha: null }));
  for (const c of changes.filter((c) => !c.delete)) {
    onStep(`${c.label ?? c.path} 올리는 중…`);
    const blob = await gh(`${repoPath()}/git/blobs`, {
      method: 'POST',
      body: { content: await blobToB64(c.blob), encoding: 'base64' },
    });
    tree.push({ path: c.path, mode: '100644', type: 'blob', sha: blob.sha });
  }
  onStep('커밋 만드는 중…');
  const newTree = await gh(`${repoPath()}/git/trees`, { method: 'POST', body: { base_tree: base.tree.sha, tree } });
  const newCommit = await gh(`${repoPath()}/git/commits`, {
    method: 'POST',
    body: { message, tree: newTree.sha, parents: [ref.object.sha] },
  });
  try {
    await gh(`${repoPath()}/git/refs/heads/${encPath(conn.branch)}`, { method: 'PATCH', body: { sha: newCommit.sha } });
  } catch (e) {
    if (e.status === 422) throw new Error('그 사이에 저장소가 바뀌었습니다. 새로고침한 뒤 다시 시도해 주세요.');
    throw e;
  }
}

const jsonChange = (path, data, label) => ({
  path,
  blob: new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' }),
  label,
});

/* ---------------- 연결 ---------------- */

async function connect(c, remember) {
  conn = c;
  const info = await gh(repoPath());
  if (info.permissions && !info.permissions.push) throw new Error('이 계정에는 저장소 쓰기 권한이 없습니다.');
  sessionStorage.removeItem(STORE_KEY);
  localStorage.removeItem(STORE_KEY);
  (remember ? localStorage : sessionStorage).setItem(STORE_KEY, JSON.stringify(c));
  await reload();
  $('#passCard').hidden = true;
  $('#connectCard').hidden = true;
  $('#adminMain').hidden = false;
  $('#connLabel').textContent = `${c.owner}/${c.repo} (${c.branch})${c.via === 'password' ? ' · 비밀번호 로그인' : ''}`;
  // 업로드 비밀번호 설정은 토큰으로 직접 연결한 운영자에게만 보여 준다.
  $('#keyCard').hidden = c.via === 'password';
  if (c.via !== 'password') refreshKeyState();
}

/* ---------------- 업로드 비밀번호 ---------------- */

async function fetchKeyBox() {
  const r = await fetch(`${KEY_FILE}?v=${Date.now()}`, { cache: 'no-store' });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

$('#passForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const status = $('#passStatus');
  const btn = f.querySelector('button');
  btn.disabled = true;
  setStatus(status, '확인 중…');
  try {
    const box = await fetchKeyBox();
    if (!box) throw new Error('아직 업로드 비밀번호가 설정되지 않았습니다. 운영자에게 문의해 주세요.');
    const token = await openToken(box, f.password.value);
    if (!token) throw new Error('비밀번호가 틀렸습니다.');
    await connect(
      { owner: CONFIG.github.owner, repo: CONFIG.github.repo, branch: CONFIG.github.branch || 'main', token, via: 'password' },
      f.remember.checked,
    );
    f.reset();
    setStatus(status, '');
  } catch (err) {
    conn = null;
    const msg = err.status === 401 ? '저장된 토큰이 만료되었거나 취소되었습니다. 운영자에게 비밀번호를 다시 설정해 달라고 요청해 주세요.' : err.message;
    setStatus(status, msg, 'err');
  } finally {
    btn.disabled = false;
  }
});

async function refreshKeyState() {
  try {
    const on = await exists(KEY_FILE);
    $('#keyState').textContent = on ? '· 설정됨' : '· 설정 안 됨';
    $('#keyRemove').hidden = !on;
  } catch {
    $('#keyState').textContent = '';
  }
}

$('#keyForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const status = $('#keyStatus');
  if (f.pw1.value.length < 12) return setStatus(status, '비밀번호는 12자 이상이어야 합니다.', 'err');
  if (f.pw1.value !== f.pw2.value) return setStatus(status, '두 비밀번호가 다릅니다.', 'err');
  const btn = f.querySelector('button[type=submit]');
  btn.disabled = true;
  try {
    setStatus(status, '암호화하는 중…');
    const box = await sealToken(conn.token, f.pw1.value);
    await commit([jsonChange(KEY_FILE, box, '업로드 비밀번호')], 'Update upload password', (m) => setStatus(status, m));
    f.reset();
    setStatus(status, '저장했습니다. 1~2분 뒤부터 새 비밀번호로 로그인할 수 있습니다.', 'ok');
    refreshKeyState();
  } catch (err) {
    setStatus(status, `실패: ${err.message}`, 'err');
  } finally {
    btn.disabled = false;
  }
});

$('#keyRemove').addEventListener('click', async () => {
  if (!confirm('업로드 비밀번호를 없앨까요?\n이후에는 GitHub 토큰으로만 업로드할 수 있습니다.')) return;
  const status = $('#keyStatus');
  try {
    await commit([{ path: KEY_FILE, delete: true }], 'Remove upload password', (m) => setStatus(status, m));
    setStatus(status, '비밀번호 로그인을 껐습니다.', 'ok');
    refreshKeyState();
  } catch (err) {
    setStatus(status, `실패: ${err.message}`, 'err');
  }
});

async function reload() {
  [tracks, artists] = await Promise.all([readJson(TRACKS, []), readJson(ARTISTS, [])]);
  renderAll();
}

$('#connectForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const status = $('#connectStatus');
  const c = {
    owner: f.owner.value.trim(),
    repo: f.repo.value.trim(),
    branch: f.branch.value.trim() || 'main',
    token: f.token.value.trim(),
    via: 'token',
  };
  setStatus(status, '확인 중…');
  f.querySelector('button').disabled = true;
  try {
    await connect(c, f.remember.checked);
    setStatus(status, '');
  } catch (err) {
    conn = null;
    const hint = err.status === 401 ? ' (토큰이 올바르지 않습니다)' : err.status === 404 ? ' (저장소를 찾을 수 없거나 토큰에 권한이 없습니다)' : '';
    setStatus(status, `연결 실패: ${err.message}${hint}`, 'err');
  } finally {
    f.querySelector('button').disabled = false;
  }
});

$('#btnDisconnect').addEventListener('click', () => {
  sessionStorage.removeItem(STORE_KEY);
  localStorage.removeItem(STORE_KEY);
  location.reload();
});

/* ---------------- 목록 렌더링 ---------------- */

const artistName = (id) => artists.find((a) => a.id === id)?.name ?? '(삭제된 작곡가)';

function renderAll() {
  // 작곡가 선택 칩
  const selected = new Set(editingTrack?.artists ?? [...document.querySelectorAll('#trackArtists input:checked')].map((i) => i.value));
  $('#trackArtists').innerHTML = [...artists]
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'))
    .map((a) => `<label><input type="checkbox" name="artists" value="${esc(a.id)}" ${selected.has(a.id) ? 'checked' : ''}>${esc(a.name)}</label>`)
    .join('');
  $('#noArtistHelp').hidden = artists.length > 0;

  const sorted = [...tracks].sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')));
  $('#trackCount').textContent = `${tracks.length}곡`;
  $('#adminTracks').innerHTML =
    sorted
      .map(
        (t) => `
    <div class="admin-item">
      ${coverHTML(t)}
      <div style="min-width:0"><div class="t">${esc(t.title)}</div><div class="s">${esc((t.artists ?? []).map(artistName).join(', '))} · ${esc(t.year)}${t.duration ? ` · ${fmtTime(t.duration)}` : ''}</div></div>
      <div class="btns"><button class="btn btn-ghost btn-sm" data-edit-track="${esc(t.id)}">수정</button><button class="btn btn-danger btn-sm" data-del-track="${esc(t.id)}">삭제</button></div>
    </div>`,
      )
      .join('') || '<p class="muted">아직 올린 곡이 없습니다.</p>';

  $('#artistCount').textContent = `${artists.length}명`;
  $('#adminArtists').innerHTML =
    artists
      .map(
        (a) => `
    <div class="admin-item">
      ${coverHTML(a, 'round')}
      <div style="min-width:0"><div class="t">${esc(a.name)}</div><div class="s">곡 ${tracks.filter((t) => t.artists?.includes(a.id)).length}개${a.email ? ` · ${esc(a.email)}` : ''}${a.bio ? ` · ${esc(a.bio)}` : ''}</div></div>
      <div class="btns"><button class="btn btn-ghost btn-sm" data-edit-artist="${esc(a.id)}">수정</button><button class="btn btn-danger btn-sm" data-del-artist="${esc(a.id)}">삭제</button></div>
    </div>`,
      )
      .join('') || '<p class="muted">아직 등록된 작곡가가 없습니다.</p>';
}

/* ---------------- 곡 폼 ---------------- */

const trackForm = $('#trackForm');

function resetTrackForm() {
  editingTrack = null;
  pendingDuration = null;
  trackForm.reset();
  trackForm.year.value = new Date().getFullYear();
  trackForm.date.value = today();
  $('#trackFormTitle').textContent = '곡 업로드';
  $('#trackSubmit').textContent = '업로드';
  $('#trackCancel').hidden = true;
  $('#audioInfo').textContent = 'MP3(320kbps 이하)를 권장합니다. 파일 하나는 최대 95MB입니다.';
  $('#coverPreview').innerHTML = '';
  renderAll();
}

function editTrack(id) {
  const t = tracks.find((x) => x.id === id);
  if (!t) return;
  editingTrack = t;
  pendingDuration = null;
  trackForm.reset();
  trackForm.title.value = t.title;
  trackForm.year.value = t.year;
  trackForm.date.value = t.date ?? '';
  trackForm.description.value = t.description ?? '';
  $('#trackFormTitle').textContent = `곡 수정: ${t.title}`;
  $('#trackSubmit').textContent = '수정 저장';
  $('#trackCancel').hidden = false;
  $('#audioInfo').textContent = `현재 파일: ${t.audio}. 새 파일을 고르면 교체됩니다.`;
  $('#coverPreview').innerHTML = t.cover ? `현재 커버 유지 (새 이미지를 고르면 교체)` : '';
  renderAll();
  trackForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

trackForm.audio.addEventListener('change', async () => {
  const file = trackForm.audio.files[0];
  pendingDuration = null;
  if (!file) return;
  const mb = (file.size / 1024 / 1024).toFixed(1);
  if (file.size > MAX_BYTES) {
    $('#audioInfo').textContent = `${mb}MB: 95MB를 넘는 파일은 올릴 수 없습니다. MP3로 변환해 주세요.`;
    return;
  }
  $('#audioInfo').textContent = `${mb}MB · 길이 확인 중…`;
  pendingDuration = await readDuration(file);
  const warn = file.size > 30 * 1024 * 1024 ? ' · 용량이 커서 업로드가 오래 걸릴 수 있습니다' : '';
  $('#audioInfo').textContent = `${mb}MB · ${pendingDuration ? fmtTime(pendingDuration) : '길이 알 수 없음'}${warn}`;
  if (!trackForm.title.value) trackForm.title.value = file.name.replace(/\.[^.]+$/, '');
});

trackForm.cover.addEventListener('change', () => {
  const file = trackForm.cover.files[0];
  $('#coverPreview').innerHTML = file ? `<img src="${URL.createObjectURL(file)}" alt="">${esc(file.name)}` : '';
});

trackForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const status = $('#trackStatus');
  const title = trackForm.title.value.trim();
  const artistIds = [...trackForm.querySelectorAll('input[name=artists]:checked')].map((i) => i.value);
  const audioFile = trackForm.audio.files[0];
  const coverFile = trackForm.cover.files[0];
  const year = Number(trackForm.year.value);

  if (!title) return setStatus(status, '곡 제목을 입력해 주세요.', 'err');
  if (!artistIds.length) return setStatus(status, '작곡가를 한 명 이상 선택해 주세요.', 'err');
  if (!year) return setStatus(status, '연도를 입력해 주세요.', 'err');
  if (!editingTrack && !audioFile) return setStatus(status, '오디오 파일을 선택해 주세요.', 'err');
  if (audioFile && audioFile.size > MAX_BYTES) return setStatus(status, '오디오 파일이 95MB를 넘습니다.', 'err');

  const btn = $('#trackSubmit');
  btn.disabled = true;
  try {
    const prev = editingTrack;
    const id = prev?.id ?? newId('t');
    const changes = [];
    let audio = prev?.audio;
    let cover = prev?.cover ?? null;
    let duration = prev?.duration ?? null;

    if (audioFile) {
      audio = `audio/${id}-${stamp()}.${extOf(audioFile.name, 'mp3')}`;
      changes.push({ path: audio, blob: audioFile, label: '오디오 파일' });
      if (prev?.audio) changes.push({ path: prev.audio, delete: true });
      duration = pendingDuration ?? (await readDuration(audioFile));
    }
    if (coverFile) {
      setStatus(status, '커버 이미지 준비 중…');
      const img = await prepareImage(coverFile);
      cover = `covers/${id}-${stamp()}.${img.ext}`;
      changes.push({ path: cover, blob: img.blob, label: '커버 이미지' });
      if (prev?.cover) changes.push({ path: prev.cover, delete: true });
    }

    setStatus(status, '최신 곡 목록 확인 중…');
    const latest = await readJson(TRACKS, []);
    const track = {
      id,
      title,
      artists: artistIds,
      year,
      date: trackForm.date.value || today(),
      description: trackForm.description.value.trim(),
      audio,
      duration,
      ...(cover ? { cover } : {}),
    };
    const i = latest.findIndex((t) => t.id === id);
    if (i >= 0) latest[i] = track;
    else latest.push(track);
    changes.push(jsonChange(TRACKS, latest, '곡 목록'));

    await commit(changes, `${prev ? 'Update' : 'Add'} track: ${title}`, (m) => setStatus(status, m));
    tracks = latest;
    resetTrackForm();
    setStatus(status, '저장했습니다. 1~2분 뒤 사이트에 반영됩니다.', 'ok');
    toast(`‘${title}’ 저장 완료`);
  } catch (err) {
    setStatus(status, `실패: ${err.message}`, 'err');
  } finally {
    btn.disabled = false;
  }
});

$('#trackCancel').addEventListener('click', () => {
  resetTrackForm();
  setStatus($('#trackStatus'), '');
});

async function deleteTrack(id) {
  const t = tracks.find((x) => x.id === id);
  if (!t || !confirm(`‘${t.title}’ 곡을 삭제할까요?\n오디오 파일과 커버도 저장소에서 지워집니다.`)) return;
  try {
    toast('삭제하는 중…');
    const latest = (await readJson(TRACKS, [])).filter((x) => x.id !== id);
    await commit(
      [{ path: t.audio, delete: true }, { path: t.cover, delete: true }, jsonChange(TRACKS, latest, '곡 목록')],
      `Delete track: ${t.title}`,
    );
    tracks = latest;
    if (editingTrack?.id === id) resetTrackForm();
    else renderAll();
    toast(`‘${t.title}’ 삭제 완료`);
  } catch (err) {
    toast(`삭제 실패: ${err.message}`);
  }
}

/* ---------------- 작곡가 폼 ---------------- */

const artistForm = $('#artistForm');

function resetArtistForm() {
  editingArtist = null;
  artistForm.reset();
  $('#artistFormTitle').textContent = '작곡가 추가';
  $('#artistSubmit').textContent = '작곡가 추가';
  $('#artistCancel').hidden = true;
  $('#imagePreview').innerHTML = '';
}

function editArtist(id) {
  const a = artists.find((x) => x.id === id);
  if (!a) return;
  editingArtist = a;
  artistForm.reset();
  artistForm.name.value = a.name;
  artistForm.email.value = a.email ?? '';
  artistForm.bio.value = a.bio ?? '';
  artistForm.links.value = (a.links ?? []).join('\n');
  $('#artistFormTitle').textContent = `작곡가 수정: ${a.name}`;
  $('#artistSubmit').textContent = '수정 저장';
  $('#artistCancel').hidden = false;
  $('#imagePreview').innerHTML = a.image ? '현재 이미지 유지 (새 이미지를 고르면 교체)' : '';
  artistForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

artistForm.image.addEventListener('change', () => {
  const file = artistForm.image.files[0];
  $('#imagePreview').innerHTML = file ? `<img src="${URL.createObjectURL(file)}" alt="">${esc(file.name)}` : '';
});

artistForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const status = $('#artistStatus');
  const name = artistForm.name.value.trim();
  if (!name) return setStatus(status, '이름을 입력해 주세요.', 'err');
  const email = artistForm.email.value.trim();
  if (email && !isEmail(email)) return setStatus(status, '이메일 형식이 올바르지 않습니다.', 'err');
  const links = artistForm.links.value
    .split('\n')
    .map((s) => s.trim())
    .filter((s) => /^https?:\/\//i.test(s));
  const btn = $('#artistSubmit');
  btn.disabled = true;
  try {
    const prev = editingArtist;
    const id = prev?.id ?? newId('a');
    const changes = [];
    let image = prev?.image ?? null;
    const file = artistForm.image.files[0];
    if (file) {
      setStatus(status, '이미지 준비 중…');
      const img = await prepareImage(file, 800);
      image = `artists/${id}-${stamp()}.${img.ext}`;
      changes.push({ path: image, blob: img.blob, label: '프로필 이미지' });
      if (prev?.image) changes.push({ path: prev.image, delete: true });
    }
    setStatus(status, '최신 작곡가 목록 확인 중…');
    const latest = await readJson(ARTISTS, []);
    const artist = {
      id,
      name,
      bio: artistForm.bio.value.trim(),
      links,
      ...(email ? { email } : {}),
      ...(image ? { image } : {}),
    };
    const i = latest.findIndex((a) => a.id === id);
    if (i >= 0) latest[i] = artist;
    else latest.push(artist);
    changes.push(jsonChange(ARTISTS, latest, '작곡가 목록'));
    await commit(changes, `${prev ? 'Update' : 'Add'} artist: ${name}`, (m) => setStatus(status, m));
    artists = latest;
    resetArtistForm();
    renderAll();
    setStatus(status, '저장했습니다. 1~2분 뒤 사이트에 반영됩니다.', 'ok');
    toast(`‘${name}’ 저장 완료`);
  } catch (err) {
    setStatus(status, `실패: ${err.message}`, 'err');
  } finally {
    btn.disabled = false;
  }
});

$('#artistCancel').addEventListener('click', () => {
  resetArtistForm();
  setStatus($('#artistStatus'), '');
});

async function deleteArtist(id) {
  const a = artists.find((x) => x.id === id);
  if (!a) return;
  const used = tracks.filter((t) => t.artists?.includes(id));
  if (used.length) {
    toast(`‘${a.name}’의 곡이 ${used.length}개 있습니다. 곡을 먼저 삭제하거나 다른 작곡가로 바꿔 주세요.`);
    return;
  }
  if (!confirm(`작곡가 ‘${a.name}’을(를) 삭제할까요?`)) return;
  try {
    const latest = (await readJson(ARTISTS, [])).filter((x) => x.id !== id);
    await commit([{ path: a.image, delete: true }, jsonChange(ARTISTS, latest, '작곡가 목록')], `Delete artist: ${a.name}`);
    artists = latest;
    if (editingArtist?.id === id) resetArtistForm();
    renderAll();
    toast(`‘${a.name}’ 삭제 완료`);
  } catch (err) {
    toast(`삭제 실패: ${err.message}`);
  }
}

/* ---------------- 이벤트 위임 / 시작 ---------------- */

document.addEventListener('click', (e) => {
  const el = e.target instanceof Element ? e.target : null;
  if (!el) return;
  const b = el.closest('[data-edit-track],[data-del-track],[data-edit-artist],[data-del-artist]');
  if (!b) return;
  const d = b.dataset;
  if (d.editTrack) editTrack(d.editTrack);
  else if (d.delTrack) deleteTrack(d.delTrack);
  else if (d.editArtist) editArtist(d.editArtist);
  else if (d.delArtist) deleteArtist(d.delArtist);
});

(async () => {
  const f = $('#connectForm');
  f.owner.value = CONFIG.github.owner;
  f.repo.value = CONFIG.github.repo;
  f.branch.value = CONFIG.github.branch || 'main';
  trackForm.year.value = new Date().getFullYear();
  trackForm.date.value = today();

  // 비밀번호가 아직 없으면 운영자 연결 안내를 펼쳐 둔다.
  fetchKeyBox()
    .then((box) => {
      if (box) return;
      $('#passIntro').textContent = '아직 업로드 비밀번호가 설정되지 않았습니다. 운영자가 아래에서 GitHub 토큰으로 연결한 뒤 비밀번호를 만들어 주세요.';
      $('#ownerGuide').open = true;
    })
    .catch(() => {});

  const saved = sessionStorage.getItem(STORE_KEY) ?? localStorage.getItem(STORE_KEY);
  if (!saved) return;
  try {
    const c = JSON.parse(saved);
    await connect(c, localStorage.getItem(STORE_KEY) !== null);
  } catch (err) {
    conn = null;
    setStatus($('#connectStatus'), `저장된 연결로 접속하지 못했습니다: ${err.message}`, 'err');
  }
})();
