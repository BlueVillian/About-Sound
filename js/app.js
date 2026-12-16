import { CONFIG } from './config.js';
import { loadStore } from './data.js';
import { Player } from './player.js';
import { icon } from './icons.js';
import { esc, fmtTime, coverHTML, hue, initial, timeAgo, youtubeId, isEmail } from './util.js';
import { commentsEnabled, supabaseEnabled, listComments, addComment, submitRequest } from './comments.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const player = new Player();
const view = $('#view');
const main = $('#main');
let store = null;

/* ---------------- 공통 ---------------- */

document.title = CONFIG.siteName;
$('.brand-name').textContent = CONFIG.siteName;
$$('[data-icon]').forEach((el) => (el.innerHTML = icon(el.dataset.icon)));

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
}

const enc = encodeURIComponent;
/** 머리글·배너 그라데이션 색상(hue). 강조색 #ff7a1a 와 같은 주황 계열 */
const THEME_HUE = 24;
/** 제작 음원의 사용 범위 안내 (홈 배너, 음악 제작 요청 페이지) */
const USAGE_NOTE =
  '해당 활동으로 제작되는 음원은 스터디 내 활동 및 개발사의 레퍼런스 활용을 위해 제작됩니다. 실제 게임 내 사용을 담보하지 않습니다. 음원을 실제 게임에 사용하고 싶으실 경우, 작곡가와 별도 계약을 진행하셔야 합니다.';
const artistLinks = (t) =>
  store.artistsOf(t).map((a) => `<a href="#/artist/${enc(a.id)}">${esc(a.name)}</a>`).join(', ') || '알 수 없음';
const nl2br = (s) => esc(s).replace(/\n/g, '<br>');

/* ---------------- 재생 컨텍스트 ----------------
 * 'all' | 'recent' | 'artist:ID' | 'year:YYYY' | 'search:검색어'
 * 화면에 그린 목록과 재생 대기열이 항상 같은 순서를 갖도록, 둘 다 이 함수에서 목록을 얻는다. */
function ctxTracks(ctx) {
  const i = ctx.indexOf(':');
  const kind = i < 0 ? ctx : ctx.slice(0, i);
  const arg = i < 0 ? '' : ctx.slice(i + 1);
  switch (kind) {
    case 'all': return store.tracks;
    case 'recent': return store.recent();
    case 'artist': return store.byArtist(arg);
    case 'year': return store.byYear(arg);
    case 'search': return store.search(arg).tracks;
    default: return [];
  }
}

const randomIndex = (n) => Math.floor(Math.random() * n);

/** 곡 클릭: 처음 클릭하면 재생, 재생 중인 곡을 다시 클릭하면 일시정지/재개 */
function clickTrack(ctx, index) {
  const list = ctxTracks(ctx);
  const t = list[index];
  if (!t) return;
  if (player.current?.id === t.id) player.toggle();
  else player.playList(list, index, ctx);
}

function clickTrackById(id) {
  if (player.current?.id === id) return player.toggle();
  const list = store.tracks;
  player.playList(list, list.findIndex((t) => t.id === id), 'all');
}

function playContext(ctx) {
  const list = ctxTracks(ctx);
  if (!list.length) return;
  if (player.contextId === ctx && player.current) return player.toggle();
  player.playList(list, player.shuffle ? randomIndex(list.length) : 0, ctx);
}

function shufflePlay(ctx) {
  const list = ctxTracks(ctx);
  if (!list.length) return;
  player.setShuffle(true);
  player.playList(list, randomIndex(list.length), ctx);
}

/* ---------------- 조각 템플릿 ---------------- */

function trackList(ctx) {
  const tracks = ctxTracks(ctx);
  if (!tracks.length) return `<p class="muted">곡이 없습니다.</p>`;
  return `
  <div class="tracklist" data-ctx="${esc(ctx)}">
    <div class="tl-head" aria-hidden="true">
      <span class="tl-num">#</span><span>제목</span><span class="col-year">연도</span>
      <span class="col-dur">${icon('clock')}</span><span></span>
    </div>
    ${tracks
      .map(
        (t, i) => `
    <div class="tl-row" data-id="${esc(t.id)}" data-i="${i}" role="button" tabindex="0" aria-label="${esc(t.title)} 재생">
      <span class="tl-num"><span class="n">${i + 1}</span><span class="ic-play">${icon('play')}</span><span class="ic-pause">${icon('pause')}</span><span class="eq"><i></i><i></i><i></i></span></span>
      <span class="tl-main">${coverHTML(t, 'sm')}<span class="tl-text"><span class="tl-title">${esc(t.title)}</span><span class="tl-artists">${artistLinks(t)}</span></span></span>
      <span class="col-year"><a href="#/year/${enc(t.year)}">${esc(t.year)}</a></span>
      <span class="col-dur">${t.duration ? fmtTime(t.duration) : ''}</span>
      <a class="tl-more" href="#/track/${enc(t.id)}" title="곡 정보 · 댓글" aria-label="${esc(t.title)} 곡 정보와 댓글">${icon('comment')}</a>
    </div>`,
      )
      .join('')}
  </div>`;
}

const playBtnLg = (ctx) =>
  `<button class="btn-play-lg" data-play-ctx="${esc(ctx)}" aria-label="재생">${icon('play')}</button>`;
const shuffleToggle = () =>
  `<button class="icon-btn big" data-shuffle-toggle aria-label="랜덤 재생 켜기/끄기" title="랜덤 재생">${icon('shuffle')}</button>`;

