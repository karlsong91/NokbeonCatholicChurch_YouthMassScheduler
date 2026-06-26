// ============================================================
// app.js — 메인 앱 로직
// ============================================================

let state = {
  dates: Store.getDates(),
  people: Store.getPeople(),
  availability: Store.getDateAvailability(),
  assignments: Store.getAssignments(),
};

function toast(msg, isErr){
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.toggle('show', true);
  el.style.borderColor = isErr ? 'var(--danger)' : 'var(--line)';
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 2400);
}

// ---------------------------------------------------------
// 탭 전환
// ---------------------------------------------------------
function initTabs(){
  document.querySelectorAll('.tab').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.panel').forEach(p => p.classList.add('hidden'));
      btn.classList.add('active');
      document.getElementById('tab-' + btn.dataset.tab).classList.remove('hidden');
      if(btn.dataset.tab === 'assign') renderAssignBoard();
      if(btn.dataset.tab === 'notice') renderNoticePreview();
      if(btn.dataset.tab === 'people') renderPeopleTable();
    });
  });
}

function updateMonthLabel(){
  const el = document.getElementById('monthLabel');
  const year = parseInt(document.getElementById('yearInput').value, 10);
  const month = parseInt(document.getElementById('monthInput').value, 10);
  if(!year || !month){ el.textContent = '월을 선택하세요'; return; }
  el.textContent = `${year}년 ${month}월 봉사 일정`;
}

