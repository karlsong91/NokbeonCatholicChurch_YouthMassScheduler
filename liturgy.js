// ============================================================
// liturgy.js — 가톨릭굿뉴스 매일미사 월력에서 주일/의무대축일 추출
// VERSION: step3-own-proxy
// ============================================================
const LITURGY_JS_VERSION = 'step3-own-proxy';

// Cloudflare Worker 주소 (배포 후 여기에 붙여넣기). 비워두면 기존 공개 프록시만 사용.
// 예: 'https://liturgy-proxy.내계정.workers.dev'
const LITURGY_PROXY_URL = 'https://liturgy-proxy.karl-song91.workers.dev/';

// 한국 가톨릭 의무축일(고정) — 자동 추정 시 우선 후보로 표시
// 매년 거의 동일하나 사목력 조정이 있을 수 있어 "추천 표시"로만 사용하고
// 최종 확정은 사용자가 체크하도록 한다.
const HOLY_DAYS_OF_OBLIGATION_HINTS = [
  { month: 1, day: 1, name: '천주의 성모 마리아 대축일' },
  { month: 8, day: 15, name: '성모 승천 대축일' },
  { month: 11, day: 1, name: '모든 성인 대축일' },
  { month: 12, day: 25, name: '주님 성탄 대축일' },
];

const LITURGY_COLOR_MAP = {
  '녹': { code: 'green', hex: '#3F7D58', label: '녹색' },
  '백': { code: 'white', hex: '#C7C2B4', label: '백색' },
  '홍': { code: 'red', hex: '#9B3B3B', label: '홍색' },
  '자': { code: 'purple', hex: '#6B5294', label: '자색' },
  '흑': { code: 'black', hex: '#3A3A3A', label: '흑색' },
};

function detectLiturgyColor(text){
  const m = text.match(/\(([녹백홍자흑])\)/);
  if(m) return LITURGY_COLOR_MAP[m[1]];
  return { code: 'green', hex: '#3F7D58', label: '미상' };
}

/**
 * 가톨릭굿뉴스 매일미사 월력 HTML을 DOMParser로 파싱한다.
 * 정규식으로 HTML 구조를 추정하지 않고, 실제 DOM을 순회하여
 * "21일(일)" 같은 날짜 패턴을 가진 요소를 찾아 그 안의 링크 텍스트를 추출한다.
 * 이 방식은 사이트의 구체적인 class/id 마크업이 바뀌어도, 날짜 텍스트 패턴이
 * 유지되는 한 계속 동작하도록 설계되었다.
 */