function artistCard(a) {
  const n = store.byArtist(a.id).length;
  return `
  <div class="card round">
    <a class="card-link" href="#/artist/${enc(a.id)}" aria-label="${esc(a.name)}"></a>
    <div class="card-art">${coverHTML(a)}${n ? `<button class="card-play" data-play-ctx="artist:${esc(a.id)}" aria-label="${esc(a.name)} 곡 재생">${icon('play')}</button>` : ''}</div>
    <div class="card-title">${esc(a.name)}</div>
    <div class="card-sub">작곡가 · 곡 ${n}개</div>
  </div>`;
}

const yearArt = (y, cls = '') =>
  `<div class="cover cover-fallback year-art ${cls}" style="--h:${hue('year' + y)}" aria-hidden="true">${esc(String(y).slice(-2))}</div>`;

function yearCard(y) {
  const n = store.byYear(y).length;
  return `
  <div class="card">
    <a class="card-link" href="#/year/${enc(y)}" aria-label="${esc(y)}년"></a>
    <div class="card-art">${yearArt(y)}<button class="card-play" data-play-ctx="year:${esc(y)}" aria-label="${esc(y)}년 곡 재생">${icon('play')}</button></div>
    <div class="card-title">${esc(y)}년</div>
    <div class="card-sub">곡 ${n}개 · 작곡가 ${store.artistsInYear(y).length}명</div>
  </div>`;
}

function yearTile(y) {
  return `
  <div class="tile">
    <a class="card-link" href="#/year/${enc(y)}" aria-label="${esc(y)}년"></a>
    ${yearArt(y)}
    <span class="tile-title">${esc(y)}년 작업물</span>
    <button class="tile-play" data-play-ctx="year:${esc(y)}" aria-label="${esc(y)}년 곡 재생">${icon('play')}</button>
  </div>`;
}

function artistTile(a) {
  return `
  <div class="tile">
    <a class="card-link" href="#/artist/${enc(a.id)}" aria-label="${esc(a.name)}"></a>
    ${coverHTML(a)}
    <span class="tile-title">${esc(a.name)}</span>
    <button class="tile-play" data-play-ctx="artist:${esc(a.id)}" aria-label="${esc(a.name)} 곡 재생">${icon('play')}</button>
  </div>`;
}

const emptyLibrary = () => `
  <div class="empty">
    ${icon('music')}
    <h3>아직 올라온 곡이 없습니다</h3>
    <p>관리자 페이지에서 첫 곡을 올려 주세요.</p>
    <a class="btn btn-ghost" href="admin.html">관리자 페이지</a>
  </div>`;

function pageHeader({ h, art, eyebrow, title, meta }) {
  return `
  <header class="page-header">
    ${art}
    <div class="info">
      <p class="eyebrow">${eyebrow}</p>
      <h1 class="page-title">${title}</h1>
      <p class="meta">${meta}</p>
    </div>
  </header>`;
}

const page = (h, inner) => `<div class="page" style="--h:${h}">${inner}</div>`;

/* ---------------- 화면 ---------------- */

function viewHome() {
  const hasTracks = store.tracks.length > 0;
  const tiles = [...store.years.slice(0, 4).map(yearTile), ...store.artists.filter((a) => store.byArtist(a.id).length).slice(0, 4).map(artistTile)];
  return `
  <section class="hero" style="--h:${THEME_HUE}">
    <h1>${esc(CONFIG.siteName)}</h1>
    <p class="muted">${esc(CONFIG.siteTagline)} · 곡 ${store.tracks.length}개 · 작곡가 ${store.artists.length}명</p>
    ${hasTracks ? `
    <div class="hero-actions">
      <button class="btn btn-primary" data-shuffle-play="all">${icon('shuffle')}전체 랜덤 재생</button>
      <a class="btn btn-ghost" href="#/tracks">전체 곡 보기</a>
    </div>
    ${tiles.length ? `<div class="tiles">${tiles.join('')}</div>` : ''}` : ''}
  </section>
  <div class="page-body">
    <section class="section request-banner">
      <div>
        <h2>게임 작곡 프로젝트 접수 중!</h2>
        <p class="muted">게임을 지원해 주시면 스터디 내에서 해당 게임을 주제로 음악을 제작해드립니다. 사운드 분석 또한 가능합니다.</p>
        <p class="banner-note">${USAGE_NOTE}</p>
      </div>
      <div class="banner-actions">
        <a class="btn btn-primary" href="#/request/production">${icon('gamepad')}음악 제작 요청</a>
        <a class="btn btn-ghost" href="#/request/analysis">${icon('wave')}분석 요청</a>
      </div>
    </section>
    ${hasTracks ? `
    <section class="section">
      <div class="section-head"><h2>최근 업로드</h2><a class="see-all" href="#/tracks">모두 표시</a></div>
      ${trackList('recent')}
    </section>` : emptyLibrary()}
    ${store.artists.length ? `
    <section class="section">
      <div class="section-head"><h2>작곡가</h2><a class="see-all" href="#/artists">모두 표시</a></div>
      <div class="card-grid">${store.artists.slice(0, 12).map(artistCard).join('')}</div>
    </section>` : ''}
    ${store.years.length ? `
    <section class="section">
      <div class="section-head"><h2>연도별 보관함</h2><a class="see-all" href="#/years">모두 표시</a></div>
      <div class="card-grid">${store.years.map(yearCard).join('')}</div>
    </section>` : ''}
  </div>`;
}

