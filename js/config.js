// 사이트 설정: 저장소를 만든 뒤 아래 값을 채워 주세요. (README.md 참고)
export const CONFIG = {
  siteName: 'About Sound',
  siteTagline: '우리가 직접 만든 음악을 들어 보세요',

  // 댓글 저장소 (Supabase). 비워 두면 댓글 기능이 꺼진 상태로 표시됩니다.
  // anonKey 에는 "anon public" 키 또는 "publishable" 키(sb_publishable_...)를 넣습니다.
  // 절대로 service_role / secret 키를 넣지 마세요.
  supabase: {
    url: '',
    anonKey: '',
  },

  // 음악 제작 · 분석 신청을 Google 폼으로 받으려면 폼 주소를 넣습니다.
  // Google 폼 → 보내기 → 링크(🔗) 탭에서 복사한 주소(https://forms.gle/... 또는 https://docs.google.com/forms/...)
  // 주소를 넣은 유형은 Google 폼으로 연결되고, 비워 둔 유형은 아래 Supabase 신청서를 씁니다.
  requestForms: {
    production: 'https://docs.google.com/forms/d/e/1FAIpQLSekWK5Ws8w6u187Ft6mNUCwIstZjYjbapiid0h9yPY3m376qA/viewform', // 음악 제작 요청
    analysis: 'https://docs.google.com/forms/d/e/1FAIpQLSekWK5Ws8w6u187Ft6mNUCwIstZjYjbapiid0h9yPY3m376qA/viewform', // 분석 요청
  },

  // 관리자 페이지(admin.html)에서 곡을 올릴 GitHub 저장소 기본값
  github: {
    owner: 'BlueVillian',
    repo: 'About-Sound',
    branch: 'main',
  },
};
