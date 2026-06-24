// ============================================================
// liturgy.js — 가톨릭굿뉴스 매일미사 월력에서 주일/의무대축일 추출
// ============================================================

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

// "21일(일) [(녹)연중 제12주일](...)" 형태의 마크다운 라인을 파싱
function parseGoodNewsMarkdown(markdown, year, month){
  const results = [];
  const lineRegex = /^- (\d{1,2})일\(([월화수목금토일])\)\s*(.+)$/;
  const lines = markdown.split('\n');

  for(const line of lines){
    const m = line.match(lineRegex);
    if(!m) continue;
    const day = parseInt(m[1], 10);
    const weekdayChar = m[2];
    const rest = m[3];

    // 모든 [텍스트](링크) 항목 추출 — 한국어/영어 두 개 또는 그 이상이 있을 수 있음
    const linkItems = [];
    const linkRegex = /\[([^\]]+)\]\([^)]+\)/g;
    let lm;
    while((lm = linkRegex.exec(rest)) !== null){
      linkItems.push(lm[1]);
    }
    // 한국어 항목만(한글이 포함된 것) 선택
    const koreanItems = linkItems.filter(t => /[가-힣]/.test(t));

    if(koreanItems.length === 0) continue;

    // 주일 + 대축일 후보만 추림: "주일" 포함 OR "대축일" 포함
    const candidates = koreanItems.filter(t => t.includes('주일') || t.includes('대축일'));
    if(candidates.length === 0) continue;

    // 전야미사 등은 제외
    const finalCandidates = candidates.filter(t => !t.includes('전야'));
    if(finalCandidates.length === 0) continue;

    // 우선순위: 대축일 > 주일 (같은 날 여러 항목이면 대축일을 메인으로)
    finalCandidates.sort((a,b) => {
      const aMain = a.includes('대축일') ? 0 : 1;
      const bMain = b.includes('대축일') ? 0 : 1;
      return aMain - bMain;
    });

    const mainText = finalCandidates[0];
    const color = detectLiturgyColor(mainText);
    // "(녹)연중 제12주일" → "연중 제12주일" 만 추출
    const cleanTitle = mainText.replace(/^\([가-힣]\)/, '').trim();
    const isHolyDay = cleanTitle.includes('대축일');
    const isSunday = weekdayChar === '일';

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
      include: isSunday || isHolyDay, // 기본 포함 여부
    });
  }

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
  resetFetchDebugLog();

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
  const mm = String(month).padStart(2, '0');
  const targetDate = `${year}-${mm}-01`;
  const url = `https://maria.catholic.or.kr/mi_pr/missa/missa.asp?schcode=&mode=month&goMonth=${targetDate}&missatype=DA`;

  const html = await fetchWithFallback(url);

  // HTML에서 본문 텍스트 추출이 필요하므로, 마크다운이 아닌 raw HTML에서
  // "- 21일(일) [(녹)연중 제12주일](...)" 형태 그대로 들어있는지 확인하고,
  // 혹시 HTML 태그로 감싸진 경우를 대비해 a 태그 패턴도 같이 지원한다.
  let workText = html;

  // a 태그 -> [text](href) 형태로 단순 변환 (혹시 raw HTML이 온 경우 대비)
  if(/<a\s/i.test(html)){
    workText = html.replace(/<a [^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>/g, '[$2]($1)');
    // li 단위 줄바꿈 보정
    workText = workText.replace(/<li[^>]*>/g, '\n- ').replace(/<\/li>/g, '');
    workText = workText.replace(/<[^>]+>/g, '');
  }

  const parsed = parseGoodNewsMarkdown(workText, year, month);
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