function viewAll() {
  const total = store.tracks.reduce((s, t) => s + (t.duration || 0), 0);
  return page(
    140,
    pageHeader({
      art: `<div class="cover cover-fallback xl theme-art" style="--h:${THEME_HUE}">${icon('music')}</div>`,
      eyebrow: '모음',
      title: '전체 곡',
      meta: `${esc(CONFIG.siteName)}<span class="dot"></span>곡 ${store.tracks.length}개${total ? `<span class="dot"></span>${fmtTime(total)}` : ''}`,
    }) +
      `<div class="page-under">
        <div class="actions">${playBtnLg('all')}${shuffleToggle()}</div>
        <div class="page-body">${store.tracks.length ? trackList('all') : emptyLibrary()}</div>
      </div>`,
  );
}

function viewArtists() {
  return `
  <div class="page-plain page-body">
    <h1 class="plain-title">작곡가</h1>
    ${store.artists.length ? `<div class="card-grid">${store.artists.map(artistCard).join('')}</div>` : '<p class="muted">등록된 작곡가가 없습니다.</p>'}
  </div>`;
}

function viewArtist(id) {
  const a = store.artist(id);
  if (!a) return viewNotFound();
  const tracks = store.byArtist(id);
  const years = [...new Set(tracks.map((t) => t.year))].sort((x, y) => x - y);
  const span = years.length ? (years.length > 1 ? `${years[0]}–${years.at(-1)}` : `${years[0]}`) : '';
  const links = (a.links ?? [])
    .map((u) => {
      let label = u;
      try { label = new URL(u).hostname.replace(/^www\./, ''); } catch { /* 그대로 표시 */ }
      return `<a class="chip" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${icon('link')}${esc(label)}</a>`;
    })
    .join('');
  const email = a.email && isEmail(a.email)
    ? `<a class="chip" href="mailto:${esc(a.email)}">${icon('mail')}${esc(a.email)}</a>`
    : '';
  return page(
    hue(a.id),
    pageHeader({
      art: coverHTML(a, 'xl round'),
      eyebrow: '작곡가',
      title: esc(a.name),
      meta: `곡 ${tracks.length}개${span ? `<span class="dot"></span>${span}` : ''}`,
    }) +
      `<div class="page-under">
        <div class="actions">
          ${tracks.length ? playBtnLg(`artist:${a.id}`) + shuffleToggle() : ''}
          <a class="btn btn-ghost" href="#/request/production/${enc(a.id)}">${icon('send')}이 작곡가에게 요청하기</a>
        </div>
        <div class="page-body">
          <section class="section">
            <h2>곡</h2>
            ${trackList(`artist:${a.id}`)}
          </section>
          ${a.bio || links || email ? `
          <section class="section">
            <h2>소개</h2>
            <div class="about-card">${a.bio ? `<p>${nl2br(a.bio)}</p>` : ''}${links || email ? `<div class="links">${email}${links}</div>` : ''}</div>
          </section>` : ''}
        </div>
      </div>`,
  );
}

function viewYears() {
  return `
  <div class="page-plain page-body">
    <h1 class="plain-title">연도별 보관함</h1>
    ${store.years.length ? `<div class="card-grid">${store.years.map(yearCard).join('')}</div>` : '<p class="muted">아직 곡이 없습니다.</p>'}
  </div>`;
}

function viewYear(y) {
  const tracks = store.byYear(y);
  if (!tracks.length) return viewNotFound();
  const artists = store.artistsInYear(y);
  return page(
    hue('year' + y),
    pageHeader({
      art: yearArt(y, 'xl'),
      eyebrow: '연도별 보관함',
      title: `${esc(y)}년`,
      meta: `곡 ${tracks.length}개<span class="dot"></span><span>${artists
        .map((a) => `<a href="#/artist/${enc(a.id)}">${esc(a.name)}</a>`)
        .join(', ')}</span>`,
    }) +
      `<div class="page-under">
        <div class="actions">${playBtnLg(`year:${y}`)}${shuffleToggle()}</div>
        <div class="page-body">${trackList(`year:${y}`)}</div>
      </div>`,
  );
}

function viewTrack(id) {
  const t = store.track(id);
  if (!t) return viewNotFound();
  const artists = store.artistsOf(t);
  const first = artists[0];
  return page(
    hue(t.id),
    pageHeader({
      art: coverHTML(t, 'xl'),
      eyebrow: '곡',
      title: esc(t.title),
      meta: `<span>${artists.map((a) => `${coverHTML(a, 'mini round')}<a href="#/artist/${enc(a.id)}">${esc(a.name)}</a>`).join(', ')}</span>
        <span class="dot"></span><a href="#/year/${enc(t.year)}">${esc(t.year)}</a>
        ${t.duration ? `<span class="dot"></span>${fmtTime(t.duration)}` : ''}`,
    }) +
      `<div class="page-under">
        <div class="actions"><button class="btn-play-lg" data-play-track="${esc(t.id)}" aria-label="재생">${icon('play')}</button></div>
        <div class="page-body">
          ${t.description ? `<section class="section"><h2>곡 소개</h2><div class="about-card"><p>${nl2br(t.description)}</p></div></section>` : ''}
          <section class="section" id="comments">
            <h2>댓글 <span class="count muted" id="commentCount"></span></h2>
            <div id="commentArea"></div>
          </section>
          ${first ? `<section class="section"><div class="section-head"><h2>${esc(first.name)}의 다른 곡</h2><a class="see-all" href="#/artist/${enc(first.id)}">작곡가 페이지</a></div>${trackList(`artist:${first.id}`)}</section>` : ''}
        </div>
      </div>`,
  );
}

