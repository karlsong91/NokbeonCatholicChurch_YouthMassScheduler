// ============================================================
// parser.js — 카카오톡 투표 "항목별" 복사 텍스트 파싱
// ============================================================

// 날짜 줄 패턴: "2026년 7월 5일 일 :1명" / "2026년 7월 12일 일: 3명" 등
// 콜론 앞뒤 공백, "일" 뒤 공백 유무가 들쑤셔도 매칭되도록 유연하게 작성
const DATE_LINE_REGEX = /^(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일\s*([월화수목금토일])\s*:\s*(\d+)\s*명\s*$/;

/**
 * 카카오톡 투표 항목별 복사 텍스트를 파싱한다.
 * 반환: [{ year, month, day, weekday, count, names: [voteName, ...] }, ...]
 */
function parseKakaoVoteText(raw){
  const lines = raw.split('\n').map(l => l.trim());
  const days = [];
  let current = null;

  for(const line of lines){
    if(line === '') continue;

    const m = line.match(DATE_LINE_REGEX);
    if(m){
      if(current) days.push(current);
      current = {
        year: parseInt(m[1], 10),
        month: parseInt(m[2], 10),
        day: parseInt(m[3], 10),
        weekday: m[4],
        count: parseInt(m[5], 10),
        names: [],
      };
      continue;
    }

    // "N월 봉사 가능 일정 확인" 같은 제목 줄은 무시
    if(/봉사\s*가능\s*일정\s*확인/.test(line)) continue;

    // 날짜 줄이 아니고, 현재 진행 중인 날짜 그룹이 있다면 이름으로 처리
    if(current){
      current.names.push(line);
    }
  }
  if(current) days.push(current);

  return days;
}

/**
 * 파싱된 투표 결과를 봉사자 매핑 테이블과 대조하여
 * 매핑된 이름 / 매핑 안 된 이름을 구분해 리턴
 */
function reconcileVoteWithPeople(parsedDays, people){
  return parsedDays.map(day => {
    const resolved = day.names.map(name => {
      const person = people.find(p => p.voteName.trim() === name.trim());
      return {
        voteName: name,
        person: person || null,
        mapped: !!person,
      };
    });
    return { ...day, resolved };
  });
}
