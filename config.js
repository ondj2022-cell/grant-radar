/* ============================================================================
 * 지원레이더 (Grant Radar) — 사이트 설정 파일
 * ----------------------------------------------------------------------------
 * 이 파일의 값만 채워 넣으면 애드센스 · 쿠팡 파트너스 · GA4 · 제휴 링크가
 * 즉시 활성화됩니다. 값이 비어 있으면 해당 기능은 자동으로 꺼진 상태로
 * 광고 박스는 아예 표시되지 않습니다.
 *
 * ★ 수정 후에는 반드시 새로고침(캐시 삭제: Ctrl+Shift+R)으로 확인하세요.
 * ========================================================================== */
window.GRANT_RADAR_CONFIG = {
  /* ── 사이트 기본 정보 ─────────────────────────────────────────────── */
  SITE_NAME: "지원레이더",
  // 배포 후 실제 주소로 바꾸세요. (canonical·OG·공유 링크에 사용)
  SITE_URL: "https://ondj2022-cell.github.io/grant-radar",

  /* ── Google AdSense ───────────────────────────────────────────────── */
  // 예: "ca-pub-1234567890123456"  (비워 두면 광고 박스를 표시하지 않음)
  ADSENSE_CLIENT_ID: "",
  // 애드센스 → 광고 단위 만들기에서 발급받은 슬롯 ID를 넣으세요.
  ADSENSE_SLOTS: {
    TOP_BANNER: "", // 히어로 아래 상단 배너
    INFEED: "",     // 공고 카드 사이 인피드 광고 (8개마다 1개)
    DETAIL: "",     // 상세 모달 안 광고
    BOTTOM: "",     // 리스트 하단 광고
  },

  /* ── 쿠팡 파트너스 ────────────────────────────────────────────────── */
  // true + COUPANG_PARTNERS_TAG 를 채우면 쿠팡 파트너스 추천 박스가 켜지고
  // 제휴 링크(AFFILIATE_URL_MAP·productKey 딥링크·lptag 검색 링크)에 sponsored가 붙습니다.
  COUPANG_PARTNERS_ENABLED: true,
  // 쿠팡 파트너스 → 내 정보 → 계정관리에서 확인하는 추적 코드(lptag). 예: "AF1234567"
  COUPANG_PARTNERS_TAG: "AF9746612",
  COUPANG_DISCLOSURE_TEXT:
    "이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.",
  // 상품 ID(productKey)가 있을 때 자동으로 만들어지는 딥링크 형식 (쿠팡 파트너스 공식 형식)
  COUPANG_DEEPLINK_TEMPLATE:
    "https://link.coupang.com/re/AFFSDP?lptag={tag}&pageKey={productKey}",
  // 추천 상품 id 별로 직접 발급받은 제휴 링크(단축 링크 등)를 1:1 매핑합니다. (가장 우선 적용)
  // 예: "book-cert": "https://link.coupang.com/a/abcdXYZ"
  AFFILIATE_URL_MAP: {},
  // 상품이 없을 때 쓰는 쿠팡 검색 URL. lptag(파트너스 추적 코드)가 붙어 있어
  // 제휴 링크로 동작하며 sponsored 가 적용됩니다. {tag} 는 아래 태그로 치환됩니다.
  COUPANG_SEARCH_TEMPLATE: "https://www.coupang.com/np/search?q={query}&channel=user&lptag={tag}",
  // 국비지원·자격증·창업 준비 맥락에서 자연스러운 추천 카드 (선택형).
  // COUPANG_PARTNERS_ENABLED=true 일 때만 상세 모달에 '광고' 박스로 노출됩니다.
  // productKey / AFFILIATE_URL_MAP 이 없으면 lptag 가 붙은 쿠팡 검색 결과로 연결합니다.
  // 목록 인피드 광고(카드 12개마다 1개, 최대 3개)도 이 항목들을 회전해 보여줍니다.
  AFFILIATE_ITEMS: [
    {
      id: "book-cert",
      title: "국비지원·자격증 대비 수험서·교재",
      desc: "국민내일배움카드로 듣는 과정의 필기·실기 대비 도서를 미리 준비해 두면 수업 따라가기가 쉬워집니다.",
      emoji: "📘",
      query: "자격증 수험서",
      productKey: null
    },
    {
      id: "laptop-stand",
      title: "노트북 거치대·쿨링패드",
      desc: "6개월 KDT·온라인 훈련처럼 하루 종일 노트북을 쓰는 과정에 필요한 액세서리.",
      emoji: "💻",
      query: "노트북 거치대",
      productKey: null
    },
    {
      id: "bookkeeping",
      title: "소상공인 장부·가계부",
      desc: "매출 증빙과 경영진단 준비, 부가세·종합소득세 정리를 위한 장부 노트.",
      emoji: "🧾",
      query: "장부 노트",
      productKey: null
    },
    {
      id: "usb-drive",
      title: "서류 보관 USB·외장메모리",
      desc: "사업계획서·증빙서류를 PDF로 정리해 제출할 때 챙겨 두면 편한 저장장치.",
      emoji: "💾",
      query: "USB 메모리",
      productKey: null
    }
  ],

  /* ── Google Analytics 4 ───────────────────────────────────────────── */
  // 예: "G-XXXXXXXXXX"  (비워 두면 GA 스크립트를 불러오지 않습니다)
  GA4_MEASUREMENT_ID: "",

  /* ── 운영 · 저장소 설정 ───────────────────────────────────────────── */
  // 전용 문의 이메일 개설 후 입력 (비워 두면 문의 이메일을 노출하지 않습니다)
  CONTACT_EMAIL: "",
  DATA_PATH: "data/grants.json",          // 자동 수집 스크립트가 갈아끼울 JSON 경로
  BOOKMARK_STORAGE_KEY: "grantRadar.bookmarks.v1",
  THEME_STORAGE_KEY: "grantRadar.theme",
};