function viewSearch(q) {
  if (!q.trim()) {
    return `
    <div class="page-plain page-body">
      <h1 class="plain-title">둘러보기</h1>
      ${store.years.length ? `<section class="section"><h2>연도별</h2><div class="card-grid">${store.years.map(yearCard).join('')}</div></section>` : ''}
      ${store.artists.length ? `<section class="section"><h2>작곡가</h2><div class="card-grid">${store.artists.map(artistCard).join('')}</div></section>` : ''}
    </div>`;
  }
  const r = store.search(q);
  return `
  <div class="page-plain page-body">
    <h1 class="plain-title">‘${esc(q)}’ 검색 결과</h1>
    ${!r.tracks.length && !r.artists.length ? `<p class="muted">검색 결과가 없습니다. 다른 검색어를 입력해 보세요.</p>` : ''}
    ${r.tracks.length ? `<section class="section"><h2>곡</h2>${trackList(`search:${q}`)}</section>` : ''}
    ${r.artists.length ? `<section class="section"><h2>작곡가</h2><div class="card-grid">${r.artists.map(artistCard).join('')}</div></section>` : ''}
  </div>`;
}

/* ---------------- 신청 ---------------- */

const REQUEST_TYPES = {
  production: {
    icon: 'gamepad',
    label: '음악 제작 요청',
    desc: '게임을 지원해 주시면 스터디 내에서 해당 게임을 주제로 음악을 제작해드립니다.',
    subject: '게임 이름',
    subjectPh: '예: Crushmino',
    message: '게임 소개와 원하는 음악',
    messagePh: '게임 장르와 분위기, 필요한 곡(타이틀, 전투, 엔딩 등), 참고하고 싶은 음악, 사용 범위 등을 자유롭게 적어 주세요.',
    yt: '게임 플레이 영상, 트레일러, 참고 음악 링크',
  },
  analysis: {
    icon: 'wave',
    label: '분석 요청',
    desc: '곡이나 게임 음악을 보내 주시면 동아리에서 화성, 편곡, 사운드를 분석해 드립니다.',
    subject: '분석할 곡 또는 게임 이름',
    subjectPh: '예: 게임 OST 메인 테마',
    message: '궁금한 점',
    messagePh: '어떤 부분이 궁금한지(코드 진행, 편곡 구성, 믹싱, 사운드 디자인 등) 적어 주세요.',
    yt: '분석할 음악의 유튜브 링크',
  },
};

function viewRequest(type, artistId) {
  if (!REQUEST_TYPES[type]) type = 'production';
  const T = REQUEST_TYPES[type];
  const artist = artistId ? store.artist(artistId) : null;
  const formUrl = googleFormUrl(type);
  const typeCards = Object.entries(REQUEST_TYPES)
    .map(
      ([k, v]) => `
      <a class="type-card ${k === type ? 'on' : ''}" href="#/request/${k}${artist ? `/${enc(artist.id)}` : ''}" aria-current="${k === type}">
        <span class="type-icon">${icon(v.icon)}</span>
        <span><span class="type-title">${v.label}</span><span class="type-desc">${v.desc}</span></span>
        <span class="type-check">${icon('check')}</span>
      </a>`,
    )
    .join('');
  const artistOptions = store.artists
    .map((a) => `<option value="${esc(a.id)}" ${artist?.id === a.id ? 'selected' : ''}>${esc(a.name)}</option>`)
    .join('');

  return page(
    type === 'production' ? THEME_HUE : THEME_HUE - 12,
    pageHeader({
      art: `<div class="cover cover-fallback xl theme-art" style="--h:${type === 'production' ? THEME_HUE : THEME_HUE - 12}">${icon('send')}</div>`,
      eyebrow: '신청',
      title: '음악 제작 · 분석 신청',
      meta: `${esc(CONFIG.siteName)}<span class="dot"></span>보내 주신 내용은 동아리 운영진만 볼 수 있습니다`,
    }) +
      `<div class="page-under"><div class="page-body request-page">
        <div class="type-cards" role="tablist" aria-label="신청 유형">${typeCards}</div>
        ${type === 'production' ? `<p class="usage-note">${icon('info')}<span>${USAGE_NOTE}</span></p>` : ''}
        ${
          formUrl
            ? googleFormCard(type, formUrl, artist)
            : supabaseEnabled()
            ? `
        <form class="request-form form-grid" id="requestForm" novalidate>
          <input type="hidden" name="type" value="${type}">
          <label class="span2"><span>${T.subject} <em>*</em></span><input class="input" name="subject" maxlength="120" required placeholder="${esc(T.subjectPh)}"></label>
          <label><span>신청자 / 팀 이름 <em>*</em></span><input class="input" name="requester_name" maxlength="60" required autocomplete="name"></label>
          <label><span>답변받을 이메일 <em>*</em></span><input class="input" name="email" type="email" maxlength="200" required autocomplete="email" placeholder="name@example.com"></label>
          <label>원하는 작곡가
            <select class="input" name="artist_id" id="reqArtist">
              <option value="">${type === 'production' ? '동아리 전체 (상관없음)' : '상관없음'}</option>
              ${artistOptions}
            </select>
            <span class="help" id="reqArtistMail"></span>
          </label>
          ${type === 'production' ? `<label>희망 일정 (선택)<input class="input" name="deadline" type="date"></label>` : '<span></span>'}
          <div class="field span2">
            <span>${icon('youtube')} ${T.yt} <span class="help">(최대 5개)</span></span>
            <div class="yt-list" id="ytList"></div>
            <button type="button" class="btn btn-ghost btn-sm yt-add" id="ytAdd">${icon('plus')}링크 추가</button>
          </div>
          <label class="span2"><span>${T.message} <em>*</em></span><textarea class="input" name="message" maxlength="3000" required rows="6" placeholder="${esc(T.messagePh)}"></textarea></label>
          <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
          <label class="check span2"><input type="checkbox" name="agree" required> 신청 처리와 답변을 위해 이름과 이메일을 수집하는 데 동의합니다. (처리가 끝나면 삭제합니다)</label>
          <div class="span2 row"><button class="btn btn-primary" type="submit">${icon('send')}신청서 보내기</button><span class="status" id="reqStatus"></span></div>
        </form>`
            : `<p class="notice">신청 기능이 아직 설정되지 않았습니다. 관리자가 <code>js/config.js</code>에 Google 폼 주소나 Supabase 정보를 입력하면 신청서를 받을 수 있습니다.</p>`
        }
      </div></div>`,
  );
}