// ---------------------------------------------------------
// 1. 전례력 탭
// ---------------------------------------------------------
function renderDateList(){
  const container = document.getElementById('dateList');
  container.innerHTML = '';

  const year = parseInt(document.getElementById('yearInput').value, 10);
  const month = parseInt(document.getElementById('monthInput').value, 10);

  // 화면에는 현재 선택된 연/월의 날짜만 표시한다. 다른 달의 날짜는
  // state.dates에 그대로 보존되어, 그 달을 다시 선택하면 다시 나타난다.
  const datesForThisMonth = state.dates.filter(d => d.year === year && d.month === month);

  if(datesForThisMonth.length === 0){
    container.innerHTML = '<p class="empty-hint">이 달에는 아직 날짜가 없어요. 위에서 "자동으로 가져오기"를 눌러보세요.</p>';
    return;
  }

  const sorted = [...datesForThisMonth].sort((a,b) => a.day - b.day);

  sorted.forEach(d => {
    const card = document.createElement('div');
    card.className = 'date-card';
    card.style.setProperty('--lit-color', colorHexFor(d.colorCode));
    card.dataset.id = d.id;

    const mm = String(d.month).padStart(2,'0');
    const dd = String(d.day).padStart(2,'0');

    card.innerHTML = `
      <div class="date-num">${dd}<small>${mm}월 · ${d.weekday}</small></div>
      <div class="date-info">
        <div class="date-title-row">
          <span class="date-title">${escapeHtml(d.title)}</span>
          <span class="liturgy-color-chip" style="color:${colorHexFor(d.colorCode)}">${colorLabelFor(d.colorCode)}</span>
          ${d.include ? '' : '<span class="liturgy-color-chip" style="color:var(--text-faint)">제외됨</span>'}
        </div>
        <div class="date-meta">${d.isHolyDay ? '의무대축일 후보' : (d.isSunday ? '주일' : '평일')} · ${d.source === 'auto' ? '자동 추출' : '직접 추가'}</div>
        <div class="date-edit-fields">
          <input type="text" class="edit-title" value="${escapeAttr(d.title)}" placeholder="전례 명칭">
          <select class="edit-color">
            ${Object.entries(LITURGY_COLOR_MAP).map(([k,v]) => `<option value="${v.code}" ${v.code===d.colorCode?'selected':''}>${v.label}</option>`).join('')}
          </select>
          <select class="edit-day">
            ${Array.from({length:31},(_,i)=>i+1).map(n=>`<option value="${n}" ${n===d.day?'selected':''}>${n}일</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="date-actions">
        <button class="icon-btn edit-btn" title="수정">✎</button>
        <button class="icon-btn toggle-btn" title="${d.include ? '배정 대상에서 제외' : '배정 대상에 포함'}">${d.include ? '✓' : '＋'}</button>
        <button class="icon-btn danger del-btn" title="삭제">✕</button>
      </div>
    `;
    container.appendChild(card);

    card.querySelector('.edit-btn').addEventListener('click', () => {
      const editing = card.classList.toggle('editing');
      if(!editing){
        // 저장
        const title = card.querySelector('.edit-title').value.trim();
        const colorCode = card.querySelector('.edit-color').value;
        const day = parseInt(card.querySelector('.edit-day').value, 10);
        const target = state.dates.find(x => x.id === d.id);
        target.title = title || target.title;
        target.colorCode = colorCode;
        target.day = day;
        target.source = 'manual-edit';
        Store.saveDates(state.dates);
        renderDateList();
        updateMonthLabel();
      }
    });

    card.querySelector('.toggle-btn').addEventListener('click', () => {
      const target = state.dates.find(x => x.id === d.id);
      target.include = !target.include;
      Store.saveDates(state.dates);
      renderDateList();
    });

    card.querySelector('.del-btn').addEventListener('click', () => {
      if(!confirm('이 날짜를 삭제할까요?')) return;
      state.dates = state.dates.filter(x => x.id !== d.id);
      Store.saveDates(state.dates);
      renderDateList();
    });
  });
}

function colorHexFor(code){
  const entry = Object.values(LITURGY_COLOR_MAP).find(v => v.code === code);
  return entry ? entry.hex : '#3F7D58';
}
function colorLabelFor(code){
  const entry = Object.values(LITURGY_COLOR_MAP).find(v => v.code === code);
  return entry ? entry.label : '녹색';
}

async function handleFetchLiturgy(){
  const year = parseInt(document.getElementById('yearInput').value, 10);
  const month = parseInt(document.getElementById('monthInput').value, 10);
  const statusEl = document.getElementById('fetchStatus');
  const btn = document.getElementById('fetchLiturgyBtn');
  const debugBtn = document.getElementById('showDebugBtn');
  const debugPanel = document.getElementById('debugPanel');

  statusEl.textContent = '전례력을 불러오는 중...';
  statusEl.className = 'status-line';
  btn.disabled = true;
  debugBtn.classList.add('hidden');
  debugPanel.classList.add('hidden');

  try{
    const result = await fetchLiturgyMonth(year, month);
    if(result.length === 0){
      statusEl.textContent = '해당 월에서 주일/대축일을 찾지 못했어요. 직접 추가해주세요.';
      statusEl.className = 'status-line err';
    }else{
      // 같은 연/월 기존 자동 데이터는 교체, 수동 추가분은 유지
      state.dates = state.dates.filter(d => !(d.year === year && d.month === month && d.source === 'auto'));
      state.dates.push(...result);
      Store.saveDates(state.dates);
      statusEl.textContent = `${result.length}개 날짜를 가져왔어요. 의무대축일 후보는 직접 확인 후 포함 여부를 정해주세요.`;
      statusEl.className = 'status-line ok';
      renderDateList();
      updateMonthLabel();
    }
  }catch(e){
    console.error(e);
    if(e.code === 'MONTH_MISMATCH'){
      statusEl.textContent = e.message + ' (이 사이트는 가끔 직전에 조회한 다른 달 데이터를 반환할 수 있어요. 잠시 후 다시 시도해보세요.)';
    }else{
      statusEl.textContent = '불러오기에 실패했어요(네트워크 또는 차단). 직접 추가 기능으로 입력해주세요.';
    }
    statusEl.className = 'status-line err';
  }finally{
    btn.disabled = false;
    // 평소(정상 작동 시)에는 진단 버튼을 숨기고, 실패했을 때만 노출한다.
    // 진단 로그 자체는 계속 수집해두므로, 다음에 비슷한 문제가 생기면 바로 활용 가능하다.
    const isErrorState = statusEl.classList.contains('err');
    if(isErrorState && window.__fetchDebugLog && window.__fetchDebugLog.length > 0){
      debugBtn.classList.remove('hidden');
    }
  }
}

function renderDebugPanel(){
  const debugPanel = document.getElementById('debugPanel');
  const log = window.__fetchDebugLog || [];
  if(log.length === 0){
    debugPanel.textContent = '진단 로그가 없어요.';
  }else{
    const versionLine = `[liturgy.js 버전: ${typeof LITURGY_JS_VERSION !== 'undefined' ? LITURGY_JS_VERSION : '(버전 정보 없음 - 캐시된 옛 파일일 가능성)'}]\n\n`;
    debugPanel.textContent = versionLine + log.map((entry, i) => {
      const lines = [`[${i+1}] step=${entry.step} status=${entry.status}`];
      Object.keys(entry).forEach(k => {
        if(['step','status','time'].includes(k)) return;
        let val = entry[k];
        if(typeof val === 'object') val = JSON.stringify(val);
        lines.push(`    ${k}: ${val}`);
      });
      return lines.join('\n');
    }).join('\n\n');
  }
  debugPanel.classList.toggle('hidden');
}

function handleAddDateManually(){
  const year = parseInt(document.getElementById('yearInput').value, 10);
  const month = parseInt(document.getElementById('monthInput').value, 10);
  const day = prompt('날짜(일)를 입력하세요. 예: 5');
  if(!day) return;
  const dayNum = parseInt(day, 10);
  if(isNaN(dayNum) || dayNum < 1 || dayNum > 31){ toast('올바른 날짜를 입력해주세요.', true); return; }

  const weekdayChar = ['일','월','화','수','목','금','토'][new Date(year, month-1, dayNum).getDay()];
  const titleInput = prompt('전례 명칭을 입력하세요. 예: 연중 제12주일');
  const title = titleInput || '미정';

  const newDate = {
    id: uid('d'),
    year, month, day: dayNum,
    weekday: weekdayChar,
    title,
    colorCode: 'green',
    colorHex: '#3F7D58',
    isSunday: weekdayChar === '일',
    isHolyDay: title.includes('대축일'),
    source: 'manual',
    include: true,
  };
  state.dates.push(newDate);
  Store.saveDates(state.dates);
  renderDateList();
  updateMonthLabel();
  toast('날짜를 추가했어요.');
}

// ---------------------------------------------------------
// 2. 봉사자 탭
// ---------------------------------------------------------
function renderPeopleTable(){
  const tbody = document.getElementById('peopleTableBody');
  const emptyHint = document.getElementById('peopleEmptyHint');
  tbody.innerHTML = '';

  if(state.people.length === 0){
    emptyHint.style.display = 'block';
    return;
  }
  emptyHint.style.display = 'none';

  state.people.forEach(p => {
    const isFromSheet = p.source === 'sheet';
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${isFromSheet ? escapeHtml(p.voteName) : `<input type="text" class="f-voteName" value="${escapeAttr(p.voteName)}">`}</td>
      <td>${isFromSheet ? escapeHtml(p.noticeName) : `<input type="text" class="f-noticeName" value="${escapeAttr(p.noticeName)}" placeholder="이름 세례명">`}</td>
      ${POSITIONS.map(pos => `<td class="chk"><input type="checkbox" class="f-pos" data-pos="${pos.key}" ${p.positions[pos.key] ? 'checked' : ''} ${isFromSheet ? 'disabled title="구글시트에서만 수정할 수 있어요"' : ''}></td>`).join('')}
      <td>${isFromSheet ? '<span class="badge">명부</span>' : '<button class="icon-btn danger del-person-btn">✕</button>'}</td>
    `;
    tbody.appendChild(tr);

    if(isFromSheet) return; // 시트 출신은 모든 입력이 읽기 전용이라 이벤트 바인딩 불필요

    tr.querySelector('.f-voteName').addEventListener('change', e => {
      Store.updatePerson(p.id, { voteName: e.target.value.trim() });
      state.people = Store.getPeople();
    });
    tr.querySelector('.f-noticeName').addEventListener('change', e => {
      Store.updatePerson(p.id, { noticeName: e.target.value.trim() });
      state.people = Store.getPeople();
    });
    tr.querySelectorAll('.f-pos').forEach(chk => {
      chk.addEventListener('change', () => {
        // 클로저로 캡처된 p.positions는 이 행을 처음 그릴 때의 스냅샷이라,
        // 같은 사람의 체크박스를 연속으로 여러 개 클릭하면 이전 클릭 결과가 반영되기 전의
        // 옛 positions를 기준으로 다시 계산되어 앞서 체크한 항목이 사라지는 문제가 있었다.
        // 매번 Store에서 그 사람의 최신 positions를 다시 읽어와 그 위에 patch한다.
        const latest = Store.getPeople().find(person => person.id === p.id);
        const basePositions = latest ? latest.positions : p.positions;
        const positions = { ...basePositions, [chk.dataset.pos]: chk.checked };
        Store.updatePerson(p.id, { positions });
        state.people = Store.getPeople();
      });
    });
    tr.querySelector('.del-person-btn').addEventListener('click', () => {
      if(!confirm(`'${p.noticeName || p.voteName}'님을 삭제할까요?`)) return;
      Store.removePerson(p.id);
      state.people = Store.getPeople();
      renderPeopleTable();
    });
  });
}

