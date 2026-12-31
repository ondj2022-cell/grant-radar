# 지원레이더 갱신 파이프라인

## 원칙
- 공식 공고 원문(기업마당, 소상공인24, K-Startup, 고용24, 복지로, 지자체)만 근거로 한다.
- 마감일·금액·자격은 공고문에서 직접 확인. '공고 예정'은 출처와 예상 시기임을 분명히 표기.

## 절차 (매일 18:00 KST)
1. 공식 기관 공고 확인 → 신규/마감 임박/종료 공고 반영.
2. `data/grants.json` 갱신, `meta.updatedAt`·`dateLabel`·`totalGrants`·`sources` 갱신.
3. `python3 tools/validate_data.py` 실행 → 오류 0 확인.
4. 커밋·푸시 → GitHub Pages 자동 반영.

## 수익 연결
`config.js`에 애드센스 ID/슬롯, 파트너스 태그를 넣으면 광고·추천 박스가 켜진다.