/** config.js 의 requestForms 에 들어 있는 Google 폼 주소. 형식이 맞지 않으면 null. */
function googleFormUrl(type) {
  const raw = String(CONFIG.requestForms?.[type] || '').trim();
  if (!raw) return null;
  try {
    const u = new URL(raw);
    const ok =
      u.protocol === 'https:' &&
      (u.hostname === 'forms.gle' || (u.hostname === 'docs.google.com' && u.pathname.startsWith('/forms/')));
    return ok ? u.href : null;
  } catch {
    return null;
  }
}

function googleFormCard(type, url, artist) {
  const T = REQUEST_TYPES[type];
  const items = [
    T.subject,
    '신청자 / 팀 이름과 답변받을 이메일',
    '원하는 작곡가 (있다면)',
    T.yt,
    T.message,
    ...(type === 'production' ? ['희망 일정 (있다면)'] : []),
  ];
  return `
        <div class="gform-card">
          <div class="gform-head">
            <span class="gform-icon">${icon('send')}</span>
            <div>
              <h3>${T.label}은 Google 폼으로 받습니다</h3>
              <p class="muted">아래 버튼을 누르면 새 탭에서 신청서가 열립니다. 이런 내용을 적게 됩니다.</p>
            </div>
          </div>
          <ul class="gform-list">${items.map((t) => `<li>${icon('check')}${esc(t)}</li>`).join('')}</ul>
          ${artist ? `<p class="gform-artist">원하는 작곡가: <b>${esc(artist.name)}</b> — 폼에 이 이름을 적어 주세요.</p>` : ''}
          <a class="btn btn-primary" href="${esc(url)}" target="_blank" rel="noopener">${icon('link')}${T.label} 폼 열기</a>
        </div>`;
}

function mountRequestForm() {
  const form = $('#requestForm');
  if (!form) return;
  const list = $('#ytList');
  const MAX_YT = 5;

  const addRow = (value = '') => {
    if (list.children.length >= MAX_YT) return;
    const row = document.createElement('div');
    row.className = 'yt-row';
    row.innerHTML = `
      <div class="yt-thumb">${icon('youtube')}</div>
      <input class="input" type="url" placeholder="https://www.youtube.com/watch?v=..." aria-label="유튜브 링크">
      <button type="button" class="icon-btn yt-remove" aria-label="링크 삭제">${icon('x')}</button>`;
    const input = row.querySelector('input');
    input.value = value;
    input.addEventListener('input', () => updateRow(row));
    row.querySelector('.yt-remove').addEventListener('click', () => {
      row.remove();
      if (!list.children.length) addRow();
      syncAdd();
    });
    list.append(row);
    syncAdd();
    return input;
  };
  const updateRow = (row) => {
    const v = row.querySelector('input').value.trim();
    const id = youtubeId(v);
    row.classList.toggle('invalid', !!v && !id);
    row.querySelector('.yt-thumb').innerHTML = id
      ? `<img src="https://i.ytimg.com/vi/${id}/mqdefault.jpg" alt="">`
      : icon('youtube');
  };
  const syncAdd = () => ($('#ytAdd').hidden = list.children.length >= MAX_YT);
  $('#ytAdd').addEventListener('click', () => addRow()?.focus());
  addRow();

  const artistSel = $('#reqArtist');
  const showArtistMail = () => {
    const a = store.artist(artistSel.value);
    $('#reqArtistMail').innerHTML =
      a?.email && isEmail(a.email) ? `이 작곡가에게 직접 메일을 보낼 수도 있습니다: <a href="mailto:${esc(a.email)}">${esc(a.email)}</a>` : '';
  };
  artistSel.addEventListener('change', showArtistMail);
  showArtistMail();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const status = $('#reqStatus');
    const fail = (msg, el) => {
      status.textContent = msg;
      status.className = 'status err';
      el?.focus();
    };
    if (form.website.value) return; // 스팸 봇

    const subject = form.subject.value.trim();
    const name = form.requester_name.value.trim();
    const email = form.email.value.trim();
    const message = form.message.value.trim();
    if (!subject) return fail(`${REQUEST_TYPES[form.type.value].subject}을(를) 입력해 주세요.`, form.subject);
    if (!name) return fail('신청자 또는 팀 이름을 입력해 주세요.', form.requester_name);
    if (!isEmail(email)) return fail('답변받을 이메일 주소를 정확히 입력해 주세요.', form.email);

    const ytInputs = [...list.querySelectorAll('input')];
    const bad = ytInputs.find((i) => i.value.trim() && !youtubeId(i.value));
    if (bad) return fail('유튜브 링크 형식이 아닙니다. 주소를 확인해 주세요.', bad);
    const youtube_urls = [...new Set(ytInputs.map((i) => youtubeId(i.value)).filter(Boolean))].map(
      (id) => `https://www.youtube.com/watch?v=${id}`,
    );

    if (!message) return fail('내용을 입력해 주세요.', form.message);
    if (!form.agree.checked) return fail('개인정보 수집에 동의해 주세요.', form.agree);

    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    status.textContent = '보내는 중…';
    status.className = 'status';
    try {
      await submitRequest({
        type: form.type.value,
        subject,
        requester_name: name,
        email,
        artist_id: artistSel.value || null,
        youtube_urls,
        message,
        deadline: form.deadline?.value || null,
      });
      form.closest('.request-page').innerHTML = `
        <div class="empty request-done">
          <span class="done-mark">${icon('check')}</span>
          <h3>신청서를 보냈습니다</h3>
          <p>운영진이 확인한 뒤 <b>${esc(email)}</b>(으)로 답변드리겠습니다.</p>
          <a class="btn btn-ghost" href="#/">홈으로</a>
        </div>`;
      main.scrollTop = 0;
    } catch (err) {
      btn.disabled = false;
      fail(`신청서를 보내지 못했습니다: ${err.message}`);
    }
  });
}

