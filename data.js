// ============================================================
// data.js — localStorage 기반 데이터 저장소
// ============================================================

const STORAGE_KEYS = {
  PEOPLE: 'msched_people_v1',
  DATES: 'msched_dates_v1',
  ASSIGNMENTS: 'msched_assignments_v1',
  PRESETS: 'msched_presets_v1',
  NOTICE_FOOTER: 'msched_notice_footer_v1',
  LAST_VOTE_RAW: 'msched_last_vote_raw_v1',
  PEOPLE_SHEET_URL: 'msched_people_sheet_url_v1',
};

const POSITIONS = [
  { key: 'narration', label: '해설' },
  { key: 'reading1', label: '독서1' },
  { key: 'reading2', label: '독서2' },
  { key: 'acolyte_big', label: '대복사' },
  { key: 'acolyte_small', label: '소복사' },
];

const NOTICE_POSITION_LABELS = {
  narration: '해설',
  reading1: '제1독서',
  reading2: '제2독서',
  acolyte_big: '대복사',
  acolyte_small: '소복사',
};

const DEFAULT_FOOTER = `🔔 봉사일정 관련 변동 발생 시 대체자와 협의 후 단장(부재시 부단장)에게 알리기
🔔 모든 봉사자는 미사 30분 전 도착 및 준비
🔔 복사는 무늬 없는 흰색(베이지/아이보리 등 연한 색 가능) 상하의 착용
🔔 미사 15분 전, 소복사는 제대초 켜기
🔔 봉헌성가 중 제대 앞 봉헌바구니 정리를 위해 복사가 이동할 때, 소복사-대복사 순으로 내려오기
(이전처럼 소복사가 제대를 빙 둘러가지 않음)
🔔 대복사는 영성체 예식 때 수녀님 따라 이동
대성전 가운데 문 ➡️ 5층(수녀님 기다리기) ➡️ 대성전 좌측 문 ➡️ 대성전 좌측 통로를 통해 제대 앞`;

const Store = {
  // ---------- 공통 ----------
  _get(key, fallback){
    try{
      const raw = localStorage.getItem(key);
      if(raw === null) return fallback;
      return JSON.parse(raw);
    }catch(e){
      console.error('Store read error', key, e);
      return fallback;
    }
  },
  _set(key, value){
    try{
      localStorage.setItem(key, JSON.stringify(value));
    }catch(e){
      console.error('Store write error', key, e);
    }
  },

  // ---------- 봉사자 ----------
  getPeople(){ return this._get(STORAGE_KEYS.PEOPLE, []); },
  savePeople(list){ this._set(STORAGE_KEYS.PEOPLE, list); },

  addPerson(person){
    const list = this.getPeople();
    list.push(person);
    this.savePeople(list);
    return person;
  },
  updatePerson(id, patch){
    const list = this.getPeople();
    const idx = list.findIndex(p => p.id === id);
    if(idx >= 0){
      list[idx] = { ...list[idx], ...patch };
      this.savePeople(list);
    }
  },
  removePerson(id){
    const list = this.getPeople().filter(p => p.id !== id);
    this.savePeople(list);
  },
  findPersonByVoteName(voteName){
    const list = this.getPeople();
    return list.find(p => p.voteName.trim() === voteName.trim());
  },

  // ---------- 날짜(전례력) ----------
  getDates(){ return this._get(STORAGE_KEYS.DATES, []); },
  saveDates(list){ this._set(STORAGE_KEYS.DATES, list); },

  // ---------- 투표 가능자 매핑 (날짜 id -> [voteName,...]) ----------
  getDateAvailability(){ return this._get('msched_date_avail_v1', {}); },
  saveDateAvailability(map){ this._set('msched_date_avail_v1', map); },

  // ---------- 배정 결과 ----------
  getAssignments(){ return this._get(STORAGE_KEYS.ASSIGNMENTS, {}); },
  saveAssignments(map){ this._set(STORAGE_KEYS.ASSIGNMENTS, map); },

  // ---------- 프리셋 ----------
  getPresets(){ return this._get(STORAGE_KEYS.PRESETS, []); },
  savePresets(list){ this._set(STORAGE_KEYS.PRESETS, list); },

  // ---------- 안내 문구(현재) ----------
  getNoticeFooter(){ return this._get(STORAGE_KEYS.NOTICE_FOOTER, DEFAULT_FOOTER); },
  saveNoticeFooter(text){ this._set(STORAGE_KEYS.NOTICE_FOOTER, text); },

  // ---------- 마지막 투표 원문 ----------
  getLastVoteRaw(){ return this._get(STORAGE_KEYS.LAST_VOTE_RAW, ''); },
  saveLastVoteRaw(text){ this._set(STORAGE_KEYS.LAST_VOTE_RAW, text); },

  // ---------- 봉사자 명부 구글시트 URL ----------
  getPeopleSheetUrl(){ return this._get(STORAGE_KEYS.PEOPLE_SHEET_URL, ''); },
  savePeopleSheetUrl(url){ this._set(STORAGE_KEYS.PEOPLE_SHEET_URL, url); },
};

function uid(prefix){
  return (prefix || 'id') + '_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
}