function parseGoodNewsHtml(html, year, month){
  const results = [];
  const dateLineRegex = /^(\d{1,2})일\(([월화수목금토일])\)/;

  let doc;
  try{
    const parser = new DOMParser();
    doc = parser.parseFromString(html, 'text/html');
  }catch(e){
    logFetchDebug({ step: 'dom-parse', status: 'failed', error: e.message });
    return results;
  }

  // 날짜 텍스트 패턴("21일(일)...")을 포함하는 모든 요소를 후보로 수집.
  // 보통 <li> 단위로 한 줄씩 들어있을 가능성이 높지만, 혹시 다른 태그(div, p 등)일 수도
  // 있으므로 li/div/p/span 전체를 후보로 넓게 잡고 중복(부모-자식 모두 매칭)은 아래에서 정리한다.
  const candidateTags = ['li', 'div', 'p', 'span', 'dd', 'td'];
  const candidates = [];
  candidateTags.forEach(tag => {
    doc.querySelectorAll(tag).forEach(el => candidates.push(el));
  });

  logFetchDebug({ step: 'dom-parse', status: 'candidates-found', count: candidates.length });

  // 같은 날짜 줄이 부모/자식 요소 양쪽에서 매칭되는 중복을 막기 위해,
  // "이 요소의 직계 텍스트(자식 요소 제외)가 날짜 패턴으로 시작하는 것"만 인정한다.
  const matchedDays = new Map(); // day -> {weekday, links}

  candidates.forEach(el => {
    // 1차: 이 요소의 가장 앞쪽 텍스트 노드만 확인 (자식 요소의 텍스트까지 합쳐진 el.textContent 전체를 쓰면
    // 상위 요소에서 같은 매칭이 중복 발생하므로, 첫 텍스트 노드 기준으로 좁힌다)
    let firstText = '';
    for(const node of el.childNodes){
      if(node.nodeType === 3){ // TEXT_NODE
        firstText += node.textContent;
      }else{
        break; // 첫 비텍스트 노드(보통 <a>) 만나면 중단
      }
    }
    firstText = firstText.trim();
    let m = firstText.match(dateLineRegex);

    // 2차: 1차에서 못 찾았다면, 날짜 텍스트가 <span> 등 별도 요소로 감싸진 경우를 대비해
    // 이 요소 바로 안의 첫 자식 요소(엘리먼트)의 텍스트도 확인한다.
    // 단, el.textContent 전체(모든 자손 포함)를 그대로 쓰면 부모 요소에서도 매칭되어
    // 중복이 발생하므로, "첫 자식 요소 하나"의 textContent까지만 확인하는 것으로 범위를 한정한다.
    if(!m){
      const firstElementChild = el.firstElementChild;
      if(firstElementChild){
        const combined = (firstElementChild.textContent || '').trim();
        const mm = combined.match(dateLineRegex);
        if(mm) m = mm;
      }
    }

    if(!m) return;

    const day = parseInt(m[1], 10);
    const weekdayChar = m[2];

    // 이미 더 바깥쪽(부모) 요소에서 같은 day가 잡혔다면 더 안쪽 요소가 보통 더 정확하므로 덮어쓰되,
    // 같은 day에 대해 링크 개수가 더 적은(즉 더 좁은 범위) 쪽을 우선한다.
    const linkEls = el.querySelectorAll('a');
    const linkTexts = Array.from(linkEls).map(a => a.textContent.trim()).filter(Boolean);

    if(linkTexts.length === 0) return; // 링크가 없는 요소는 날짜 헤더가 아닌 것으로 판단

    const existing = matchedDays.get(day);
    if(!existing || linkTexts.length < existing.links.length){
      matchedDays.set(day, { weekday: weekdayChar, links: linkTexts });
    }
  });

  logFetchDebug({ step: 'dom-parse', status: 'days-matched', count: matchedDays.size, days: Array.from(matchedDays.keys()) });

  matchedDays.forEach((info, day) => {
    const { weekday: weekdayChar, links } = info;
    const isSunday = weekdayChar === '일';

    // 한국어 항목만(한글이 포함된 것) 선택
    const koreanItems = links.filter(t => /[가-힣]/.test(t));
    if(koreanItems.length === 0) return;

    // 주일 + 대축일 후보만 추림
    let candidatesText = koreanItems.filter(t => t.includes('주일') || t.includes('대축일'));

    // 일요일인데도 "주일"/"대축일" 텍스트가 없는 경우가 있다 — 신심 미사 명칭이
    // 정식 주일명보다 먼저 표시되는 경우(예: "한국 성직자들의 수호자 ... - 신심 미사")가
    // 실제로 확인되었기 때문에, 이런 날을 통째로 누락시키지 않도록 일요일이면
    // 첫 번째 한국어 항목을 그대로 후보로 채택한다(전야미사 텍스트만 아니면).
    if(candidatesText.length === 0 && isSunday){
      candidatesText = koreanItems.filter(t => !t.includes('전야'));
    }
    if(candidatesText.length === 0) return;

    // 전야미사 등은 제외
    const finalCandidates = candidatesText.filter(t => !t.includes('전야'));
    if(finalCandidates.length === 0) return;

    // 우선순위: 대축일 > 주일 (같은 날 여러 항목이면 대축일을 메인으로)
    finalCandidates.sort((a,b) => {
      const aMain = a.includes('대축일') ? 0 : 1;
      const bMain = b.includes('대축일') ? 0 : 1;
      return aMain - bMain;
    });

    const mainText = finalCandidates[0];
    const color = detectLiturgyColor(mainText);
    const cleanTitle = mainText.replace(/^\([가-힣]\)/, '').trim();
    const isHolyDay = cleanTitle.includes('대축일');

    results.push({
      id: uid('d'),
      year, month, day,
      weekday: weekdayChar,
      title: cleanTitle,
      colorCode: color.code,
      colorHex: color.hex,
      isSunday,
      isHolyDay,
      source: 'auto',
      include: isSunday || isHolyDay,
    });
  });

  results.sort((a, b) => a.day - b.day);
  return results;
}

// 진단 로그 — 각 단계의 시도/결과를 기록해 화면에서 확인 가능하게 함
function resetFetchDebugLog(){
  window.__fetchDebugLog = [];
}
function logFetchDebug(entry){
  if(!window.__fetchDebugLog) window.__fetchDebugLog = [];
  window.__fetchDebugLog.push({ time: new Date().toISOString(), ...entry });
}