const viewNotFound = () => `
  <div class="page-plain page-body">
    <div class="empty">${icon('search')}<h3>페이지를 찾을 수 없습니다</h3><p>주소가 바뀌었거나 삭제된 항목입니다.</p><a class="btn btn-ghost" href="#/">홈으로</a></div>
  </div>`;

/* ---------------- 댓글 ---------------- */

function mountComments(trackId) {
  const area = $('#commentArea');
  if (!area) return;
  if (!commentsEnabled()) {
    area.innerHTML = `<p class="notice">댓글 기능이 아직 설정되지 않았습니다. 관리자가 <code>js/config.js</code>에 Supabase 정보를 입력하면 댓글을 남길 수 있습니다.</p>`;
    return;
  }
  const savedName = localStorage.getItem('club-comment-name') ?? '';
  area.innerHTML = `
    <form class="comment-form" id="commentForm" novalidate>
      <div class="form-row">
        <input class="input" name="name" placeholder="이름" maxlength="30" required value="${esc(savedName)}" aria-label="이름">
        <span class="counter" id="bodyCounter">0 / 1000</span>
      </div>
      <textarea class="input" name="body" placeholder="곡에 대한 감상을 남겨 주세요" maxlength="1000" required aria-label="댓글 내용"></textarea>
      <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
      <div class="form-row"><span class="muted small">이름은 직접 입력한 그대로 공개됩니다.</span><button class="btn btn-primary btn-sm" type="submit">댓글 남기기</button></div>
    </form>
    <ul class="comment-list" id="commentList"><li class="muted">댓글을 불러오는 중…</li></ul>`;

  const form = $('#commentForm');
  const list = $('#commentList');
  const counter = $('#bodyCounter');
  let comments = [];

  const render = () => {
    $('#commentCount').textContent = comments.length ? comments.length : '';
    list.innerHTML = comments.length
      ? comments
          .map(
            (c) => `
        <li class="comment">
          <div class="cover cover-fallback avatar-sm round" style="--h:${hue(c.name)}" aria-hidden="true">${esc(initial(c.name))}</div>
          <div class="c-main">
            <div class="c-head"><strong>${esc(c.name)}</strong><time class="muted" datetime="${esc(c.created_at)}" title="${esc(new Date(c.created_at).toLocaleString('ko-KR'))}">${timeAgo(c.created_at)}</time></div>
            <p class="c-body">${esc(c.body)}</p>
          </div>
        </li>`,
          )
          .join('')
      : `<li class="muted">아직 댓글이 없습니다. 첫 댓글을 남겨 보세요.</li>`;
  };

  form.body.addEventListener('input', () => (counter.textContent = `${form.body.value.length} / 1000`));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (form.website.value) return; // 스팸 봇
    const name = form.name.value.trim();
    const body = form.body.value.trim();
    if (!name) return toast('이름을 입력해 주세요.'), form.name.focus();
    if (!body) return toast('댓글 내용을 입력해 주세요.'), form.body.focus();
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const row = await addComment(trackId, name, body);
      localStorage.setItem('club-comment-name', name);
      comments.unshift(row);
      form.body.value = '';
      counter.textContent = '0 / 1000';
      render();
      toast('댓글을 남겼습니다.');
    } catch (err) {
      toast(`댓글을 저장하지 못했습니다: ${err.message}`);
    } finally {
      btn.disabled = false;
    }
  });

  listComments(trackId)
    .then((rows) => {
      if (!list.isConnected) return;
      comments = rows;
      render();
    })
    .catch((err) => {
      if (list.isConnected) list.innerHTML = `<li class="muted">댓글을 불러오지 못했습니다. (${esc(err.message)})</li>`;
    });
}

/* ---------------- 라우터 ---------------- */

function parseHash() {
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  return parts.map((p) => {
    try { return decodeURIComponent(p); } catch { return p; }
  });
}

let lastRoute = '';
function route() {
  if (!store) return;
  const [r = '', ...rest] = parseHash();
  const a = rest.join('/');
  const views = {
    '': viewHome,
    tracks: viewAll,
    artists: viewArtists,
    artist: () => viewArtist(a),
    years: viewYears,
    year: () => viewYear(a),
    track: () => viewTrack(a),
    search: () => viewSearch(a),
    request: () => viewRequest(rest[0], rest[1]),
  };
  view.innerHTML = (views[r] ?? viewNotFound)();
  // 검색어를 입력하는 동안에는 스크롤을 유지한다.
  if (!(r === 'search' && lastRoute === 'search')) main.scrollTop = 0;
  lastRoute = r;

  const navKey = r === '' ? 'home' : r === 'artist' || r === 'year' ? `${r}:${a}` : r;
  $$('[data-nav]').forEach((el) => {
    const k = el.dataset.nav;
    el.classList.toggle('active', k === navKey || (k === 'artists' && r === 'artist') || (k === 'years' && r === 'year'));
  });
  const input = $('#searchInput');
  if (r !== 'search') input.value = '';
  else if (document.activeElement !== input) input.value = a;

  syncPlayingUI();
  if (r === 'track') mountComments(a);
  if (r === 'request') mountRequestForm();
}

