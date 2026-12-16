# About Sound 음악 사이트

GitHub Pages에 그대로 올릴 수 있는 정적 사이트입니다. 빌드 과정이 없습니다.

- 홈 / 전체 곡 / 작곡가별 / 연도별 / 검색 / 곡 상세(댓글)
- 곡을 한 번 클릭하면 재생하고, 재생 중인 곡을 다시 클릭하면 일시정지합니다.
- 하단 플레이어: 재생·일시정지, 이전·다음 곡, 랜덤 재생, 반복(끔 → 전체 반복 → 한 곡 반복), 구간 이동, 볼륨
- 키보드: `Space` 재생/일시정지, `←` `→` 5초 이동, `Shift + ←/→` 이전/다음 곡
- 관리자 페이지(`admin.html`)에서 곡과 작곡가를 올리고 수정·삭제합니다.
- 댓글은 로그인 없이 이름을 직접 적어서 남깁니다. (Supabase에 저장)

## 폴더 구조

```
index.html        사이트
admin.html        관리자 페이지
js/config.js      ★ 사이트 이름, Supabase, GitHub 저장소 설정
data/tracks.json  곡 목록 (관리자 페이지가 자동으로 수정)
data/artists.json 작곡가 목록 (관리자 페이지가 자동으로 수정)
audio/ covers/ artists/   업로드한 파일 (관리자 페이지가 자동으로 생성)
supabase.sql      댓글 테이블 생성 SQL
```

## 1. GitHub에 올리고 Pages 켜기

1. GitHub에서 새 저장소를 만듭니다. (예: `club-music`, **Public**)
2. 이 폴더 내용을 저장소에 push 합니다.
3. 저장소 **Settings → Pages → Build and deployment**
   - Source: **Deploy from a branch**
   - Branch: **main** / **/(root)** → Save
4. 1~2분 뒤 `https://<사용자명>.github.io/<저장소명>/` 에서 사이트가 열립니다.

## 2. 댓글 설정 (Supabase, 무료)

1. https://supabase.com 에서 프로젝트를 만듭니다.
2. 대시보드 **SQL Editor** 에 `supabase.sql` 내용을 붙여 넣고 **Run** 합니다.
3. **Project Settings → API** (또는 API Keys) 에서 다음 두 값을 복사합니다.
   - Project URL (`https://xxxx.supabase.co`)
   - `anon` `public` 키 또는 `sb_publishable_...` 키
4. `js/config.js` 의 `supabase.url`, `supabase.anonKey` 에 넣고 push 합니다.

> `service_role` / `secret` 키는 절대 넣지 마세요. 사이트 코드는 누구나 볼 수 있습니다.

부적절한 댓글은 Supabase 대시보드 **Table Editor → comments** 에서 행을 지우면 됩니다.

### 음악 제작 · 분석 신청서

같은 `supabase.sql` 이 `requests` 테이블도 만듭니다. 사이트의 **음악 제작 · 분석 신청** 버튼(사이드바, 홈 배너, 작곡가 페이지)으로 들어온 신청서가 여기에 쌓입니다.

- 유형: `production`(음악 제작 요청) / `analysis`(분석 요청)
- 신청자 이름, 답변받을 이메일, 원하는 작곡가, 유튜브 링크(최대 5개), 내용, 희망 일정
- 방문자는 **제출만** 할 수 있고 조회는 막혀 있습니다. 신청 내용은 대시보드 **Table Editor → requests** 에서 확인합니다.
- `status` 열(`new` / `in_progress` / `done` / `rejected`)과 `admin_note` 열로 진행 상황을 관리할 수 있습니다.
- 처리가 끝난 신청서는 개인정보 보호를 위해 삭제해 주세요. (신청서에 그렇게 안내되어 있습니다)
- 새 신청서를 메일로 받고 싶다면 Supabase **Database → Webhooks** 나 Zapier 같은 도구를 연결하면 됩니다.

> 이미 예전 `supabase.sql` 을 실행했다면 파일 전체를 다시 실행해도 됩니다. (기존 댓글은 유지됩니다)

### 신청서를 Google 폼으로 받기 (Supabase 없이)

Supabase를 설정하지 않아도 Google 폼으로 신청을 받을 수 있습니다.

