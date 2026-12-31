'use strict';
/* 멍포네 코어 로직: 왜 이래 해석 + 건강 등급 판정 + 병원용 요약.
   브라우저(window.MeongponeCore)와 Node 테스트 양쪽에서 쓴다. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MeongponeCore = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const GRADES = ['집에서 관찰', '예약 상담', '오늘 병원', '지금 응급'];

  /* ---------- 왜 이래? ---------- */
  // signal: bark|whine|growl|howl|tail|body
  // tension: loose|stiff|crouched|unknown
  // extra: {context:'door|food|play|alone|night|stranger|none', sudden:bool, painTouch:bool, appetiteChange:bool}
  const INTERPRETATIONS = {
    bark: [
      { id: 'alert', title: '경계·알림', base: 2, tension: { stiff: 3, unknown: 1 }, context: { door: 3, stranger: 3 },
        fit: '낮고 반복되는 짖음, 대상을 향한 시선', unfit: '몸이 느슨하고 놀이 자세가 함께 있으면 놀이 쪽도 봐야 해요',
        do: '대상을 확인하고, 강아지가 진정하면 조용히 칭찬하세요.', dont: '같이 소리 지르거나 혼내서 멈추게 하지 마세요.' },
      { id: 'demand', title: '요구·관심 끌기', base: 2, tension: { loose: 2 }, context: { food: 3, door: 1 },
        fit: '보호자나 원하는 물건을 번갈아 봄', unfit: '몸이 굳고 이빨이 보이면 경계·경고 쪽이 우선이에요',
        do: '짖음이 멈춘 순간에 원하는 것을 주거나 다른 행동을 시키세요.', dont: '짖을 때마다 바로 요구를 들어주면 짖음이 늘어날 수 있어요.' },
      { id: 'anxiety', title: '불안·흥분', base: 1, tension: { stiff: 1, crouched: 2 }, context: { alone: 3, night: 2, stranger: 1, thunder: 3 },
        fit: '혼자 있을 때, 서성임·헐떡임 동반', unfit: '특정 대상에만 반응하고 금방 진정되면 경계 쪽일 수 있어요',
        do: '자극을 줄이고 익숙한 자리에서 쉴 수 있게 해주세요. 천둥·큰 소음이면 숨은 개를 억지로 끌어내지 말고, 보호자가 침착하게 평소대로 행동하세요.', dont: '억지로 대상 가까이 데려가지 마세요.' },
      { id: 'play', title: '놀이 중 짖음', base: 1, tension: { loose: 3 }, context: { play: 4 },
        fit: '플레이 보우, 느슨한 몸, 번갈아 쉬는 놀이', unfit: '몸이 굳거나 한쪽이 계속 피하면 놀이가 아닐 수 있어요',
        do: '놀이를 잠깐 쉬며 흥분이 가라앉는지 확인하세요.', dont: '흥분이 높아진 상태에서 계속 부추기지 마세요.' },
    ],
    whine: [
      { id: 'need', title: '필요·요구', base: 2, tension: { loose: 2 }, context: { door: 3, food: 3 },
        fit: '문·밥그릇·장난감을 보며 낑낑거림', unfit: '갑자기 시작됐거나 만질 때 아파하면 통증 확인이 먼저예요',
        do: '화장실·물·자리처럼 기본 필요부터 확인하세요.', dont: '요구를 들어주기 전에 통증 신호가 없는지 먼저 보세요.' },
      { id: 'anxiety', title: '불안·두려움', base: 2, tension: { crouched: 3, stiff: 1 }, context: { alone: 3, night: 2, stranger: 2, thunder: 4 },
        fit: '외출 준비, 소음, 혼자 있을 때 심해짐', unfit: '움직이거나 만질 때만 나타나면 통증 쪽을 봐야 해요',
        do: '조용한 자리와 익숙한 물건으로 안정감을 주세요. 천둥·큰 소음이면 숨은 개를 억지로 끌어내지 말고, 보호자가 침착하게 집안을 천천히 이동하며 평소대로 행동하세요. 심하면 상담하세요.', dont: '혼내거나 억지로 안아 고정하지 마세요.' },
      { id: 'animal', title: '다른 동물에 대한 흥분·사냥 욕구', base: 0, tension: { stiff: 2, loose: 1 }, context: { animal: 5 },
        fit: '다른 개를 보고는 놀이·흥분일 수 있고, 새·작은 동물을 고정 응시하며 낑낑거리면 사냥 욕구일 수 있어요', unfit: '대상이 없어도 반복되면 불안·통증 쪽을 봐야 해요',
        do: '대상과 거리를 두고, 고정 응시가 풀리면 칭찬하세요.', dont: '흥분한 상태에서 대상 가까이 데려가지 마세요.' },
      { id: 'excite', title: '흥분·인사', base: 1, tension: { loose: 3 }, context: { door: 1, play: 3 },
        fit: '귀가·산책 준비 때 몸 전체가 흔들림', unfit: '밤에 갑자기 반복되면 통증·불안 쪽도 확인하세요',
        do: '흥분이 가라앉은 뒤 인사하고 산책을 시작하세요.', dont: '흥분한 상태에서 바로 문을 열어주지 마세요.' },
      { id: 'pain', title: '통증·몸 이상 가능성', base: 1, tension: { stiff: 2, crouched: 2 }, context: { night: 2 },
        fit: '갑작스러운 시작, 만지거나 움직일 때 심해짐, 절뚝거림·떨림 동반', unfit: '특정 요구 상황에서만 나타나고 평소와 같으면 요구 쪽일 수 있어요',
        do: '건강 체크에서 낑낑거림 항목을 먼저 확인하세요.', dont: '통증이 의심되는데 계속 만져서 확인하지 마세요.' },
    ],
    growl: [
      { id: 'distance', title: '거리를 달라는 경고', base: 2, tension: { stiff: 4, unknown: 1 }, context: { food: 4, stranger: 3, door: 2 },
        fit: '굳은 몸, 고정 응시, 음식·장난감·자리 앞', unfit: '몸이 느슨하고 플레이 보우가 있으면 놀이 소리일 수 있어요',
        do: '한 걸음 물러나고 강아지가 스스로 진정할 시간을 주세요.', dont: '손을 뻗거나 혼내서 으르렁을 멈추게 하지 마세요. 경고가 사라지면 물기 전 신호를 잃어요.' },
      { id: 'fear', title: '두려움·불편함', base: 2, tension: { crouched: 4, stiff: 1 }, context: { stranger: 3 },
        fit: '몸을 낮추고 피하려 함, 귀가 뒤로 붙음', unfit: '자원을 지키며 앞으로 다가오면 거리 경고 쪽이 강해요',
        do: '피할 공간을 만들어주고 스스로 다가올 때까지 기다리세요.', dont: '구석에 몰거나 억지로 만지지 마세요.' },
      { id: 'play', title: '놀이 중 소리', base: 1, tension: { loose: 4 }, context: { play: 4 },
        fit: '느슨한 몸, 플레이 보우, 번갈아 쉬는 놀이', unfit: '몸이 굳거나 시선이 고정되면 즉시 놀이를 중단하세요',
        do: '놀이를 잠깐 멈춰 몸이 계속 느슨한지 확인하세요.', dont: '으르렁이 커지는데 장난감을 계속 흔들지 마세요.' },
      { id: 'pain', title: '통증 가능성', base: 0, tension: { stiff: 2, crouched: 1 }, context: {},
        fit: '만지거나 움직일 때만 으르렁거림, 갑자기 생긴 변화', unfit: '음식·장난감 앞에서만 나타나면 자원 지키기 쪽일 수 있어요',
        do: '만지는 것을 멈추고 건강 체크를 확인하세요.', dont: '아픈 부위를 반복해서 눌러 확인하지 마세요.' },
    ],
    howl: [
      { id: 'social', title: '사회적 호출·응답', base: 3, tension: { loose: 2, unknown: 1 }, context: { door: 2, stranger: 1 },
        fit: '사이렌·다른 개 소리에 맞춰 길게 울음', unfit: '혼자 있을 때만 반복되면 분리 불안 쪽도 봐야 해요',
        do: '유발 소리가 끝나면 진정되는지 확인하세요.', dont: '같이 하울링해서 부추기지 마세요.' },
      { id: 'anxiety', title: '불안·분리 스트레스', base: 2, tension: { stiff: 1, crouched: 2 }, context: { alone: 4, night: 2 },
        fit: '혼자 있을 때 반복, 서성임·파괴 행동 동반', unfit: '특정 소리에만 짧게 반응하면 사회적 응답일 수 있어요',
        do: '혼자 있는 시간을 짧게 나눠 연습하고 기록을 남기세요.', dont: '돌아와서 혼내지 마세요. 원인과 연결되지 않아요.' },
      { id: 'discomfort', title: '불편함·몸 이상 가능성', base: 0, tension: { stiff: 1, crouched: 2 }, context: { night: 2 },
        fit: '밤에 갑자기, 평소와 다른 울음, 식욕·활동 변화 동반', unfit: '사이렌에만 반응하고 평소와 같으면 가능성이 낮아요',
        do: '반복되면 건강 체크와 기록으로 패턴을 확인하세요.', dont: '갑작스러운 변화인데 습관으로만 넘기지 마세요.' },
    ],
    tail: [
      { id: 'excite', title: '흥분·반가움', base: 2, tension: { loose: 4 }, context: { door: 2, play: 2 },
        fit: '몸 전체가 느슨하게 흔들리고 입이 열려 있음', unfit: '몸이 굳고 꼬리만 빠르게 흔들면 긴장일 수 있어요',
        do: '몸 전체가 느슨한지 함께 보고 인사하세요.', dont: '꼬리 흔들기만 보고 기쁨으로 단정하지 마세요.' },
      { id: 'tension', title: '긴장·경계', base: 2, tension: { stiff: 4 }, context: { stranger: 3, door: 2 },
        fit: '꼬리가 높고 뻣뻣하게 빠르게 흔들림, 고정 응시', unfit: '몸이 느슨하고 시선이 부드러우면 반가움 쪽일 수 있어요',
        do: '거리를 두고 강아지가 스스로 진정하게 해주세요.', dont: '긴장한 상태에서 얼굴을 가까이 대지 마세요.' },
      { id: 'anxiety', title: '불안·달래기', base: 1, tension: { crouched: 4 }, context: { stranger: 2 },
        fit: '꼬리가 낮거나 다리 사이에 말리고 몸을 낮춤', unfit: '놀이 중 느슨하게 낮으면 놀이 신호일 수 있어요',
        do: '피할 공간을 주고 스스로 다가오게 하세요.', dont: '억지로 끌어내거나 안지 마세요.' },
    ],
    body: [
      { id: 'relax', title: '이완·편안함', base: 2, tension: { loose: 4 }, context: { night: 1 },
        fit: '몸이 느슨하고 호흡이 고르며 시선이 부드러움', unfit: '배를 보이며 굳어 있으면 복종·불안일 수 있어요',
        do: '지금 환경을 유지하고 방해하지 마세요.', dont: '쉬는 중에 갑자기 깨워 만지지 마세요.' },
      { id: 'stress', title: '스트레스·완화 신호', base: 2, tension: { crouched: 3, stiff: 1 }, context: { stranger: 2, alone: 1 },
        fit: '입술 핥기, 고개 돌리기, 하품, 몸 낮추기', unfit: '놀이 직후 하품은 단순 피로일 수도 있어요',
        do: '자극을 줄이고 쉴 공간을 주세요. 보호자가 하품·고개 돌리기를 흉내 낸다고 진정되는 게 아니에요. 보호자가 침착하게 행동하는 것이 핵심이에요.', dont: '신호를 무시하고 계속 다가가 만지지 마세요.' },
      { id: 'alert', title: '경계·집중', base: 2, tension: { stiff: 4 }, context: { door: 3, stranger: 3 },
        fit: '얼어붙음, 고정 응시, 귀가 앞으로 향함', unfit: '몸이 느슨해지면 단순 관심일 수 있어요',
        do: '대상을 확인하고 거리를 확보하세요.', dont: '굳은 상태에서 손을 뻗지 마세요.' },
      { id: 'play', title: '놀이 초대', base: 1, tension: { loose: 3 }, context: { play: 4 },
        fit: '플레이 보우, 엉덩이를 올리고 앞다리를 낮춤', unfit: '한쪽이 계속 피하면 놀이가 아닐 수 있어요',
        do: '짧게 놀고 중간중간 쉬는 시간을 주세요.', dont: '흥분이 과해지면 놀이를 계속 이어가지 마세요.' },
    ],
  };

  function strengthOf(score, top) {
    if (score >= top - 1 && score >= 4) return '근거 강함';
    if (score >= 3) return '가능함';
    return '낮음';
  }

  function interpretWhy(signal, tension, extra) {
    extra = extra || {};
    const list = (INTERPRETATIONS[signal] || []).map(function (it) {
      let score = it.base + ((it.tension && it.tension[tension]) || 0);
      if (extra.context && it.context && it.context[extra.context]) score += it.context[extra.context];
      if (it.id === 'pain') {
        if (extra.sudden) score += 3;
        if (extra.painTouch) score += 4;
        if (extra.appetiteChange) score += 2;
      }
      return Object.assign({}, it, { score: score });
    }).sort(function (a, b) { return b.score - a.score; });
    const top = list.length ? list[0].score : 0;
    const ranked = list.slice(0, 3).map(function (it) {
      return { id: it.id, title: it.title, score: it.score, strength: strengthOf(it.score, top),
               fit: it.fit, unfit: it.unfit, do: it.do, dont: it.dont };
    });
    return {
      ranked: ranked,
      do: ranked.length ? ranked[0].do : '',
      dont: ranked.length ? ranked[0].dont : '',
      // 낑낑거림 통증 경고는 추가 단서를 접어둔 상태에서도 항상 표시한다.
      painWarning: signal === 'whine',
      healthFirst: !!(extra.painTouch || (extra.sudden && signal === 'whine')),
    };
  }

  /* ---------- 건강 체크 ---------- */
  // flow.questions[].options[].level: 0 관찰 / 1 예약 / 2 오늘 / 3 응급
  // 응급 신호(level 3)는 다른 답과 무관하게 지금 응급으로 강제된다.
  function evaluateHealth(flow, answers) {
    answers = answers || {};
    let level = 0;
    const chosen = [];
    (flow.questions || []).forEach(function (q) {
      const optId = answers[q.id];
      if (!optId) return;
      const opt = (q.options || []).find(function (o) { return o.id === optId; });
      if (!opt) return;
      chosen.push({ question: q.label, answer: opt.label, level: opt.level || 0 });
      if ((opt.level || 0) > level) level = opt.level || 0;
    });
    const why = (flow.why && flow.why[level]) || '';
    const recheck = (flow.recheck && flow.recheck[level]) || '';
    return {
      level: level,
      grade: GRADES[level],
      chosen: chosen,
      why: why,
      recheck: recheck,
      common: flow.common || [],
      serious: flow.serious || [],
      do: flow.do || [],
      dont: flow.dont || [],
      notes: flow.notes || [],
      source: flow.source || '',
      reviewedAt: flow.reviewedAt || '',
    };
  }

  function buildVetSummary(flow, result, date) {
    const d = date || new Date();
    const pad = function (n) { return String(n).padStart(2, '0'); };
    const stamp = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    const lines = [
      '[멍포네 건강 요약]',
      '기록 시간: ' + stamp,
      '체크 항목: ' + flow.title,
      '안내 등급: ' + result.grade + ' (병명 진단이 아닌 병원 방문 시점 안내)',
      '선택한 내용:',
    ];
    result.chosen.forEach(function (c) { lines.push('- ' + c.question + ': ' + c.answer); });
    if (result.recheck) lines.push('다시 확인할 내용: ' + result.recheck);
    return lines.join('\n');
  }

  return { GRADES: GRADES, interpretWhy: interpretWhy, evaluateHealth: evaluateHealth, buildVetSummary: buildVetSummary };
});
