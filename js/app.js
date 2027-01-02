'use strict';
(function () {
  const Core = window.MeongponeCore;
  const main = document.getElementById('main');
  const toastEl = document.getElementById('toast');
  let toastTimer = null;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2400);
  }
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  function sourceFold(source, reviewedAt, sourceUrl, extraHtml) {
    return '<details class="source-fold"><summary>출처</summary><div class="source-body">' +
      esc(source || '출처 미확인') + (reviewedAt ? ' · 검토일 ' + esc(reviewedAt) : '') +
      (sourceUrl ? '<br><a href="' + esc(sourceUrl) + '" target="_blank" rel="noopener noreferrer">원본 링크</a>' : '') +
      (extraHtml || '') + '</div></details>';
  }
  let currentAudio = null;
  let currentAudioId = null;
  function updatePlayButtons() {
    main.querySelectorAll('[data-play]').forEach(b => {
      const playing = b.dataset.play === currentAudioId && currentAudio && !currentAudio.paused;
      b.textContent = playing ? '■ 정지' : '▶ 예시 듣기';
      b.classList.toggle('playing', !!playing);
      b.setAttribute('aria-pressed', playing ? 'true' : 'false');
    });
  }
  function stopAudio() {
    if (currentAudio) { currentAudio.pause(); currentAudio.currentTime = 0; }
    currentAudio = null; currentAudioId = null; updatePlayButtons();
  }
  function toggleAudio(sound) {
    if (currentAudioId === sound.id && currentAudio && !currentAudio.paused) { stopAudio(); return; }
    stopAudio();
    currentAudio = new Audio(sound.audio.src);
    currentAudioId = sound.id;
    currentAudio.addEventListener('ended', stopAudio);
    currentAudio.addEventListener('error', () => { stopAudio(); toast('재생에 실패했어요. 무음 모드를 확인해주세요'); });
    currentAudio.play().then(updatePlayButtons).catch(() => { stopAudio(); toast('재생에 실패했어요. 무음 모드를 확인해주세요'); });
    updatePlayButtons();
  }

  /* ---------- History API: Android 백키 / iOS 가장자리 스와이프 ---------- */
  let currentHistory = null;
  let restoringHistory = false;
  function historySnapshot(detail) {
    return {
      app: 'meongpone', tab: state.tab, flowId: state.flowId, hasResult: !!state.result,
      answers: Object.assign({}, state.answers), result: state.result,
      openSound: state.openSound, why: Object.assign({}, state.why),
      soundCat: state.soundCat, bodyCat: state.bodyCat, breedTraitCat: state.breedTraitCat, snackCat: state.snackCat, snackKind: state.snackKind, changeMarks: state.changeMarks.slice(), scrollY: window.scrollY || 0,
      depth: currentHistory ? (currentHistory.depth || 0) : 0, detail: detail || null,
    };
  }
  function replaceHistory(detail) {
    const snap = historySnapshot(detail || (currentHistory && currentHistory.detail) || null);
    if (currentHistory) snap.depth = currentHistory.depth || 0;
    currentHistory = snap;
    try { history.replaceState(snap, '', location.href); } catch (e) {}
    return snap;
  }
  function pushHistory(detail) {
    if (restoringHistory) return;
    if (currentHistory) {
      const prev = Object.assign({}, currentHistory, { scrollY: window.scrollY || 0 });
      try { history.replaceState(prev, '', location.href); } catch (e) {}
    }
    const snap = historySnapshot(detail || null);
    snap.depth = (currentHistory ? (currentHistory.depth || 0) : 0) + 1;
    snap.scrollY = detail ? (window.scrollY || 0) : 0;
    currentHistory = snap;
    try { history.pushState(snap, '', location.href); } catch (e) {}
  }
  function pushDetailHistory(key) {
    if (!key || (currentHistory && currentHistory.detail === key)) return;
    pushHistory(key);
  }
  function enhanceDetails() {
    main.querySelectorAll('details').forEach((d, i) => {
      if (!d.dataset.detailKey) d.dataset.detailKey = 'details-' + state.tab + '-' + i + '-' + (d.className || 'plain');
    });
  }
  let lastSummaryClickAt = 0;
  document.addEventListener('click', e => {
    if (e.target && e.target.closest && e.target.closest('summary')) lastSummaryClickAt = Date.now();
  }, true);
  document.addEventListener('toggle', e => {
    const d = e.target;
    if (!d || d.tagName !== 'DETAILS' || restoringHistory || !main.contains(d)) return;
    if (Date.now() - lastSummaryClickAt > 1000) return; // 렌더링으로 열린 접힘은 히스토리에 쌓지 않는다.
    const key = d.dataset.detailKey || 'details';
    if (d.open) pushDetailHistory(key);
    else if (currentHistory && currentHistory.detail === key && currentHistory.depth > 0) history.back();
  }, true);
  function renderCurrent(scrollY) {
    RENDER[state.tab]();
    enhanceDetails(); updatePlayButtons();
    requestAnimationFrame(() => window.scrollTo(0, scrollY || 0));
  }
  function applyHistory(target) {
    restoringHistory = true;
    stopAudio();
    state.tab = target.tab || 'sound';
    state.flowId = target.flowId || null;
    state.answers = target.answers || {};
    state.result = target.hasResult ? target.result : null;
    state.openSound = target.openSound || null;
    if (target.why) state.why = Object.assign(state.why, target.why);
    state.soundCat = target.soundCat || '전체';
    state.bodyCat = target.bodyCat || '전체';
    state.breedTraitCat = target.breedTraitCat || '코가 짧아요';
    state.snackCat = target.snackCat || '전체';
    state.snackKind = target.snackKind || '전체';
    state.changeMarks = target.changeMarks || [];
    document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === state.tab));
    currentHistory = target;
    renderCurrent(target.scrollY || 0);
    restoringHistory = false;
  }
  window.addEventListener('popstate', e => {
    const target = e.state;
    const action = Core.historyAction(currentHistory, target);
    if (action === 'exit') return; // 첫 화면에서는 기본 동작(앱 종료/이전 페이지)을 막지 않는다.
    if (action === 'close-detail') {
      restoringHistory = true;
      const key = currentHistory.detail;
      currentHistory = target;
      if (key && key.indexOf('sound-') === 0) {
        state.openSound = null;
        renderCurrent(target.scrollY || window.scrollY || 0);
      } else {
        const openDetail = main.querySelector('details[data-detail-key="' + key + '"]');
        if (openDetail) openDetail.open = false;
      }
      restoringHistory = false;
      return;
    }
    applyHistory(target);
  });
  function goBackOr(fallback) {
    if (currentHistory && (currentHistory.depth || 0) > 0) history.back();
    else fallback();
  }

  let DATA = { sounds: [], body: [], breedTraits: [], health: [], snacks: [], toxicFoods: [], hospitalSymptoms: [], toxicSource: '', toxicReviewedAt: '', toxicSourceUrl: null };
  const state = {
    tab: 'sound',
    soundCat: '전체', bodyCat: '전체', breedTraitCat: '코가 짧아요', snackCat: '전체', snackKind: '전체', openSound: null,
    why: { signal: null, tension: null, context: 'none', sudden: false, painTouch: false, appetiteChange: false, different: false, repeated: false, avoidance: null, resourceGuard: false, environmentChange: false, senior: false },
    flowId: null, answers: {}, result: null, changeMarks: [],
  };

  /* ---------- 기록 (기기 내 localStorage) ---------- */
  const REC_KEY = 'meongpone.records.v1';
  const PROFILE_KEY = 'meongpone.profiles.v1';
  let profileState = null;
  function loadAllRecords() {
    try { const v = JSON.parse(localStorage.getItem(REC_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  }
  function saveAllRecords(list) { localStorage.setItem(REC_KEY, JSON.stringify(list)); }
  function ensureProfiles() {
    if (profileState) return profileState;
    let stored = null;
    try { stored = JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null'); } catch (e) {}
    const normalized = Core.normalizeProfiles(stored, loadAllRecords());
    profileState = { profiles: normalized.profiles, activeId: normalized.activeId };
    try {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(profileState));
      saveAllRecords(normalized.records);
    } catch (e) {}
    return profileState;
  }
  function activeProfile() {
    const ps = ensureProfiles();
    return ps.profiles.find(p => p.id === ps.activeId) || ps.profiles[0];
  }
  function activeDogName() { return activeProfile().name; }
  function loadRecords() {
    const id = activeProfile().id;
    return loadAllRecords().filter(rec => rec.profileId === id);
  }
  function saveRecords(list) {
    const id = activeProfile().id;
    const others = loadAllRecords().filter(rec => rec.profileId !== id);
    saveAllRecords(list.concat(others).sort((a, b) => String(b.at).localeCompare(String(a.at))));
  }
  function addRecord(type, title, body) {
    const list = loadAllRecords();
    list.unshift({ id: Date.now(), profileId: activeProfile().id, type: type, title: title, body: body, at: new Date().toISOString() });
    saveAllRecords(list);
    toast(activeDogName() + ' 기록에 저장했어요');
  }
  function renderProfileBar() {
    const bar = document.getElementById('profileBar');
    if (!bar) return;
    const ps = ensureProfiles();
    bar.innerHTML = ps.profiles.map(p =>
      '<button class="profile-chip' + (p.id === ps.activeId ? ' on' : '') + '" data-profile="' + esc(p.id) + '" aria-pressed="' + (p.id === ps.activeId) + '">' + esc(p.name) + '</button>').join('') +
      '<button class="profile-add" id="addProfile">+ 추가</button>' +
      '<button class="profile-edit" id="editProfile" aria-label="현재 프로필 이름 변경·삭제">편집</button>';
    bar.querySelectorAll('[data-profile]').forEach(b => b.onclick = () => {
      if (ps.activeId === b.dataset.profile) return;
      ps.activeId = b.dataset.profile;
      try { localStorage.setItem(PROFILE_KEY, JSON.stringify(ps)); } catch (e) {}
      state.flowId = null; state.result = null; state.answers = {}; state.changeMarks = [];
      renderProfileBar(); RENDER[state.tab](); enhanceDetails(); window.scrollTo(0, 0);
      toast(activeDogName() + ' 프로필로 바꿨어요');
    });
    document.getElementById('addProfile').onclick = () => {
      const name = (prompt('강아지 이름을 입력해주세요') || '').trim();
      if (!name) return;
      const id = 'profile-' + Date.now();
      ps.profiles.push({ id: id, name: name });
      ps.activeId = id;
      try { localStorage.setItem(PROFILE_KEY, JSON.stringify(ps)); } catch (e) {}
      state.flowId = null; state.result = null; state.answers = {}; state.changeMarks = [];
      renderProfileBar(); RENDER[state.tab](); enhanceDetails(); window.scrollTo(0, 0);
      toast(name + ' 프로필을 만들었어요');
    };
    document.getElementById('editProfile').onclick = () => {
      const cur = activeProfile();
      const name = prompt('이름을 바꾸려면 새 이름을, 삭제하려면 비워두고 확인을 눌러주세요', cur.name);
      if (name === null) return;
      const trimmed = name.trim();
      if (trimmed) {
        cur.name = trimmed;
        try { localStorage.setItem(PROFILE_KEY, JSON.stringify(ps)); } catch (e) {}
        renderProfileBar(); RENDER[state.tab](); enhanceDetails();
        toast('이름을 ' + trimmed + '(으)로 바꿨어요');
        return;
      }
      const mine = loadAllRecords().filter(rec => rec.profileId === cur.id);
      if (!confirm(cur.name + ' 프로필을 삭제할까요?' + (mine.length ? ' 저장된 기록 ' + mine.length + '건도 함께 삭제돼요.' : ''))) return;
      saveAllRecords(loadAllRecords().filter(rec => rec.profileId !== cur.id));
      ps.profiles = ps.profiles.filter(p => p.id !== cur.id);
      if (!ps.profiles.length) ps.profiles = [{ id: 'profile-' + Date.now(), name: '우리 강아지' }];
      ps.activeId = ps.profiles[0].id;
      try { localStorage.setItem(PROFILE_KEY, JSON.stringify(ps)); } catch (e) {}
      state.flowId = null; state.result = null; state.answers = {}; state.changeMarks = [];
      renderProfileBar(); RENDER[state.tab](); enhanceDetails(); window.scrollTo(0, 0);
      toast('프로필을 삭제했어요');
    };
  }
  function gradeBadge(level) {
    const m = Core.gradeMeta(level);
    return '<span class="grade-badge lv' + m.level + '"><span aria-hidden="true">' + m.icon + '</span>' + esc(m.grade) + '</span>';
  }
  function recordGradeBadge(rec) {
    const m = Core.GRADE_META.find(g => (rec.title + ' ' + rec.body).includes(g.grade));
    return m ? ' ' + gradeBadge(m.level) : '';
  }
  function formatRecordTime(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    const pad = n => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); toast('병원용 요약을 복사했어요'); }
    catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); toast('병원용 요약을 복사했어요'); }
      catch (e2) { toast('복사에 실패했어요. 요약을 길게 눌러 복사해주세요'); }
      ta.remove();
    }
  }

  /* ---------- 소리 ---------- */
  function renderSound() {
    const cats = ['전체'].concat([...new Set(DATA.sounds.map(s => s.category))]);
    const list = DATA.sounds.filter(s => state.soundCat === '전체' || s.category === state.soundCat);
    let html = '<h1>소리 사전</h1><div class="desc">예시 소리와 비교해 비슷한 카드를 찾아보세요. 소리만으로 단정하지 말고 몸짓과 상황을 함께 보세요.</div>' +
      '<div class="notice">예시 소리는 <b>작은 볼륨으로, 강아지와 떨어져서</b> 들어주세요. 크게 재생하면 강아지가 흥분할 수 있어요. 입술 핥기, 하품, 몸 낮추기, 떨림이 보이면 스트레스 신호이니 재생을 중단하세요.</div>' +
      '<div class="chips">' + cats.map(c => '<button class="chip' + (c === state.soundCat ? ' on' : '') + '" data-cat="' + esc(c) + '">' + esc(c) + '</button>').join('') + '</div>';
    list.forEach(s => {
      const open = state.openSound === s.id;
      const playing = s.audio && currentAudioId === s.id && currentAudio && !currentAudio.paused;
      html += '<div class="card"><div class="card-head"><div class="card-title"><span class="tag">' + esc(s.category) + '</span><h3>' + esc(s.name) + '</h3></div>' +
        (s.audio
          ? '<button class="play' + (playing ? ' playing' : '') + '" data-play="' + esc(s.id) + '" aria-pressed="' + (playing ? 'true' : 'false') + '">' + (playing ? '■ 정지' : '▶ 예시 듣기') + '</button>'
          : '<span class="audio-pending">음원 준비 중</span>') +
        '</div>' +
        '<div class="onomatopoeia">“' + esc(s.onomatopoeia) + '”</div><div class="features">' + esc(s.features) + '</div>' +
        '<div class="rhythm">' + s.rhythm.map(h => '<i style="height:' + (h * 10) + 'px"></i>').join('') + '</div>' +
        '<div class="rhythm-note">리듬 도식입니다. 실제 녹음 파형이 아니에요.</div>';
      html += '<p>' + esc(s.meaning) + '</p>';
      if (!s.audio) {
        html += '<div class="audio-note">의성어와 리듬 도식으로 비교해주세요</div>';
      }
      if (open) {
        html += '<div class="detail">' +
          '<div><b>함께 볼 몸짓</b> · ' + esc(s.bodySigns) + '</div>' +
          (s.counterSigns ? '<div><b>반대 단서</b> · ' + esc(s.counterSigns) + '</div>' : '') +
          '<div><b>지금 할 행동</b> · ' + esc(s.do) + '</div>' +
          '<div><b>하지 말 행동</b> · ' + esc(s.dont) + '</div>' +
          (s.healthLink ? '<div><b>건강 체크</b> · ' + esc(s.healthLink) + '</div>' : '') +
          '</div>';
      }
      html += '<button class="toggle" data-open="' + esc(s.id) + '">' + (open ? '접기' : '몸짓·행동 보기') + '</button>' +
        sourceFold(s.source, s.reviewedAt, s.sourceUrl, s.audio ? '<br><b>예시 음원</b> · ' + esc(s.audio.title) + ' · ' + esc(s.audio.creator) + ' · ' + esc(s.audio.license) + '<br>녹음 맥락: ' + esc(s.audio.context) + '<br>수정: ' + esc(s.audio.modifications) + '<br><a href="' + esc(s.audio.sourceUrl) + '" target="_blank" rel="noopener noreferrer">음원 원본 페이지</a> · <a href="' + esc(s.audio.licenseUrl) + '" target="_blank" rel="noopener noreferrer">라이선스</a>' : '<br>예시 음원: 준비 중') + '</div>';
    });
    main.innerHTML = html;
    main.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { stopAudio(); state.soundCat = b.dataset.cat; renderSound(); });
    main.querySelectorAll('[data-open]').forEach(b => b.onclick = () => { const id=b.dataset.open; if (state.openSound === id) { goBackOr(() => { state.openSound=null; renderSound(); }); } else { state.openSound=id; renderSound(); pushDetailHistory('sound-'+id); } });
    main.querySelectorAll('[data-play]').forEach(b => b.onclick = () => {
      const s = DATA.sounds.find(x => x.id === b.dataset.play);
      if (s && s.audio) toggleAudio(s);
    });
    enhanceDetails(); updatePlayButtons();
  }

  /* ---------- 동작 ---------- */
  function renderBody() {
    const cats = ['전체', '귀', '꼬리', '눈·입', '자세', '대표 조합', '수면 자세']
      .filter(c => c === '전체' || DATA.body.some(b => b.part === c));
    if (!cats.includes(state.bodyCat)) state.bodyCat = '전체';
    const parts = cats.slice(1).filter(part => state.bodyCat === '전체' || part === state.bodyCat);
    let html = '<h1>동작 사전</h1><div class="desc">한 가지 동작만으로 단정하지 말고, 신호 조합으로 읽어보세요.</div>' +
      '<div class="chips">' + cats.map(c => '<button class="chip' + (c === state.bodyCat ? ' on' : '') + '" data-body-cat="' + esc(c) + '">' + esc(c) + '</button>').join('') + '</div>';
    parts.forEach(part => {
      const list = DATA.body.filter(b => b.part === part);
      if (!list.length) return;
      if (state.bodyCat === '전체') html += '<div class="group-title">' + esc(part) + '</div>';
      if (part === '수면 자세') html += '<div class="notice">수면 자세만으로 심리 상태를 단정하지 마세요. 평소와 달라졌는지, 호흡과 몸의 느슨함을 함께 관찰하세요.</div>';
      list.forEach(b => {
        html += '<div class="card"><h3>' + esc(b.name) + '</h3><p>' + esc(b.desc) + '</p>' +
          '<div class="detail"><div><b>흔한 의미</b> · ' + esc(b.meaning) + '</div>' +
          (b.together ? '<div><b>함께 볼 신호</b> · ' + esc(b.together) + '</div>' : '') +
          (b.counter ? '<div><b>반대 단서</b> · ' + esc(b.counter) + '</div>' : '') +
          '</div>' + sourceFold(b.source, b.reviewedAt, b.sourceUrl, (b.sourceLinks || []).map(l => '<br><a href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer">' + esc(l.label) + '</a>').join('')) + '</div>';
      });
    });
    if (state.bodyCat === '전체' && DATA.breedTraits.length) {
      if (!DATA.breedTraits.some(e => e.chip === state.breedTraitCat)) state.breedTraitCat = DATA.breedTraits[0].chip;
      const e = DATA.breedTraits.find(x => x.chip === state.breedTraitCat);
      html += '<div class="group-title">견종별 특성</div>' +
        '<div class="notice">같은 신호도 견종과 신체 특성에 따라 다르게 읽을 수 있어요. 개체 차이가 있으니 평소 모습과 비교하세요.</div>' +
        '<div class="chips">' + DATA.breedTraits.map(x => '<button class="chip' + (x.chip === state.breedTraitCat ? ' on' : '') + '" data-breed-trait="' + esc(x.chip) + '" aria-pressed="' + (x.chip === state.breedTraitCat) + '">' + esc(x.chip) + '</button>').join('') + '</div>' +
        '<div class="card"><h3>' + esc(e.title) + ' <span class="breed-examples">' + esc(e.examples) + '</span></h3><p>' + esc(e.desc) + '</p>' +
        '<div class="detail"><div><b>대신 볼 것</b> · ' + esc(e.watch) + '</div></div>' +
        sourceFold(e.source, e.reviewedAt, e.sourceUrl, (e.sourceLinks || []).map(l => '<br><a href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer">' + esc(l.label) + '</a>').join('')) + '</div>';
    }
    main.innerHTML = html;
    main.querySelectorAll('[data-body-cat]').forEach(b => b.onclick = () => {
      if (state.bodyCat === b.dataset.bodyCat) return;
      state.bodyCat = b.dataset.bodyCat;
      renderBody(); pushHistory(); window.scrollTo(0, 0);
    });
    main.querySelectorAll('[data-breed-trait]').forEach(b => b.onclick = () => {
      if (state.breedTraitCat === b.dataset.breedTrait) return;
      const scrollY = window.scrollY || 0;
      state.breedTraitCat = b.dataset.breedTrait;
      renderBody(); pushHistory(); window.scrollTo(0, scrollY);
    });
    enhanceDetails();
  }

  /* ---------- 종합 해석 ---------- */
  const TENSIONS = [
    ['loose', '느슨해요', '몸이 부드럽게 움직임'], ['stiff', '굳었어요', '멈추고 빤히 봄'],
    ['crouched', '웅크렸어요', '몸을 낮추고 피함'], ['unknown', '모르겠어요', '판단하기 어려움'],
  ];
  function renderWhy() {
    const w = state.why;
    let html = '<h1>종합 해석</h1><div class="desc">신호와 몸 긴장도 두 가지만 고르면 먼저 1차 해석을 보여줘요. 상황과 추가 단서를 더하면 순위가 다시 계산돼요.</div>' +
      '<div class="q">1. 어떤 신호인가요?</div>';
    Core.WHY_SIGNAL_GROUPS.forEach(g => {
      const buttons = '<div class="opts">' + g.signals.map(([id, label, sub]) =>
        '<button class="opt' + (w.signal === id ? ' on' : '') + '" data-signal="' + id + '" aria-pressed="' + (w.signal === id ? 'true' : 'false') + '">' + label + '<small>' + sub + '</small></button>').join('') + '</div>';
      html += '<div class="signal-group-label">' + esc(g.label) + '</div>' + buttons;
    });
    html += '<div class="q">2. 몸은 어떤가요?</div><div class="opts">' +
      TENSIONS.map(([id, label, sub]) => '<button class="opt' + (w.tension === id ? ' on' : '') + '" data-tension="' + id + '" aria-pressed="' + (w.tension === id ? 'true' : 'false') + '">' + label + '<small>' + sub + '</small></button>').join('') + '</div>';
    if (w.signal && w.tension) {
      const r = Core.interpretWhy(w.signal, w.tension, w);
      html += '<div class="result"><div class="k">종합 해석 1차 결과</div><h3>' + esc(r.ranked[0].title) + '일 수 있어요</h3>' +
        '<p>가능한 해석을 순서대로 정리했어요. 몸짓과 상황을 함께 확인해주세요.</p><div class="rank">' +
        r.ranked.map((it, i) => '<div class="rank-item"><span class="strength">' + esc(it.strength) + '</span><b>' + (i + 1) + '. ' + esc(it.title) + '</b><br>맞는 단서 · ' + esc(it.fit) + '<br>맞지 않는 단서 · ' + esc(it.unfit) + '<br><b>지금 할 행동</b> · ' + esc(it.do) + '<br><b>하지 말 행동</b> · ' + esc(it.dont) +
          (it.health ? '<div class="actions"><button class="secondary" data-health-flow="' + esc(it.health.flowId) + '">' + esc(it.health.label) + '로 이동</button></div>' : '') + '</div>').join('') +
        '</div><div class="do"><div class="yes"><b>지금 할 행동</b>' + esc(r.do) + '</div><div class="no"><b>하지 말 행동</b>' + esc(r.dont) + '</div></div>';
      if (r.healthWarning) {
        html += '<div class="pain-warning"><b>먼저 확인하세요.</b> ' + esc(r.healthWarning) + '</div>';
      }
      if (r.healthLinks.length) {
        html += '<div class="actions">' + r.healthLinks.map(h =>
          '<button class="' + (r.healthFirst ? 'primary' : 'secondary') + '" data-health-flow="' + esc(h.flowId) + '">' + esc(h.label) + '</button>').join('') + '</div>';
      }
      const hasClue = (!!w.context && w.context !== 'none') || Core.WHY_CLUES.some(c => w[c[0]]) || !!w.avoidance;
      html += '<details class="more"' + (hasClue ? ' open' : '') + '><summary>상황·추가 단서 선택해서 정확도 높이기</summary>' +
        '<div class="q">상황</div><div class="chips">' +
        Core.WHY_CONTEXTS.map(([id, label]) => '<button class="chip' + (w.context === id ? ' on' : '') + '" data-context="' + id + '" aria-pressed="' + (w.context === id ? 'true' : 'false') + '">' + label + '</button>').join('') + '</div>' +
        '<div class="q">추가 단서</div><div class="opts">' +
        Core.WHY_CLUES.map(([id, label]) => '<button class="opt' + (w[id] ? ' on' : '') + '" data-toggle="' + id + '" aria-pressed="' + (w[id] ? 'true' : 'false') + '">' + label + '</button>').join('') +
        Core.WHY_AVOIDANCE.map(([id, label]) => '<button class="opt' + (w.avoidance === id ? ' on' : '') + '" data-avoidance="' + id + '" aria-pressed="' + (w.avoidance === id ? 'true' : 'false') + '">' + label + '</button>').join('') +
        '</div></details>' +
        '<div class="actions"><button class="secondary" id="saveWhyRecord">기록 저장</button></div>' +
        sourceFold('AKC, Deciphering What Different Dog Sounds Mean; San Francisco SPCA, Body Language; VCA Animal Hospitals, Why do dogs tilt their heads?; Bécuwe-Bonnet et al. 2012', '2026-12-31', 'https://www.akc.org/expert-advice/advice/canine-communication-deciphering-different-dog-sounds/',
          '<br><a href="https://www.sfspca.org/resource/body-language/" target="_blank" rel="noopener noreferrer">SF SPCA 원본 링크</a> · <a href="https://vcahospitals.com/resources/behavior-dog/why-do-dogs-tilt-their-heads" target="_blank" rel="noopener noreferrer">VCA 원본 링크</a> · <a href="https://doi.org/10.1016/j.jveb.2011.07.003" target="_blank" rel="noopener noreferrer">핥기 연구 DOI</a>') +
        '</div>';
    }
    main.innerHTML = html;
    main.querySelectorAll('[data-signal]').forEach(b => b.onclick = () => { w.signal = w.signal === b.dataset.signal ? null : b.dataset.signal; renderWhy(); });
    main.querySelectorAll('[data-tension]').forEach(b => b.onclick = () => { w.tension = w.tension === b.dataset.tension ? null : b.dataset.tension; renderWhy(); });
    main.querySelectorAll('[data-context]').forEach(b => b.onclick = () => { w.context = w.context === b.dataset.context ? null : b.dataset.context; renderWhy(); });
    main.querySelectorAll('[data-toggle]').forEach(b => b.onclick = () => { const k = b.dataset.toggle; w[k] = !w[k]; renderWhy(); });
    main.querySelectorAll('[data-avoidance]').forEach(b => b.onclick = () => { w.avoidance = w.avoidance === b.dataset.avoidance ? null : b.dataset.avoidance; renderWhy(); });
    main.querySelectorAll('[data-health-flow]').forEach(b => b.onclick = () => openHealthFromWhy(b.dataset.healthFlow));
    const saveWhyBtn = document.getElementById('saveWhyRecord');
    if (saveWhyBtn) saveWhyBtn.onclick = () => {
      const r = Core.interpretWhy(w.signal, w.tension, w);
      const signalLabel = (Core.WHY_SIGNAL_GROUPS.flatMap(g => g.signals).find(x => x[0] === w.signal) || [])[1] || w.signal;
      const tensionLabel = (TENSIONS.find(x => x[0] === w.tension) || [])[1] || w.tension;
      const contextLabel = (Core.WHY_CONTEXTS.find(x => x[0] === w.context) || [])[1] || '';
      const clues = Core.WHY_CLUES.filter(c => w[c[0]]).map(c => c[1])
        .concat(w.avoidance ? [(Core.WHY_AVOIDANCE.find(x => x[0] === w.avoidance) || [])[1]].filter(Boolean) : []);
      addRecord('종합 해석', r.ranked[0].title,
        Core.buildWhySummary({ dogName: activeDogName(), signalLabel: signalLabel, tensionLabel: tensionLabel, contextLabel: contextLabel, clues: clues }, r, new Date()));
    };
    enhanceDetails();
  }
  function openHealthFromWhy(flowId) {
    stopAudio();
    state.tab = 'health'; state.flowId = null; state.result = null;
    document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === 'health'));
    pushHistory();
    openFlow(flowId);
  }

  /* ---------- 건강 ---------- */
  function renderHealth() {
    if (state.flowId) return renderFlow();
    const cats = [...new Set(DATA.health.map(f => f.category))];
    let html = '<h1>건강 체크</h1><div class="desc">집에서 관찰할 수 있는 신호를 고르면, 병원 방문 시점과 다시 확인할 내용을 안내해요. 병명 진단은 하지 않아요.</div>' +
      '<div class="emergency-strip"><b><span aria-hidden="true">⚠</span> 먼저 응급 신호 확인</b><p>숨쉬기 힘듦 · 쓰러짐 · 경련 · 배가 부풀고 헛구역질 · 중독 의심 · 피가 멈추지 않음 · 소변이 나오지 않음<br>하나라도 있으면 체크를 멈추고 바로 동물병원에 연락하세요.</p></div>';
    cats.forEach(cat => {
      const list = DATA.health.filter(f => f.category === cat);
      if (!list.length) return;
      html += '<div class="group-title">' + esc(cat) + '</div><div class="grid">' +
        list.map(f => '<button class="item" data-flow="' + esc(f.id) + '">' + esc(f.title) + '<small>' + esc(f.subtitle) + '</small></button>').join('') + '</div>';
    });
    html += '<div class="group-title">음식·중독 확인</div>' +
      '<div class="card"><p>좋은 간식과 절대 먹으면 안 되는 음식, 먹고 나서 병원에 가야 하는 증상은 간식 탭에서 따로 확인할 수 있어요. 중독이 의심되면 위의 중독 상세 체크를 먼저 여세요.</p>' +
      '<div class="actions"><button class="secondary" id="toSnack">간식 탭에서 금지 음식 보기</button></div></div>';
    const CHANGE_MARKS = ['갑자기 조용해짐', '밥을 남김', '걷는 모습이 달라짐', '잠자는 시간이 달라짐', '물을 더 마심', '화장실 횟수가 달라짐'];
    html += '<div class="group-title">평소와 달라짐 기록</div>' +
      '<div class="card"><p>평소와 달라진 모습이 보이면 골라서 기록으로 남겨보세요. 병원에서는 긴장해서 증상이 안 보일 수 있으니, 집에서 찍은 짧은 영상도 함께 보여주세요. 단, 응급 신호가 있으면 체크보다 병원이 먼저예요.</p>' +
      '<div class="chips" style="margin-top:11px">' + CHANGE_MARKS.map(m =>
        '<button class="chip' + (state.changeMarks.includes(m) ? ' on' : '') + '" data-change="' + esc(m) + '">' + esc(m) + '</button>').join('') + '</div>' +
      '<div class="actions"><button class="secondary" id="saveChange">기록 저장</button></div></div>';
    const records = loadRecords();
    html += '<div class="group-title">내 기록</div>';
    if (!records.length) {
      html += '<div class="card"><p>아직 ' + esc(activeDogName()) + ' 기록이 없어요. 건강 결과나 종합 해석에서 기록 저장을 누르면 여기에 남아요. 기록은 이 기기 안에만 저장돼요.</p></div>';
    } else {
      html += records.map(rec =>
        '<div class="card record"><span class="tag">' + esc(rec.type) + '</span>' + recordGradeBadge(rec) +
        '<div class="record-time">' + esc(formatRecordTime(rec.at)) + '</div>' +
        '<h3>' + esc(rec.title) + '</h3><pre>' + esc(rec.body) + '</pre>' +
        '<button class="del" data-del="' + esc(rec.id) + '">삭제</button></div>').join('') +
        '<div class="actions"><button class="secondary" id="clearRecords">기록 전체 삭제</button></div>';
    }
    main.innerHTML = html;
    main.querySelectorAll('[data-flow]').forEach(b => b.onclick = () => openFlow(b.dataset.flow));
    const toSnackBtn = document.getElementById('toSnack');
    if (toSnackBtn) toSnackBtn.onclick = () => switchTab('snack');
    main.querySelectorAll('[data-change]').forEach(b => b.onclick = () => {
      const m = b.dataset.change;
      state.changeMarks = state.changeMarks.includes(m) ? state.changeMarks.filter(x => x !== m) : state.changeMarks.concat(m);
      renderHealth();
    });
    const saveChangeBtn = document.getElementById('saveChange');
    if (saveChangeBtn) saveChangeBtn.onclick = () => {
      if (!state.changeMarks.length) { toast('달라진 모습을 먼저 골라주세요'); return; }
      const marks = state.changeMarks.slice();
      addRecord('평소와 달라짐', marks.join(', '),
        '[멍게 평소와 달라짐 기록]\n강아지: ' + activeDogName() + '\n기록 시간: ' + formatRecordTime(new Date().toISOString()) + '\n선택한 변화: ' + marks.join(', '));
      state.changeMarks = [];
      renderHealth();
    };
    main.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
      saveRecords(loadRecords().filter(rec => String(rec.id) !== b.dataset.del));
      renderHealth();
    });
    const clearBtn = document.getElementById('clearRecords');
    if (clearBtn) clearBtn.onclick = () => {
      if (!confirm(activeDogName() + ' 기록을 전부 삭제할까요? 다른 강아지 기록은 남습니다.')) return;
      saveRecords([]);
      renderHealth();
    };
    enhanceDetails();
  }

  function openFlow(id) {
    state.flowId = id; state.answers = {}; state.result = null;
    pushHistory();
    renderFlow(); window.scrollTo(0, 0);
  }

  function renderFlow() {
    const flow = DATA.health.find(f => f.id === state.flowId);
    if (!flow) { state.flowId = null; return renderHealth(); }
    if (state.result) return renderResult(flow);
    let html = '<button class="back" id="backHealth">← 건강 체크 목록</button>' +
      '<h1>' + esc(flow.title) + '</h1><div class="desc">' + esc(flow.subtitle) + ' · 아는 만큼만 골라도 결과를 볼 수 있어요.</div>';
    if (flow.notes && flow.notes.length) {
      html += '<div class="notice"><b>꼭 알아둘 점</b><br>' + flow.notes.map(esc).join('<br>') + '</div>';
    }
    flow.questions.forEach(q => {
      html += '<div class="q">' + esc(q.label) + '</div><div class="opts">' +
        q.options.map(o => '<button class="opt' + (state.answers[q.id] === o.id ? ' on' : '') + '" data-q="' + esc(q.id) + '" data-o="' + esc(o.id) + '">' + esc(o.label) + '</button>').join('') + '</div>';
    });
    const answered = Object.keys(state.answers).length;
    html += '<div class="actions"><button class="primary" id="seeResult" ' + (answered ? '' : 'disabled style="opacity:.45"') + '>결과 보기</button>' +
      '<button class="secondary" id="resetFlow">선택 초기화</button></div>' +
      sourceFold(flow.source, flow.reviewedAt, flow.sourceUrl);
    main.innerHTML = html;
    document.getElementById('backHealth').onclick = () => goBackOr(() => { state.flowId = null; renderHealth(); });
    main.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { state.answers[b.dataset.q] = b.dataset.o; renderFlow(); });
    document.getElementById('resetFlow').onclick = () => { state.answers = {}; renderFlow(); };
    document.getElementById('seeResult').onclick = () => {
      if (!Object.keys(state.answers).length) return;
      state.result = Core.evaluateHealth(flow, state.answers);
      pushHistory();
      renderResult(flow); window.scrollTo(0, 0);
    };
    enhanceDetails();
  }

  function renderResult(flow) {
    const r = state.result;
    const summary = Core.buildVetSummary(flow, r, new Date(), activeDogName());
    const meta = Core.gradeMeta(r.level);
    let html = '<button class="back" id="backFlow">← 다시 선택하기</button>' +
      '<h1>건강 결과</h1><div class="desc">' + esc(flow.title) + ' 체크 결과를 기준으로 병원 방문 시점을 안내해요.</div>' +
      '<div class="summary-chips">' + r.chosen.map(c => '<span>' + esc(c.answer) + '</span>').join('') + '</div>' +
      '<div class="grade-card lv' + r.level + '" role="status" aria-live="polite"><div class="grade"><span class="icon" aria-hidden="true">' + meta.icon + '</span>' + esc(r.grade) + '</div>' +
      '<div class="headline">' + esc(flow.title) + ' 체크 결과예요.</div><p>' + esc(r.why) + '</p></div>' +
      '<div class="section"><h3>가능한 원인</h3><div class="causes">' +
      '<div class="cause"><b>흔한 원인</b><span>' + esc(r.common.join(', ')) + '</span></div>' +
      '<div class="cause"><b>놓치면 안 되는 원인</b><span>' + esc(r.serious.join(', ')) + '</span></div></div></div>' +
      '<div class="section"><h3>지금 할 행동</h3><div class="do">' +
      '<div class="yes"><b>하기</b>' + r.do.map(esc).join('<br>') + '</div>' +
      '<div class="no"><b>하지 않기</b>' + r.dont.map(esc).join('<br>') + '</div></div></div>' +
      '<div class="section"><h3>언제 다시 확인할까요?</h3><p>' + esc(r.recheck) + '</p></div>' +
      (r.notes && r.notes.length ? '<div class="section"><h3>꼭 알아둘 점</h3><ul>' + r.notes.map(n => '<li>' + esc(n) + '</li>').join('') + '</ul></div>' : '') +
      '<div class="section"><h3>병원에 갈 때</h3><p>병원에서는 긴장해서 증상이 안 보일 수 있어요. 집에서 찍은 짧은 영상을 보여주세요. 단, 응급 신호가 있으면 체크보다 병원이 먼저예요.</p></div>' +
      '<div class="summary-box"><h3>병원용 요약 미리보기</h3><pre>' + esc(summary) + '</pre></div>' +
      '<div class="actions"><button class="primary' + (r.level === 3 ? ' lv3btn' : r.level === 2 ? ' lv2btn' : '') + '" id="copySummary">요약 복사</button>' +
      '<button class="secondary" id="saveRecord">기록 저장</button></div>' +
      '<div class="actions"><button class="secondary" id="toList">건강 체크 목록으로</button></div>' +
      '<div class="source-note">이 결과는 병명 진단이 아니라 병원 방문 시점 안내입니다.</div>' + sourceFold(r.source, r.reviewedAt, r.sourceUrl);
    main.innerHTML = html;
    document.getElementById('backFlow').onclick = () => goBackOr(() => { state.result = null; renderFlow(); });
    document.getElementById('toList').onclick = () => { if (currentHistory && currentHistory.depth >= 2) { history.go(-2); } else { state.flowId = null; state.result = null; renderHealth(); window.scrollTo(0, 0); } };
    document.getElementById('copySummary').onclick = () => copyText(summary);
    document.getElementById('saveRecord').onclick = () => addRecord('건강 체크', flow.title + ' · ' + r.grade, summary);
    enhanceDetails();
  }


  /* ---------- 간식 ---------- */
  function toxicCard(f) {
    const cls = f.level === '주의' ? 'caution' : 'ban';
    return '<details class="card"><summary><b>' + esc(f.name) + '</b> <span class="tag ' + cls + '">' + esc(f.level) + '</span></summary>' +
      '<p><b>왜 위험한가요</b><br>' + esc(f.why) + '</p>' +
      '<p><b>나타날 수 있는 증상</b><br>' + esc(f.symptoms) + '</p>' +
      '<p><b>발현 시점</b><br>' + esc(f.onset) + '</p>' +
      '<p><b>바로 할 행동</b><br>' + esc(f.action) + '</p>' +
      sourceFold(f.source, f.reviewedAt, f.sourceUrl) + '</details>';
  }
  function renderSnack() {
    const cats = ['전체', '좋은 간식', '주의', '절대 금지'];
    const kinds = ['전체', '과일', '채소', '유제품·고기', '기타'];
    if (!cats.includes(state.snackCat)) state.snackCat = '전체';
    if (!kinds.includes(state.snackKind)) state.snackKind = '전체';
    const show = c => state.snackCat === '전체' || state.snackCat === c;
    const kindOk = f => state.snackKind === '전체' || f.kind === state.snackKind;
    let html = '<h1>간식</h1><div class="desc">줘도 되는 간식과 절대 먹이면 안 되는 음식을 나눠서 확인하세요.</div>' +
      '<div class="notice">간식은 하루 칼로리의 일부로만, 깨끗이 씻어 소량만 주세요. 처음 주는 음식은 조금만 주고 알레르기 반응과 변 변화를 확인하세요. 양은 강아지 크기와 건강 상태에 따라 달라 이 앱에서 정확한 급여량을 정하지 않아요.</div>' +
      '<div class="chips">' + cats.map(c => '<button class="chip' + (c === state.snackCat ? ' on' : '') + '" data-snack-cat="' + esc(c) + '" aria-pressed="' + (c === state.snackCat) + '">' + esc(c) + '</button>').join('') + '</div>' +
      '<div class="chips kind-chips" aria-label="음식 종류">' + kinds.map(k => '<button class="chip' + (k === state.snackKind ? ' on' : '') + '" data-snack-kind="' + esc(k) + '" aria-pressed="' + (k === state.snackKind) + '">' + esc(k) + '</button>').join('') + '</div>';
    if (show('좋은 간식')) {
      const goodList = DATA.snacks.filter(kindOk);
      if (goodList.length) html += '<div class="group-title">좋은 간식</div>' + goodList.map(f =>
        '<div class="card"><span class="tag good">좋은 간식</span><h3>' + esc(f.name) + '</h3>' +
        '<div class="detail"><div><b>주는 방법</b> · ' + esc(f.how) + '</div>' +
        '<div><b>주의점</b> · ' + esc(f.caution) + '</div></div>' +
        sourceFold(f.source, f.reviewedAt, f.sourceUrl) + '</div>').join('');
    }
    if (show('주의')) {
      html += '<div class="group-title">주의</div>' +
        DATA.toxicFoods.filter(f => f.level === '주의' && kindOk(f)).map(toxicCard).join('');
    }
    if (show('절대 금지')) {
      html += '<div class="group-title">절대 금지</div>' +
        '<div class="notice">먹었다면 종류·양·먹은 시간·체중을 확인해 병원에 전화하세요. 안전한 양은 이 앱에서 판정하지 않아요. 구토 유도는 수의사 지시 없이 하지 마세요. 자일리톨·포도·초콜릿 등은 증상이 아직 없어도 기다리지 말고 바로 전화 상담하세요.</div>' +
        DATA.toxicFoods.filter(f => f.level === '절대 금지' && kindOk(f)).map(toxicCard).join('') +
        '<div class="card"><h3>먹고 나서 병원에 가야 하는 증상</h3><p>' + DATA.hospitalSymptoms.map(esc).join(' · ') +
        '<br>이 증상이 있으면 중독 상세 체크에서 아래 등급으로 연결돼요.</p><div class="grade-legend">' + Core.GRADE_META.map(m => gradeBadge(m.level)).join('') + '</div>' +
        '<div class="actions"><button class="primary" data-flow="poisoning">중독 상세 체크 열기</button></div>' +
        sourceFold(DATA.toxicSource, DATA.toxicReviewedAt, DATA.toxicSourceUrl) + '</div>';
    }
    const shownCount = (show('좋은 간식') ? DATA.snacks.filter(kindOk).length : 0) +
      DATA.toxicFoods.filter(f => show(f.level) && kindOk(f)).length;
    if (!shownCount) html += '<div class="empty">이 분류·종류 조합에 해당하는 음식이 없어요. 다른 칩을 골라보세요.</div>';
    main.innerHTML = html;
    main.querySelectorAll('[data-snack-kind]').forEach(b => b.onclick = () => {
      if (state.snackKind === b.dataset.snackKind) return;
      state.snackKind = b.dataset.snackKind;
      renderSnack(); pushHistory();
    });
    main.querySelectorAll('[data-snack-cat]').forEach(b => b.onclick = () => {
      if (state.snackCat === b.dataset.snackCat) return;
      state.snackCat = b.dataset.snackCat;
      renderSnack(); pushHistory(); window.scrollTo(0, 0);
    });
    main.querySelectorAll('[data-flow]').forEach(b => b.onclick = () => openHealthFromWhy(b.dataset.flow));
    enhanceDetails();
  }

  /* ---------- 탭 ---------- */
  const RENDER = { sound: renderSound, body: renderBody, why: renderWhy, health: renderHealth, snack: renderSnack };
  function switchTab(tab) {
    if (state.tab === tab && !state.flowId) return;
    stopAudio();
    state.tab = tab;
    if (tab !== 'health' || state.flowId) { state.flowId = null; state.result = null; }
    document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    pushHistory();
    RENDER[tab](); enhanceDetails();
    window.scrollTo(0, 0);
  }
  document.querySelectorAll('#nav button').forEach(b => b.onclick = () => switchTab(b.dataset.tab));

  /* ---------- 데이터 로드 ---------- */
  async function load() {
    try {
      const [sounds, body, health, toxic, snacks] = await Promise.all([
        fetch('data/sounds.json').then(r => r.json()),
        fetch('data/body-signals.json').then(r => r.json()),
        fetch('data/health-flows.json').then(r => r.json()),
        fetch('data/toxic-foods.json').then(r => r.json()),
        fetch('data/snacks.json').then(r => r.json()),
      ]);
      DATA = { sounds: sounds.items, body: body.items, breedTraits: body.breedTraits, health: health.items, snacks: snacks.items,
        toxicFoods: toxic.items, hospitalSymptoms: toxic.hospitalSymptoms, toxicSource: toxic.source, toxicReviewedAt: toxic.reviewedAt, toxicSourceUrl: toxic.sourceUrl || null };
      ensureProfiles(); renderProfileBar();
      const saved = history.state;
      if (saved && saved.app === 'meongpone') {
        applyHistory(saved);
      } else {
        RENDER[state.tab](); enhanceDetails(); replaceHistory();
      }
    } catch (e) {
      main.innerHTML = '<div class="empty">데이터를 불러오지 못했어요. 새로고침해주세요.</div>';
    }
  }
  main.innerHTML = '<div class="empty">불러오는 중…</div>';
  load();

  /* ---------- 강제 자동 업데이트 ---------- */
  if ('serviceWorker' in navigator) {
    const hadController = !!navigator.serviceWorker.controller;
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloading) return;
      reloading = true;
      location.reload();
    });
    navigator.serviceWorker.register('sw.js').then(reg => {
      reg.update().catch(() => {});
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update().catch(() => {});
      });
    }).catch(() => {});
  }
})();