// CORS 우회용 fetch — 1차로 직접 시도, 실패 시 복수 프록시를 순서대로 재시도
async function fetchWithFallback(url){
  // ---- 1단계: 직접 fetch ----
  try{
    logFetchDebug({ step: 'direct', status: 'trying', url });
    const res = await fetch(url, { mode: 'cors' });
    if(res.ok){
      const text = await res.text();
      logFetchDebug({ step: 'direct', status: 'success', httpStatus: res.status, length: text.length, preview: text.slice(0, 500) });
      return text;
    }
    logFetchDebug({ step: 'direct', status: 'http-error', httpStatus: res.status });
    throw new Error('status ' + res.status);
  }catch(e){
    logFetchDebug({ step: 'direct', status: 'failed', error: e.message });
  }

  // ---- 2단계: 프록시들을 순서대로 시도 ----
  const proxies = [
    ...(LITURGY_PROXY_URL ? [{ name: 'own-worker', build: (u) => LITURGY_PROXY_URL + '?url=' + encodeURIComponent(u), unwrap: null }] : []),
    { name: 'corsproxy.io', build: (u) => 'https://corsproxy.io/?url=' + encodeURIComponent(u), unwrap: null },
    { name: 'allorigins.win(raw)', build: (u) => 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u), unwrap: null },
    { name: 'allorigins.win(get/json)', build: (u) => 'https://api.allorigins.win/get?url=' + encodeURIComponent(u), unwrap: (text) => {
        try{ return JSON.parse(text).contents; }catch(e){ return null; }
      }
    },
  ];

  for(const proxy of proxies){
    const proxyUrl = proxy.build(url);
    try{
      logFetchDebug({ step: proxy.name, status: 'trying', url: proxyUrl });
      const res2 = await fetch(proxyUrl);
      if(!res2.ok){
        logFetchDebug({ step: proxy.name, status: 'http-error', httpStatus: res2.status });
        continue;
      }
      let text2 = await res2.text();
      logFetchDebug({ step: proxy.name, status: 'response-received', httpStatus: res2.status, length: text2.length, preview: text2.slice(0, 500) });

      if(proxy.unwrap){
        const unwrapped = proxy.unwrap(text2);
        if(unwrapped === null){
          logFetchDebug({ step: proxy.name, status: 'unwrap-failed' });
          continue;
        }
        text2 = unwrapped;
        logFetchDebug({ step: proxy.name, status: 'unwrapped', length: text2.length, preview: text2.slice(0, 500) });
      }

      // 응답이 실제로 우리가 찾는 패턴(요일 괄호 포함 날짜 줄)을 담고 있는지 최소 확인
      if(!/\d{1,2}일\([월화수목금토일]\)/.test(text2)){
        logFetchDebug({ step: proxy.name, status: 'pattern-not-found' });
        continue;
      }

      logFetchDebug({ step: proxy.name, status: 'success' });
      return text2;
    }catch(e){
      logFetchDebug({ step: proxy.name, status: 'failed', error: e.message });
    }
  }

  logFetchDebug({ step: 'all', status: 'all-failed' });
  throw new Error('직접 요청과 모든 프록시가 실패했습니다.');
}

/**
 * 가져온 본문이 실제로 요청한 연/월의 데이터인지 검증한다.
 * 이 사이트는 서버 세션 상태에 따라 간헐적으로 직전에 조회했던 다른 달/일 페이지를
 * 반환하는 경우가 확인되었기 때문에, 결과를 그대로 신뢰하지 않고 자체 검증한다.
 * 검증 방법: 파싱된 날짜들의 요일이 실제 해당 연/월/일의 요일과 일치하는지 확인.
 */
function verifyLiturgyResult(parsed, year, month){
  if(parsed.length === 0) return { valid: false, reason: 'empty' };

  const weekdayMap = ['일','월','화','수','목','금','토'];
  let mismatchCount = 0;

  parsed.forEach(item => {
    const actualWeekday = weekdayMap[new Date(year, month - 1, item.day).getDay()];
    if(actualWeekday !== item.weekday) mismatchCount++;
  });

  // 절반 이상 요일이 안 맞으면 다른 달/페이지 데이터가 섞여온 것으로 판단
  if(mismatchCount > parsed.length / 2){
    return { valid: false, reason: 'weekday-mismatch' };
  }
  return { valid: true };
}

async function fetchLiturgyMonth(year, month){
  resetFetchDebugLog();
  logFetchDebug({ step: 'version-check', status: 'ok', version: LITURGY_JS_VERSION });
  const mm = String(month).padStart(2, '0');
  const targetDate = `${year}-${mm}-01`;
  const url = `https://maria.catholic.or.kr/mi_pr/missa/missa.asp?schcode=&mode=month&goMonth=${targetDate}&missatype=DA`;

  const html = await fetchWithFallback(url);
  logFetchDebug({ step: 'html-received', status: 'ok', length: html.length });

  const parsed = parseGoodNewsHtml(html, year, month);
  logFetchDebug({ step: 'parse', status: 'done', parsedCount: parsed.length, parsedSample: parsed.slice(0,3) });

  // 이 사이트는 서버 세션 상태에 따라 요청한 달과 다른 데이터를 반환하는 경우가
  // 있어, 받은 데이터가 실제로 요청한 연/월과 일치하는지 자체 검증한다.
  const verification = verifyLiturgyResult(parsed, year, month);
  logFetchDebug({ step: 'verify', status: verification.valid ? 'valid' : 'invalid', reason: verification.reason });
  if(!verification.valid){
    const err = new Error('사이트에서 요청한 월과 다른 데이터를 반환했어요. 새로고침 후 다시 시도해주세요.');
    err.code = 'MONTH_MISMATCH';
    throw err;
  }

  return parsed;
}