function handleAddPerson(){
  const positions = {};
  POSITIONS.forEach(pos => positions[pos.key] = false);
  const person = {
    id: uid('p'),
    voteName: '',
    noticeName: '',
    positions,
    source: 'manual', // 수동 추가 - 이 사람만 앱에서 직접 포지션 체크 가능
  };
  Store.addPerson(person);
  state.people = Store.getPeople();
  renderPeopleTable();
}

async function handleFetchPeopleSheet(){
  const urlInput = document.getElementById('peopleSheetUrlInput');
  const statusEl = document.getElementById('peopleSheetStatus');
  const btn = document.getElementById('fetchPeopleSheetBtn');
  const debugBtn = document.getElementById('showPeopleSheetDebugBtn');
  const debugPanel = document.getElementById('peopleSheetDebugPanel');

  const url = urlInput.value.trim();
  if(!url){ statusEl.textContent = '구글시트 CSV 게시 URL을 입력해주세요.'; statusEl.className = 'status-line err'; return; }

  Store.savePeopleSheetUrl(url);
  statusEl.textContent = '시트를 불러오는 중...';
  statusEl.className = 'status-line';
  btn.disabled = true;
  debugBtn.classList.add('hidden');
  debugPanel.classList.add('hidden');

  try{
    const sheetPeople = await fetchPeopleFromSheet(url);

    // 기존에 "수동 추가"한 사람(시트에 없는 임시 봉사자)은 그대로 보존하고,
    // "시트 출신" 사람만 이번에 새로 가져온 내용으로 통째로 교체한다.
    const manualPeople = state.people.filter(p => p.source !== 'sheet');
    state.people = [...sheetPeople, ...manualPeople];
    Store.savePeople(state.people);

    statusEl.textContent = `명부에서 ${sheetPeople.length}명을 불러왔어요.`;
    statusEl.className = 'status-line ok';
    renderPeopleTable();
  }catch(e){
    console.error(e);
    if(e.code === 'MISSING_COLUMNS'){
      statusEl.textContent = e.message;
    }else if(e.code === 'EMPTY'){
      statusEl.textContent = '시트는 불러왔지만 사람이 한 명도 없어요. 시트 내용을 확인해주세요.';
    }else{
      statusEl.textContent = '불러오기에 실패했어요. URL이 올바른지, "웹에 게시"가 되어 있는지 확인해주세요.';
    }
    statusEl.className = 'status-line err';
    if(window.__fetchDebugLog && window.__fetchDebugLog.length > 0){
      debugBtn.classList.remove('hidden');
    }
  }finally{
    btn.disabled = false;
  }
}