1. [Google 폼](https://forms.google.com)에서 폼을 만듭니다. 음악 제작 요청과 분석 요청을 따로 만들어도 되고, 폼 하나로 둘 다 받아도 됩니다.
2. 질문은 사이트 신청 페이지에 안내된 항목에 맞춰 넣습니다.
   - 음악 제작 요청: 게임 이름, 신청자/팀 이름, 답변받을 이메일, 원하는 작곡가, 게임 플레이 영상·트레일러·참고 음악 링크, 게임 소개와 원하는 음악, 희망 일정
   - 분석 요청: 분석할 곡 또는 게임 이름, 신청자/팀 이름, 답변받을 이메일, 원하는 작곡가, 분석할 음악의 유튜브 링크, 궁금한 점
3. 폼의 **보내기 → 링크(🔗)** 탭에서 주소를 복사합니다.
4. `js/config.js` 의 `requestForms` 에 넣고 push 합니다. 같은 폼을 두 칸에 모두 넣어도 됩니다.

```js
requestForms: {
  production: 'https://forms.gle/....', // 음악 제작 요청
  analysis: 'https://forms.gle/....',   // 분석 요청
},
```

주소를 넣은 유형은 사이트의 신청 버튼(사이드바, 홈 배너, 작곡가 페이지)을 누르면 새 탭에서 바로 폼이 열리고, 비워 둔 유형은 Supabase 신청서를 씁니다.
사이드바와 모바일 메뉴의 **신청** 버튼은 음악 제작 요청 폼으로 연결됩니다.
응답은 Google 폼의 **응답** 탭(또는 연결한 스프레드시트)에서 확인합니다.

### 작곡가 이메일

관리자 페이지의 작곡가 추가·수정 화면에서 이메일을 적으면 작곡가 페이지에 메일 링크로 공개되고, 신청서에서 그 작곡가를 고르면 "직접 메일 보내기" 안내도 함께 표시됩니다. 공개되는 주소이므로 스팸이 걱정되면 동아리 활동용 주소를 쓰는 것을 권장합니다.

## 3. 관리자 설정

`js/config.js` 의 `github.owner`, `github.repo` 를 채워 두면 관리자 페이지에 자동으로 입력됩니다.

관리자 권한은 **이 저장소에 쓰기 권한이 있는 GitHub 토큰**입니다. 관리자마다 각자 토큰을 만듭니다.

1. GitHub → Settings → Developer settings → **Fine-grained personal access tokens → Generate new token**
2. Repository access: **Only select repositories** → 이 저장소
3. Repository permissions → **Contents: Read and write**
4. `https://<사용자명>.github.io/<저장소명>/admin.html` 에서 토큰을 넣고 연결합니다.

### 업로드 비밀번호 (부원들이 GitHub 계정 없이 업로드하기)

1. 운영자가 위 방법으로 만든 토큰으로 관리자 페이지에 연결합니다. (관리자 페이지의 "운영자: GitHub 토큰으로 연결하기"를 펼칩니다)
2. 맨 아래 **업로드 비밀번호 설정**에서 12자 이상의 비밀번호를 저장합니다.
3. 1~2분 뒤부터 부원들은 `admin.html` 에서 그 비밀번호만 입력하면 업로드할 수 있습니다.

동작 방식과 주의할 점:

- 토큰을 비밀번호로 암호화(PBKDF2 + AES-GCM)해서 `data/upload-key.json` 에 저장합니다. 이 파일은 공개되지만 비밀번호 없이는 토큰을 꺼낼 수 없습니다.
- 반대로 비밀번호를 아는 사람은 누구나 곡을 올리고 지울 수 있습니다. 추측하기 어려운 비밀번호를 쓰고, 부원이 바뀌거나 활동이 끝나면 비밀번호를 다시 설정해 주세요.
- 비밀번호를 바꿔도 예전 비밀번호를 알던 사람이 토큰을 미리 꺼내 두었을 수 있습니다. 확실하게 막으려면 GitHub에서 토큰을 삭제하고 새 토큰으로 비밀번호를 다시 설정합니다.
- 토큰이 만료되면 비밀번호 로그인도 실패합니다. 새 토큰으로 연결해서 비밀번호를 다시 저장하면 됩니다.
- 실수로 지워진 곡은 저장소 커밋 기록에서 되살릴 수 있습니다.

GitHub 계정이 있는 부원을 관리자로 추가하려면 저장소 **Settings → Collaborators** 에서 초대한 뒤, 그 사람이 자기 토큰을 만들면 됩니다.

### 곡 올리기

1. 작곡가를 먼저 추가합니다. (이름, 사진, 소개, 링크)
2. 곡 업로드에서 제목·작곡가·연도·오디오 파일을 고르고 업로드합니다.
3. 저장하면 저장소에 커밋되고, 1~2분 뒤 사이트에 반영됩니다.

### 용량 주의

- GitHub 파일 하나는 100MB, Pages 사이트 전체는 1GB 정도가 권장 한도입니다.
- WAV 대신 **MP3 (192~320kbps)** 로 올리면 곡당 5~12MB 정도라서 수십~100곡 이상 올릴 수 있습니다.
- 커버/프로필 이미지는 업로드할 때 자동으로 줄여서 저장합니다.

## 직접 데이터 편집하기 (선택)

관리자 페이지 없이 파일을 직접 넣어도 됩니다.

`data/artists.json`
```json
[{ "id": "a1", "name": "홍길동", "bio": "소개", "links": ["https://soundcloud.com/..."], "image": "artists/a1.jpg" }]
```

`data/tracks.json`
```json
[{ "id": "t1", "title": "곡 제목", "artists": ["a1"], "year": 2026, "date": "2026-12-06",
   "description": "", "audio": "audio/t1.mp3", "cover": "covers/t1.jpg", "duration": 204 }]
```

## 로컬에서 미리 보기

ES 모듈을 사용하므로 파일을 더블클릭하면 열리지 않습니다. 이 폴더에서 아래 명령을 실행한 뒤 `http://localhost:8000` 을 엽니다.

```
python -m http.server 8000
```

(이 간이 서버는 구간 이동(Range 요청)을 지원하지 않아서 로컬에서는 탐색 바가 동작하지 않을 수 있습니다. GitHub Pages에서는 정상 동작합니다.)