/* ---------------- 사이드바 보관함 ---------------- */

function renderLibrary() {
  $('#libYears').innerHTML =
    store.years
      .map(
        (y) => `
    <a class="lib-item" href="#/year/${enc(y)}" data-nav="year:${esc(y)}">
      ${yearArt(y, 'lib-art')}
      <span class="lib-text"><span class="lib-title">${esc(y)}년</span><span class="lib-sub">곡 ${store.byYear(y).length}개</span></span>
    </a>`,
      )
      .join('') || '<p class="lib-empty">아직 곡이 없습니다</p>';
  $('#libArtists').innerHTML =
    store.artists
      .map(
        (a) => `
    <a class="lib-item" href="#/artist/${enc(a.id)}" data-nav="artist:${esc(a.id)}">
      ${coverHTML(a, 'lib-art round')}
      <span class="lib-text"><span class="lib-title">${esc(a.name)}</span><span class="lib-sub">작곡가 · 곡 ${store.byArtist(a.id).length}개</span></span>
    </a>`,
      )
      .join('') || '<p class="lib-empty">등록된 작곡가가 없습니다</p>';
}

/* ---------------- 재생 상태 → 화면 동기화 ---------------- */

function setPlayBtn(b, on) {
  if (b.dataset.on === String(on)) return;
  b.dataset.on = String(on);
  b.innerHTML = icon(on ? 'pause' : 'play');
  b.setAttribute('aria-label', on ? '일시정지' : '재생');
  b.classList.toggle('on', on);
}

function syncPlayingUI() {
  const cur = player.current;
  const playing = player.playing;
  $$('.tl-row').forEach((r) => {
    const on = !!cur && r.dataset.id === cur.id;
    r.classList.toggle('is-current', on);
    r.classList.toggle('is-playing', on && playing);
  });
  $$('[data-play-ctx]').forEach((b) => setPlayBtn(b, playing && player.contextId === b.dataset.playCtx));
  $$('[data-play-track]').forEach((b) => setPlayBtn(b, playing && cur?.id === b.dataset.playTrack));
  $$('[data-shuffle-toggle]').forEach((b) => b.classList.toggle('on', player.shuffle));
}

/* ---------------- 하단 플레이어 ---------------- */

const pb = {
  bar: $('#playerBar'), cover: $('#pbCover'), title: $('#pbTitle'), artist: $('#pbArtist'),
  play: $('#pbPlay'), prev: $('#pbPrev'), next: $('#pbNext'), shuffle: $('#pbShuffle'), repeat: $('#pbRepeat'),
  seek: $('#pbSeek'), cur: $('#pbCur'), dur: $('#pbDur'), vol: $('#pbVol'), mute: $('#pbMute'),
};
const setFill = (range) => range.style.setProperty('--p', `${(range.value / range.max) * 100}%`);

const REPEAT_LABEL = { off: '반복 끔', all: '전체 반복', one: '한 곡 반복' };

function updatePlayerBar() {
  const t = player.current;
  pb.bar.classList.toggle('idle', !t);
  if (t) {
    pb.cover.innerHTML = coverHTML(t);
    pb.title.textContent = t.title;
    pb.title.href = `#/track/${enc(t.id)}`;
    pb.artist.innerHTML = artistLinks(t);
  }
  const playing = player.playing;
  pb.play.innerHTML = icon(playing ? 'pause' : 'play');
  pb.play.setAttribute('aria-label', playing ? '일시정지' : '재생');
  pb.play.title = `${playing ? '일시정지' : '재생'} (Space)`;

  pb.shuffle.classList.toggle('on', player.shuffle);
  pb.shuffle.setAttribute('aria-pressed', String(player.shuffle));
  pb.repeat.classList.toggle('on', player.repeat !== 'off');
  pb.repeat.innerHTML = icon(player.repeat === 'one' ? 'repeatOne' : 'repeat');
  pb.repeat.title = REPEAT_LABEL[player.repeat];
  pb.repeat.setAttribute('aria-label', REPEAT_LABEL[player.repeat]);

  const a = player.audio;
  const v = a.muted ? 0 : a.volume;
  pb.mute.innerHTML = icon(v === 0 ? 'mute' : v < 0.5 ? 'volumeLow' : 'volume');
  pb.mute.setAttribute('aria-label', a.muted ? '음소거 해제' : '음소거');
  if (document.activeElement !== pb.vol) {
    pb.vol.value = Math.round(v * 100);
    setFill(pb.vol);
  }

  document.title = t && playing ? `${t.title} · ${store?.artistsOf(t).map((x) => x.name).join(', ')}` : CONFIG.siteName;
  updateMediaSession(t);
  syncPlayingUI();
}

let seeking = false;
function updateTime() {
  const d = player.duration;
  pb.dur.textContent = fmtTime(d);
  if (seeking) return;
  pb.cur.textContent = fmtTime(player.time);
  pb.seek.value = d ? Math.round((player.time / d) * 1000) : 0;
  setFill(pb.seek);
}