function renderPeopleSheetDebugPanel(){
  const debugPanel = document.getElementById('peopleSheetDebugPanel');
  const log = window.__fetchDebugLog || [];
  if(log.length === 0){
    debugPanel.textContent = '진단 로그가 없어요.';
  }else{
    debugPanel.textContent = log.map((entry, i) => {
      const lines = [`[${i+1}] step=${entry.step} status=${entry.status}`];
      Object.keys(entry).forEach(k => {
        if(['step','status','time'].includes(k)) return;
        let val = entry[k];
        if(typeof val === 'object') val = JSON.stringify(val);
        lines.push(`    ${k}: ${val}`);
      });
      return lines.join('\n');
    }).join('\n\n');
  }
  debugPanel.classList.toggle('hidden');
}

function handleImportExportPeople(){
  const action = confirm('확인을 누르면 내보내기(클립보드 복사), 취소를 누르면 가져오기를 진행합니다.');
  if(action){
    const text = JSON.stringify(state.people, null, 2);
    navigator.clipboard.writeText(text).then(() => toast('봉사자 목록을 클립보드에 복사했어요.'));
  }else{
    const text = prompt('가져올 JSON 텍스트를 붙여넣으세요.');
    if(!text) return;
    try{
      const list = JSON.parse(text);
      if(!Array.isArray(list)) throw new Error('형식 오류');
      state.people = list;
      Store.savePeople(list);
      renderPeopleTable();
      toast('봉사자 목록을 가져왔어요.');
    }catch(e){
      toast('가져오기에 실패했어요. JSON 형식을 확인해주세요.', true);
    }
  }
}

