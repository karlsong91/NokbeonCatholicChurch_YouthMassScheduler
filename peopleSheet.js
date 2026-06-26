// ============================================================
// peopleSheet.js — 구글시트(ref_csv 게시본)에서 봉사자 명부를 읽어온다.
//
// 이 시트가 "진실의 원천"이며, 포지션(가능한 봉사 종류) 수정은
// 오직 구글시트에서만 한다. 앱은 읽기만 하고 절대 시트에 쓰지 않는다.
//
// 기대하는 컬럼: ID, Name, VoteName, 독서, 대복사, 소복사, 해설
// (향로복사, 향합복사 컬럼이 있어도 무시한다)
// ============================================================

const PEOPLE_SHEET_VERSION = 'people-sheet-v1';

/**
 * 쉼표 구분 CSV 한 줄을 셀 배열로 분리한다.
 * 따옴표로 감싸진 셀 안의 쉼표는 분리하지 않는다(간단한 RFC4180 지원).
 */
function parseCsvLine(line){
  const cells = [];
  let cur = '';
  let inQuotes = false;
  for(let i = 0; i < line.length; i++){
    const ch = line[i];
    if(inQuotes){
      if(ch === '"'){
        if(line[i+1] === '"'){ cur += '"'; i++; }
        else { inQuotes = false; }
      }else{
        cur += ch;
      }
    }else{
      if(ch === '"'){ inQuotes = true; }
      else if(ch === ','){ cells.push(cur); cur = ''; }
      else{ cur += ch; }
    }
  }
  cells.push(cur);
  return cells.map(c => c.trim());
}

/**
 * CSV 전체 텍스트를 파싱해서 사람 목록으로 변환한다.
 * 컬럼 순서가 바뀌어도 헤더 이름으로 매칭하므로 안전하다.
 */
function parsePeopleCsv(csvText){
  const lines = csvText.split(/\r?\n/).filter(l => l.trim() !== '');
  if(lines.length === 0) return [];

  const header = parseCsvLine(lines[0]);
  const colIndex = {};
  header.forEach((h, i) => { colIndex[h.trim()] = i; });

  const requiredCols = ['Name', 'VoteName', '독서', '대복사', '소복사', '해설'];
  const missing = requiredCols.filter(c => !(c in colIndex));
  if(missing.length > 0){
    const err = new Error('시트에 필요한 컬럼이 없어요: ' + missing.join(', '));
    err.code = 'MISSING_COLUMNS';
    throw err;
  }

  const toBool = (v) => (v || '').trim().toUpperCase() === 'T';

  const people = [];
  for(let i = 1; i < lines.length; i++){
    const cells = parseCsvLine(lines[i]);
    const get = (col) => (cells[colIndex[col]] || '').trim();

    const noticeName = get('Name');
    const voteName = get('VoteName');
    if(!noticeName && !voteName) continue; // 빈 행은 건너뜀

    const readingOk = toBool(get('독서'));

    people.push({
      id: uid('p'),
      voteName: voteName || noticeName,
      noticeName: noticeName || voteName,
      positions: {
        narration: toBool(get('해설')),
        reading1: readingOk,
        reading2: readingOk, // 시트에는 독서1/2 구분이 없어 같은 값을 그대로 적용
        acolyte_big: toBool(get('대복사')),
        acolyte_small: toBool(get('소복사')),
      },
      source: 'sheet', // 구글시트에서 불러온 데이터임을 표시 (수동 추가와 구분)
    });
  }
  return people;
}

/**
 * 구글시트 CSV를 가져와서 사람 목록으로 변환한다.
 * liturgy.js의 fetchWithFallback(CORS 우회 + 프록시 재시도)을 재사용한다.
 */
async function fetchPeopleFromSheet(sheetUrl){
  if(!sheetUrl || !sheetUrl.trim()){
    const err = new Error('구글시트 CSV 게시 URL이 설정되어 있지 않아요.');
    err.code = 'NO_URL';
    throw err;
  }
  const csvText = await fetchWithFallback(sheetUrl.trim());
  const people = parsePeopleCsv(csvText);
  if(people.length === 0){
    const err = new Error('시트에서 사람을 한 명도 찾지 못했어요.');
    err.code = 'EMPTY';
    throw err;
  }
  return people;
}