pb.play.addEventListener('click', () => {
  if (player.current) player.toggle();
  else if (store?.tracks.length) playContext('all');
});
pb.prev.addEventListener('click', () => player.prev());
pb.next.addEventListener('click', () => player.next());
pb.shuffle.addEventListener('click', () => player.setShuffle(!player.shuffle));
pb.repeat.addEventListener('click', () => player.cycleRepeat());
pb.mute.addEventListener('click', () => player.toggleMute());

pb.seek.addEventListener('input', () => {
  seeking = true;
  pb.cur.textContent = fmtTime((pb.seek.value / 1000) * player.duration);
  setFill(pb.seek);
});
pb.seek.addEventListener('change', () => {
  player.seek((pb.seek.value / 1000) * player.duration);
  seeking = false;
});
pb.seek.addEventListener('blur', () => (seeking = false));
pb.vol.addEventListener('input', () => {
  player.setVolume(pb.vol.value / 100);
  setFill(pb.vol);
});

player.addEventListener('change', updatePlayerBar);
player.addEventListener('time', updateTime);
player.addEventListener('error', () => toast('오디오 파일을 불러오지 못했습니다.'));

/* ---------------- 미디어 세션 (잠금 화면, 키보드 미디어 키) ---------------- */

let lastMetaId = null;
function updateMediaSession(t) {
  if (!('mediaSession' in navigator)) return;
  navigator.mediaSession.playbackState = player.playing ? 'playing' : 'paused';
  if (!t || t.id === lastMetaId) return;
  lastMetaId = t.id;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: t.title,
    artist: store.artistsOf(t).map((a) => a.name).join(', '),
    album: `${CONFIG.siteName} · ${t.year}`,
    artwork: t.cover ? [{ src: new URL(t.cover, location.href).href }] : [],
  });
}
if ('mediaSession' in navigator) {
  const handlers = {
    play: () => player.play(),
    pause: () => player.pause(),
    previoustrack: () => player.prev(),
    nexttrack: () => player.next(),
    seekto: (d) => player.seek(d.seekTime),
    seekbackward: () => player.seek(player.time - 10),
    seekforward: () => player.seek(player.time + 10),
  };
  for (const [k, fn] of Object.entries(handlers)) {
    try { navigator.mediaSession.setActionHandler(k, fn); } catch { /* 지원하지 않는 동작 */ }
  }
}

/* ---------------- 이벤트 위임 ---------------- */

document.addEventListener('click', (e) => {
  const el = e.target;
  if (!(el instanceof Element)) return;

  const ctxBtn = el.closest('[data-play-ctx]');
  if (ctxBtn) return playContext(ctxBtn.dataset.playCtx);
  const trackBtn = el.closest('[data-play-track]');
  if (trackBtn) return clickTrackById(trackBtn.dataset.playTrack);
  const shuf = el.closest('[data-shuffle-play]');
  if (shuf) return shufflePlay(shuf.dataset.shufflePlay);
  if (el.closest('[data-shuffle-toggle]')) return player.setShuffle(!player.shuffle);

  if (el.closest('a')) return; // 링크는 이동만 한다
  const row = el.closest('.tl-row');
  if (row) clickTrack(row.closest('.tracklist').dataset.ctx, Number(row.dataset.i));
});

// 마우스로 누른 버튼에 포커스가 남으면 Space 가 그 버튼을 다시 누르므로, 포커스를 주지 않는다.
document.addEventListener('mousedown', (e) => {
  if (e.target instanceof Element && e.target.closest('button')) e.preventDefault();
});

document.addEventListener('keydown', (e) => {
  const t = e.target;
  const typing = t instanceof Element && t.matches('input:not([type=range]), textarea, select, [contenteditable]');
  if (typing || e.ctrlKey || e.metaKey || e.altKey) return;

  if (t instanceof Element && t.classList.contains('tl-row') && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    clickTrack(t.closest('.tracklist').dataset.ctx, Number(t.dataset.i));
    return;
  }
  if (e.code === 'Space' && !(t instanceof Element && t.matches('button, a, input'))) {
    e.preventDefault();
    if (player.current) player.toggle();
    else if (store?.tracks.length) playContext('all');
  } else if (t instanceof Element && t.matches('input[type=range]')) {
    // 슬라이더에 포커스가 있으면 화살표 키는 슬라이더가 처리한다
  } else if (e.key === 'ArrowRight' && e.shiftKey) {
    player.next();
  } else if (e.key === 'ArrowLeft' && e.shiftKey) {
    player.prev();
  } else if (e.key === 'ArrowRight') {
    player.seek(player.time + 5);
  } else if (e.key === 'ArrowLeft') {
    player.seek(player.time - 5);
  }
});

$('#btnBack').addEventListener('click', () => history.back());
$('#btnFwd').addEventListener('click', () => history.forward());
main.addEventListener('scroll', () => $('#topbar').classList.toggle('solid', main.scrollTop > 48), { passive: true });

let searchTimer;
$('#searchInput').addEventListener('input', (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    const url = `#/search/${enc(e.target.value)}`;
    if (location.hash.startsWith('#/search')) location.replace(url);
    else location.hash = url;
  }, 150);
});

window.addEventListener('hashchange', route);

/* ---------------- 시작 ---------------- */

(async () => {
  try {
    store = await loadStore();
  } catch (err) {
    view.innerHTML = `<div class="page-plain page-body"><div class="empty">${icon('music')}<h3>곡 목록을 불러오지 못했습니다</h3><p>${esc(err.message)}</p></div></div>`;
    return;
  }
  renderLibrary();
  route();
  updatePlayerBar();
  updateTime();
})();