// ---------------------------------------------------------
// 3. 투표 입력 탭
// ---------------------------------------------------------
let lastParsedDays = [];

function handleParseVote(){
  const raw = document.getElementById('voteRawInput').value;
  if(!raw.trim()){ toast('붙여넣은 텍스트가 없어요.', true); return; }

  Store.saveLastVoteRaw(raw);
  const parsed = parseKakaoVoteText(raw);
  const statusEl = document.getElementById('voteStatus');

  if(parsed.length === 0){
    statusEl.textContent = '날짜 패턴을 찾지 못했어요. 형식을 확인해주세요. (예: 2026년 7월 5일 일 :1명)';
    statusEl.className = 'status-line err';
    document.getElementById('voteResultCard').classList.add('hidden');
    return;
  }

  lastParsedDays = reconcileVoteWithPeople(parsed, state.people);
  statusEl.textContent = `${parsed.length}개 날짜를 분석했어요.`;
  statusEl.className = 'status-line ok';

  renderVoteResult();

  // availability 자동 반영(매핑된 이름 기준 voteName 그대로 저장 - 추후 매핑 변경에도 견고)
  const dateMap = {};
  lastParsedDays.forEach(day => {
    const matched = state.dates.find(d => d.year === day.year && d.month === day.month && d.day === day.day);
    if(matched){
      dateMap[matched.id] = day.names;
    }
  });
  state.availability = { ...state.availability, ...dateMap };
  Store.saveDateAvailability(state.availability);
}

function renderVoteResult(){
  const card = document.getElementById('voteResultCard');
  const list = document.getElementById('voteResultList');
  const badge = document.getElementById('voteSummaryBadge');
  card.classList.remove('hidden');
  list.innerHTML = '';

  const totalUnmapped = lastParsedDays.reduce((acc, d) => acc + d.resolved.filter(r => !r.mapped).length, 0);
  badge.textContent = totalUnmapped > 0 ? `매핑 필요 ${totalUnmapped}건` : '모두 매핑됨';
  badge.style.color = totalUnmapped > 0 ? 'var(--danger)' : 'var(--green)';

  lastParsedDays.forEach(day => {
    const matched = state.dates.find(d => d.year === day.year && d.month === day.month && d.day === day.day);
    const dayDiv = document.createElement('div');
    dayDiv.className = 'vote-result-day';
    const dateLabel = `${day.month}/${String(day.day).padStart(2,'0')}(${day.weekday}) — ${day.count}명`;
    const matchNote = matched ? '' : ' <span style="color:var(--danger)">· 전례력에 없는 날짜</span>';

    dayDiv.innerHTML = `<div class="vote-result-day-head">${dateLabel}${matchNote}</div>`;
    const chipWrap = document.createElement('div');

    day.resolved.forEach(r => {
      const chip = document.createElement('span');
      chip.className = 'vote-name-chip' + (r.mapped ? '' : ' unmapped');
      chip.innerHTML = r.mapped
        ? `${escapeHtml(r.person.noticeName || r.person.voteName)}`
        : `${escapeHtml(r.voteName)} <button class="mini-link">등록</button>`;
      if(!r.mapped){
        chip.querySelector('.mini-link').addEventListener('click', () => {
          const noticeName = prompt(`'${r.voteName}'님의 공지용 이름(이름+세례명)을 입력하세요.\n(이미 구글시트 명부에 있는 분이라면, 시트의 VoteName 칸을 이 닉네임으로 맞춰서 다시 불러오는 걸 추천해요.)`);
          if(!noticeName) return;
          const positions = {};
          POSITIONS.forEach(pos => positions[pos.key] = false);
          const person = { id: uid('p'), voteName: r.voteName, noticeName: noticeName.trim(), positions, source: 'manual' };
          Store.addPerson(person);
          state.people = Store.getPeople();
          toast(`'${noticeName}'님을 등록했어요. 봉사자 탭에서 가능 포지션을 지정해주세요.`);
          renderVoteResult();
        });
      }
      chipWrap.appendChild(chip);
    });
    dayDiv.appendChild(chipWrap);
    list.appendChild(dayDiv);
  });
}

