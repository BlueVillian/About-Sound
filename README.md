# 작곡 동아리 음악 사이트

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

## 3. 관리자 설정

`js/config.js` 의 `github.owner`, `github.repo` 를 채워 두면 관리자 페이지에 자동으로 입력됩니다.

관리자 권한은 **이 저장소에 쓰기 권한이 있는 GitHub 토큰**입니다. 관리자마다 각자 토큰을 만듭니다.

1. GitHub → Settings → Developer settings → **Fine-grained personal access tokens → Generate new token**
2. Repository access: **Only select repositories** → 이 저장소
3. Repository permissions → **Contents: Read and write**
4. `https://<사용자명>.github.io/<저장소명>/admin.html` 에서 토큰을 넣고 연결합니다.

다른 부원을 관리자로 추가하려면 저장소 **Settings → Collaborators** 에서 초대한 뒤, 그 사람이 자기 토큰을 만들면 됩니다.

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
