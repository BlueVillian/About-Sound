// 사이트 설정: 저장소를 만든 뒤 아래 값을 채워 주세요. (README.md 참고)
export const CONFIG = {
  siteName: '작곡 동아리',
  siteTagline: '우리가 직접 만든 음악을 들어 보세요',

  // 댓글 저장소 (Supabase). 비워 두면 댓글 기능이 꺼진 상태로 표시됩니다.
  // anonKey 에는 "anon public" 키 또는 "publishable" 키(sb_publishable_...)를 넣습니다.
  // 절대로 service_role / secret 키를 넣지 마세요.
  supabase: {
    url: '',
    anonKey: '',
  },

  // 관리자 페이지(admin.html)에서 곡을 올릴 GitHub 저장소 기본값
  github: {
    owner: 'BlueVillian',
    repo: 'About-Sound',
    branch: 'main',
  },
};