// ---------------------------------------------------------
// 4. 배정 탭
// ---------------------------------------------------------
function renderAssignBoard(){
  const board = document.getElementById('assignBoard');
  board.innerHTML = '';

  const year = parseInt(document.getElementById('yearInput').value, 10);
  const month = parseInt(document.getElementById('monthInput').value, 10);

  const includedDates = state.dates
    .filter(d => d.year === year && d.month === month && d.include)
    .sort((a,b) => a.day - b.day);

  if(includedDates.length === 0){
    board.innerHTML = '<p class="empty-hint">배정할 날짜가 없어요. 전례력 탭에서 날짜를 포함시켜주세요.</p>';
    return;
  }

  includedDates.forEach(d => {
    const card = document.createElement('div');
    card.className = 'assign-card';
    const mm = String(d.month).padStart(2,'0');
    const dd = String(d.day).padStart(2,'0');

    card.innerHTML = `
      <div class="assign-card-head">
        <span class="lit-chip" style="--lit-color:${colorHexFor(d.colorCode)}; background:${colorHexFor(d.colorCode)}"></span>
        <span class="ac-date">${mm}/${dd}</span>
        <span class="ac-title">${escapeHtml(d.title)}</span>
      </div>
      <div class="assign-slots">
        ${POSITIONS.map(pos => `
          <div class="assign-slot">
            <span class="slot-label">${pos.label}</span>
            <select class="slot-select" data-date="${d.id}" data-pos="${pos.key}">
              <option value="">— 미배정 —</option>
              ${availablePeopleOptionsFor(d.id, pos.key)}
            </select>
          </div>
        `).join('')}
      </div>
    `;
    board.appendChild(card);
  });

  // select 값 채우기 + 변경 이벤트
  document.querySelectorAll('.slot-select').forEach(sel => {
    const dateId = sel.dataset.date;
    const posKey = sel.dataset.pos;
    const assignedId = (state.assignments[dateId] || {})[posKey];
    if(assignedId) sel.value = assignedId;
    if(!assignedId) sel.classList.add('empty-warn'); else sel.classList.remove('empty-warn');

    sel.addEventListener('change', () => {
      if(!state.assignments[dateId]) state.assignments[dateId] = {};
      state.assignments[dateId][posKey] = sel.value || null;
      Store.saveAssignments(state.assignments);
      sel.classList.toggle('empty-warn', !sel.value);
    });
  });
}

function availablePeopleOptionsFor(dateId, posKey){
  // 그 날짜에 가능하다고 투표한 사람 중, 해당 포지션 가능자 우선 정렬해서 표시
  // 단, 모든 등록된 사람도 옵션엔 노출(수동 보정 위해) — 투표자는 상단 그룹, 그 외는 하단
  const availableNames = state.availability[dateId] || [];
  const availablePeople = state.people.filter(p => availableNames.includes(p.voteName));
  const otherPeople = state.people.filter(p => !availableNames.includes(p.voteName));

  const renderOpt = p => `<option value="${p.id}">${escapeHtml(p.noticeName || p.voteName)}${p.positions[posKey] ? '' : ' (포지션 미설정)'}</option>`;

  let html = '';
  if(availablePeople.length > 0){
    html += `<optgroup label="이 날 투표함">${availablePeople.map(renderOpt).join('')}</optgroup>`;
  }
  if(otherPeople.length > 0){
    html += `<optgroup label="기타">${otherPeople.map(renderOpt).join('')}</optgroup>`;
  }
  return html;
}

