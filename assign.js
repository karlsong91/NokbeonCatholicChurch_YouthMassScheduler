// ============================================================
// assign.js — 자동 배정 알고리즘
//
// 규칙:
// 1) "가능하다고 투표한 일자 수"가 적은 사람부터 우선 배치 대상으로 삼는다.
//    (단, 적어도 하나의 날짜에는 투표한 사람만 대상)
// 2) 각 사람은 자신이 가능한 포지션 중에서만 배정될 수 있다.
// 3) 같은 사람이 "연속된 날짜"에 "같은 포지션"으로 배정되지 않도록 한다.
// 4) 한 사람이 같은 날 두 포지션에 중복 배정되지 않는다.
// 5) 가능일자 적은 사람 우선 배치 후, 남은 슬롯은 나머지 사람들로 채운다.
// ============================================================

/**
 * @param {Array} dates - 배정 대상 날짜 목록 (시간순 정렬됨), 각 항목에 id, year/month/day 포함
 * @param {Object} availability - { dateId: [voteName, ...] }
 * @param {Array} people - [{ id, voteName, noticeName, positions: {narration:true,...} }]
 * @returns {Object} assignments - { dateId: { narration: personId|null, reading1: ..., ... } }
 */
function autoAssign(dates, availability, people){
  const sortedDates = [...dates].sort((a,b) => {
    return new Date(a.year, a.month-1, a.day) - new Date(b.year, b.month-1, b.day);
  });

  // 사람별 가능 날짜 수 계산 (투표한 날짜 기준)
  const peopleById = {};
  people.forEach(p => peopleById[p.id] = p);

  function resolvePersonIdsForDate(dateId){
    const names = availability[dateId] || [];
    const ids = [];
    names.forEach(name => {
      const person = people.find(p => p.voteName.trim() === name.trim());
      if(person) ids.push(person.id);
    });
    return ids;
  }

  // 각 사람의 가능 일자 수
  const availCountByPerson = {};
  people.forEach(p => availCountByPerson[p.id] = 0);
  sortedDates.forEach(d => {
    resolvePersonIdsForDate(d.id).forEach(pid => {
      availCountByPerson[pid] = (availCountByPerson[pid] || 0) + 1;
    });
  });

  // 적어도 하나의 날짜에는 투표한 사람만 대상
  const eligiblePeopleIds = people
    .filter(p => availCountByPerson[p.id] > 0)
    .map(p => p.id)
    .sort((a,b) => availCountByPerson[a] - availCountByPerson[b]); // 적은 사람 우선

  // 결과 구조 초기화
  const assignments = {};
  sortedDates.forEach(d => { assignments[d.id] = {}; POSITIONS.forEach(pos => assignments[d.id][pos.key] = null); });

  // 마지막으로 각 사람이 배정된 (날짜 인덱스, 포지션) 기록 — 연속 동일 포지션 방지용
  const lastAssignedPosition = {}; // personId -> { dateIndex, positionKey }
  // 이번 라운드에서 각 사람이 이미 배정된 날짜(같은 날 중복 방지)
  const assignedDateOfPerson = {}; // personId -> Set(dateId)
  people.forEach(p => assignedDateOfPerson[p.id] = new Set());

  // 전체 배정 횟수(공정성 보조 지표) — 너무 한 사람에게 몰리지 않도록
  const totalAssignedCount = {};
  people.forEach(p => totalAssignedCount[p.id] = 0);

  function canAssign(personId, dateIndex, positionKey, dateId){
    const person = peopleById[personId];
    if(!person) return false;
    if(!person.positions || !person.positions[positionKey]) return false; // 가능 포지션 아님
    if(assignedDateOfPerson[personId].has(dateId)) return false; // 같은 날 중복 금지

    // 연속 날짜에서 동일 포지션 금지: 바로 이전 배정 대상 날짜(인덱스-1)에서
    // 같은 사람이 같은 포지션이었는지 체크
    const last = lastAssignedPosition[personId];
    if(last && last.dateIndex === dateIndex - 1 && last.positionKey === positionKey){
      return false;
    }
    return true;
  }

  function doAssign(personId, dateIndex, positionKey, dateId){
    assignments[dateId][positionKey] = personId;
    assignedDateOfPerson[personId].add(dateId);
    lastAssignedPosition[personId] = { dateIndex, positionKey };
    totalAssignedCount[personId] = (totalAssignedCount[personId] || 0) + 1;
  }

  // ---------- 1단계: 가능일자 적은 사람부터 우선 배치 ----------
  // 각 사람에 대해, 자신이 가능한 날짜들을 순회하며 가능한 포지션 슬롯에 배치 시도
  eligiblePeopleIds.forEach(personId => {
    sortedDates.forEach((d, dateIndex) => {
      const availableIds = resolvePersonIdsForDate(d.id);
      if(!availableIds.includes(personId)) return;
      if(assignedDateOfPerson[personId].has(d.id)) return; // 이미 이 날 배정됨

      // 이 사람이 가능한 포지션 중 비어있는 것을 찾는다 (포지션 순서대로)
      for(const pos of POSITIONS){
        if(assignments[d.id][pos.key] !== null) continue; // 이미 채워짐
        if(canAssign(personId, dateIndex, pos.key, d.id)){
          doAssign(personId, dateIndex, pos.key, d.id);
          break;
        }
      }
    });
  });

  // ---------- 2단계: 남은 빈 슬롯을 나머지 가능 인원으로 채움 ----------
  // 빈 슬롯이 있는 날짜를 순회하며, 그 날 가능한 사람 중 아직 배정 안 된 사람을
  // "총 배정 횟수가 적은 사람" 우선으로 배치
  sortedDates.forEach((d, dateIndex) => {
    for(const pos of POSITIONS){
      if(assignments[d.id][pos.key] !== null) continue;

      const availableIds = resolvePersonIdsForDate(d.id)
        .filter(pid => !assignedDateOfPerson[pid].has(d.id))
        .filter(pid => canAssign(pid, dateIndex, pos.key, d.id))
        .sort((a,b) => (totalAssignedCount[a]||0) - (totalAssignedCount[b]||0));

      if(availableIds.length > 0){
        doAssign(availableIds[0], dateIndex, pos.key, d.id);
      }
    }
  });

  return assignments;
}