function handleRunAssign(){
  const year = parseInt(document.getElementById('yearInput').value, 10);
  const month = parseInt(document.getElementById('monthInput').value, 10);
  const includedDates = state.dates.filter(d => d.year === year && d.month === month && d.include);
  if(includedDates.length === 0){ toast('배정할 날짜가 없어요.', true); return; }
  if(state.people.length === 0){ toast('등록된 봉사자가 없어요.', true); return; }

  const result = autoAssign(includedDates, state.availability, state.people);
  state.assignments = { ...state.assignments, ...result };
  Store.saveAssignments(state.assignments);
  renderAssignBoard();

  const totalSlots = includedDates.length * POSITIONS.length;
  let filled = 0;
  Object.values(result).forEach(dayAssign => {
    Object.values(dayAssign).forEach(v => { if(v) filled++; });
  });
  document.getElementById('assignStatus').textContent = `${filled} / ${totalSlots} 슬롯 배정 완료`;
  toast('자동 배정을 실행했어요. 필요한 부분은 직접 수정해주세요.');
}

function handleResetAssign(){
  if(!confirm('이번 달의 배정을 초기화할까요?')) return;
  const year = parseInt(document.getElementById('yearInput').value, 10);
  const month = parseInt(document.getElementById('monthInput').value, 10);
  const datesThisMonth = state.dates.filter(d => d.year === year && d.month === month);
  datesThisMonth.forEach(d => { delete state.assignments[d.id]; });
  Store.saveAssignments(state.assignments);
  renderAssignBoard();
  document.getElementById('assignStatus').textContent = '';
}

// ---------------------------------------------------------
// 5. 공지 탭
// ---------------------------------------------------------
function getColorEmojiFor(colorCode){
  // 공지 예시: 대축일은 ⬜️(백색 계열), 연중 주일은 🟩(녹색)
  const map = {
    green: '🟩',
    white: '⬜️',
    red: '🟥',
    purple: '🟪',
    black: '⬛️',
  };
  return map[colorCode] || '🟩';
}

function buildNoticeText(){
  const year = parseInt(document.getElementById('yearInput').value, 10);
  const month = parseInt(document.getElementById('monthInput').value, 10);
  let text = `☀️${month}월 봉사일정 공지☀️\n\n`;

  const includedDates = state.dates
    .filter(d => d.year === year && d.month === month && d.include)
    .sort((a,b) => a.day - b.day);

  includedDates.forEach(d => {
    const mm = String(d.month).padStart(2,'0');
    const dd = String(d.day).padStart(2,'0');
    const emoji = getColorEmojiFor(d.colorCode);
    text += `${mm}/${dd} ${emoji}${d.title}\n`;

    const dayAssign = state.assignments[d.id] || {};
    POSITIONS.forEach(pos => {
      const personId = dayAssign[pos.key];
      const person = personId ? state.people.find(p => p.id === personId) : null;
      const label = NOTICE_POSITION_LABELS[pos.key];
      text += `${label} : ${person ? (person.noticeName || person.voteName) : ''}\n`;
    });
    text += `\n`;
  });

  text += `—-\n\n`;
  const footer = document.getElementById('noticeFooterInput').value.trim();
  text += footer;

  return text;
}

function renderNoticePreview(){
  document.getElementById('noticePreview').textContent = buildNoticeText();
}

function handleCopyNotice(){
  const text = buildNoticeText();
  navigator.clipboard.writeText(text).then(() => toast('공지 내용을 복사했어요.'))
    .catch(() => toast('복사에 실패했어요. 직접 선택해 복사해주세요.', true));
}

// ---------------------------------------------------------
// 프리셋
// ---------------------------------------------------------
function renderPresetSelect(){
  const sel = document.getElementById('presetSelect');
  const presets = Store.getPresets();
  sel.innerHTML = '<option value="">— 선택 —</option>' +
    presets.map(p => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('');
}

function handleSavePreset(){
  const name = prompt('프리셋 이름을 입력하세요. 예: 기본 안내문');
  if(!name) return;
  const presets = Store.getPresets();
  presets.push({ id: uid('preset'), name: name.trim(), text: document.getElementById('noticeFooterInput').value });
  Store.savePresets(presets);
  renderPresetSelect();
  toast('프리셋을 저장했어요.');
}

function handleLoadPreset(){
  const id = document.getElementById('presetSelect').value;
  if(!id){ toast('불러올 프리셋을 선택해주세요.', true); return; }
  const presets = Store.getPresets();
  const preset = presets.find(p => p.id === id);
  if(!preset) return;
  document.getElementById('noticeFooterInput').value = preset.text;
  Store.saveNoticeFooter(preset.text);
  renderNoticePreview();
  toast(`'${preset.name}' 프리셋을 불러왔어요.`);
}

function handleDeletePreset(){
  const id = document.getElementById('presetSelect').value;
  if(!id){ toast('삭제할 프리셋을 선택해주세요.', true); return; }
  const presets = Store.getPresets().filter(p => p.id !== id);
  Store.savePresets(presets);
  renderPresetSelect();
  toast('프리셋을 삭제했어요.');
}

// ---------------------------------------------------------
// 유틸
// ---------------------------------------------------------
function escapeHtml(str){
  return String(str || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function escapeAttr(str){ return escapeHtml(str); }

// ---------------------------------------------------------
// 초기화
// ---------------------------------------------------------
function init(){
  initTabs();
  renderDateList();
  updateMonthLabel();
  renderPeopleTable();
  renderPresetSelect();

  const footer = Store.getNoticeFooter();
  document.getElementById('noticeFooterInput').value = footer;
  document.getElementById('voteRawInput').value = Store.getLastVoteRaw();
  document.getElementById('peopleSheetUrlInput').value = Store.getPeopleSheetUrl();

  document.getElementById('fetchLiturgyBtn').addEventListener('click', handleFetchLiturgy);
  document.getElementById('addDateBtn').addEventListener('click', handleAddDateManually);
  document.getElementById('showDebugBtn').addEventListener('click', renderDebugPanel);

  // 연/월을 바꾸면 화면에 표시되는 날짜 목록도 그 달 기준으로 즉시 갱신
  document.getElementById('yearInput').addEventListener('change', () => { renderDateList(); updateMonthLabel(); });
  document.getElementById('monthInput').addEventListener('change', () => { renderDateList(); updateMonthLabel(); });

  document.getElementById('addPersonBtn').addEventListener('click', handleAddPerson);
  document.getElementById('importPeopleBtn').addEventListener('click', handleImportExportPeople);
  document.getElementById('fetchPeopleSheetBtn').addEventListener('click', handleFetchPeopleSheet);
  document.getElementById('showPeopleSheetDebugBtn').addEventListener('click', renderPeopleSheetDebugPanel);
  document.getElementById('openPeopleSheetBtn').addEventListener('click', () => {
    const url = document.getElementById('peopleSheetUrlInput').value.trim();
    if(!url){ toast('먼저 시트 URL을 입력해주세요.', true); return; }
    toast('이 URL은 CSV 게시본이라 직접 열어도 표가 안 보여요. 구글 드라이브에서 원본 시트를 직접 열어 수정해주세요.');
  });

  document.getElementById('parseVoteBtn').addEventListener('click', handleParseVote);
  document.getElementById('clearVoteBtn').addEventListener('click', () => {
    document.getElementById('voteRawInput').value = '';
    Store.saveLastVoteRaw('');
  });

  document.getElementById('runAssignBtn').addEventListener('click', handleRunAssign);
  document.getElementById('resetAssignBtn').addEventListener('click', handleResetAssign);

  document.getElementById('copyNoticeBtn').addEventListener('click', handleCopyNotice);
  document.getElementById('noticeFooterInput').addEventListener('input', e => {
    Store.saveNoticeFooter(e.target.value);
    renderNoticePreview();
  });
  document.getElementById('savePresetBtn').addEventListener('click', handleSavePreset);
  document.getElementById('loadPresetBtn').addEventListener('click', handleLoadPreset);
  document.getElementById('deletePresetBtn').addEventListener('click', handleDeletePreset);
}

document.addEventListener('DOMContentLoaded', init);
