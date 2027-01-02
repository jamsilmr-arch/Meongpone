'use strict';
/* 멍게 코어 로직: 종합 해석 + 건강 등급 판정 + 병원용 요약.
   브라우저(window.MeongponeCore)와 Node 테스트 양쪽에서 쓴다. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MeongponeCore = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const GRADES = ['집에서 관찰', '예약 상담', '오늘 병원', '지금 응급'];
  // 등급은 색상만이 아니라 아이콘 모양+텍스트로도 구분한다.
  const GRADE_META = [
    { level: 0, grade: '집에서 관찰', icon: '◎' },
    { level: 1, grade: '예약 상담', icon: '▦' },
    { level: 2, grade: '오늘 병원', icon: '◐' },
    { level: 3, grade: '지금 응급', icon: '⚠' },
  ];
  function gradeMeta(level) { return GRADE_META[level] || GRADE_META[0]; }

  /* ---------- 다견 프로필 ---------- */
  // stored: {profiles:[{id,name}], activeId} 또는 null. legacyRecords: profileId 없는 기존 기록.
  // 기존 기록은 첫 프로필로 마이그레이션하고, 어떤 기록도 버리지 않는다.
  function normalizeProfiles(stored, legacyRecords) {
    let profiles = stored && Array.isArray(stored.profiles)
      ? stored.profiles.filter(function (p) { return p && p.id && p.name; })
          .map(function (p) { return { id: String(p.id), name: String(p.name) }; })
      : [];
    if (!profiles.length) profiles = [{ id: 'profile-1', name: '우리 강아지' }];
    let activeId = stored && profiles.some(function (p) { return p.id === stored.activeId; })
      ? stored.activeId : profiles[0].id;
    const records = (Array.isArray(legacyRecords) ? legacyRecords : []).map(function (rec) {
      const copy = Object.assign({}, rec);
      if (!copy.profileId || !profiles.some(function (p) { return p.id === copy.profileId; })) {
        copy.profileId = profiles[0].id;
      }
      return copy;
    });
    return { profiles: profiles, activeId: activeId, records: records };
  }

  /* ---------- 종합 해석 ---------- */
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


  // v3 확장 신호 10종. 의료 원인이 가능한 신호는 건강 체크 연결을 함께 둔다.
  function I(id,title,base,tension,context,tags,fit,unfit,doText,dontText,health) {
    return { id:id, title:title, base:base, tension:tension||{}, context:context||{}, tags:tags||[],
      fit:fit, unfit:unfit, do:doText, dont:dontText, health:health||null };
  }
  Object.assign(INTERPRETATIONS, {
    licking: [
      I('medical-skin','피부·발 불편 가능성',2,{stiff:1,crouched:1},{care:2,vetGroom:1},['medical','pain'],
        '같은 부위를 반복해서 핥음, 붉음·붓기·냄새·탈모 동반','식사 직후 입 주변만 잠깐 핥으면 정상 범위일 수 있어요',
        '핥는 부위와 횟수를 기록하고 건강 체크(발 핥기·몸 긁기)를 먼저 확인하세요.','핥지 못하게 혼내거나 쓴맛 제품만으로 원인을 덮지 마세요.',
        {flowId:'paw-licking',label:'발 핥기 건강 체크'}),
      I('medical-gi','소화기 불편 가능성',1,{crouched:2,stiff:1},{meal:2,bedtime:1,night:1},['medical','pain'],
        '바닥·이불·허공을 반복해서 핥음, 침·구역질·식욕 변화 동반','특정 음식 냄새에만 반응하고 곧 멈추면 탐색일 수 있어요',
        '반복 시간과 구토·식욕 변화를 기록해 건강 체크와 연결하세요.','불안으로만 단정하고 지켜보지 마세요.',
        {flowId:'paw-licking',label:'핥기 건강 체크'}),
      I('self-soothe','불안·스스로 진정하려는 행동 가능성',1,{crouched:2},{alone:3,leavingPrep:3,thunder:3,newHome:2,guest:1},['anxiety','stress'],
        '혼자 있을 때나 환경 변화 뒤 반복되고 다른 스트레스 신호가 함께 있음','피부 병변이나 소화 증상이 있으면 의료 원인 확인이 먼저예요',
        '자극을 줄이고 쉴 자리와 씹을 거리를 제공하며 반복 패턴을 기록하세요.','억지로 중단시키거나 혼내지 마세요.'),
      I('taste-groom','맛·냄새 확인 또는 그루밍 가능성',1,{loose:3},{meal:3,play:1},['relax','need'],
        '식사 뒤 입 주변을 핥거나 몸이 느슨하게 짧게 핥음','같은 부위를 오래 반복하거나 상처가 생기면 의료 확인이 필요해요',
        '짧게 끝나고 평소와 같으면 관찰하세요.','반복이 늘어도 습관으로만 넘기지 마세요.'),
    ],
    paw: [
      I('need-attention','요구·관심 신호 가능성',2,{loose:2},{meal:2,walkPrep:2,homecoming:2,door:1},['need','social'],
        '보호자와 원하는 대상을 번갈아 보고 몸이 느슨함','한쪽 발만 들고 있거나 만질 때 피하면 통증 쪽을 봐야 해요',
        '원하는 것이 무엇인지 확인하되, 조용히 기다린 순간에 반응하세요.','칠 때마다 바로 요구를 들어줘 반복을 강화하지 마세요.'),
      I('play','놀이 초대 가능성',1,{loose:3},{play:4,homecoming:1},['play','social'],
        '플레이 보우, 느슨한 꼬리, 장난감을 가져옴','몸이 굳거나 계속 피하면 놀이가 아닐 수 있어요',
        '짧게 놀고 흥분이 오르면 쉬는 시간을 주세요.','흥분한 상태에서 손으로 거칠게 놀지 마세요.'),
      I('uncertainty','불안·확인하려는 행동 가능성',1,{crouched:2,stiff:1},{guest:2,child:2,vetGroom:2,care:2,newHome:2},['anxiety','stress','fear'],
        '낯선 상황, 입술 핥기·고개 돌리기·몸 낮추기 동반','몸 전체가 느슨하고 놀이 자세면 놀이 쪽일 수 있어요',
        '거리를 두고 스스로 진정할 시간을 주세요.','억지로 만지거나 대상 가까이 데려가지 마세요.'),
      I('paw-discomfort','발·다리 불편 가능성',0,{stiff:2,crouched:1},{care:2,vetGroom:1},['medical','pain'],
        '한쪽 발을 들거나 핥고, 절뚝거림·만질 때 피함이 함께 있음','양발을 번갈아 가볍게 치고 평소와 같으면 요구 쪽일 수 있어요',
        '발바닥 이물질과 절뚝거림을 확인하고 건강 체크로 연결하세요.','아픈 발을 반복해서 눌러 확인하지 마세요.',
        {flowId:'limping',label:'절뚝거림 건강 체크'}),
    ],
    follow: [
      I('routine-attachment','일상·애착 행동 가능성',2,{loose:3},{homecoming:2,meal:1,walkPrep:1},['social','relax'],
        '몸이 느슨하고 평소 패턴과 같으며 혼자서도 쉴 수 있음','갑자기 심해지고 혼자 못 쉬면 불안·몸 이상을 봐야 해요',
        '예측 가능한 일과를 유지하고 스스로 쉬는 자리도 마련하세요.','붙어 있는 행동을 혼내지 마세요.'),
      I('separation-anxiety','분리 불안 가능성',1,{crouched:2,stiff:1},{leavingPrep:4,alone:3,newHome:2},['anxiety','stress'],
        '외출 준비에 붙고 헐떡임·서성임·파괴 행동이 함께 있음','특정 요구가 해결되면 바로 쉬면 필요 쪽일 수 있어요',
        '혼자 있는 시간을 짧게 나눠 연습하고 패턴을 기록하세요.','외출 직전 과하게 달래거나 돌아와 혼내지 마세요.'),
      I('need','필요·요구 가능성',1,{loose:2},{meal:3,walkPrep:3,door:2},['need'],
        '밥그릇·문·리드줄 쪽으로 유도함','식욕 저하·무기력·통증 신호가 함께면 건강 확인이 먼저예요',
        '물·화장실·식사·산책 같은 기본 필요를 확인하세요.','요구를 확인하지 않고 계속 밀어내지 마세요.'),
      I('discomfort','몸 불편·불안정 가능성',0,{crouched:2,stiff:1},{night:2,bedtime:2},['medical','pain','anxiety'],
        '평소와 다르게 갑자기 붙고 떨림·식욕·활동 변화 동반','오래된 습관이고 컨디션이 평소와 같으면 가능성이 낮아요',
        '변화 시점과 동반 증상을 기록해 건강 체크를 확인하세요.','갑작스러운 변화를 애교로만 넘기지 마세요.',
        {flowId:'lethargy',label:'무기력 건강 체크'}),
    ],
    hide: [
      I('fear-avoid','두려움·피하려는 신호 가능성',2,{crouched:4,stiff:1},{guest:3,child:3,thunder:4,vetGroom:3,care:2,car:2},['fear','anxiety','stress'],
        '몸을 낮추고 귀가 붙으며 자극에서 멀어짐','스스로 쉬는 자리에서 느슨하게 자면 휴식일 수 있어요',
        '숨을 공간을 보장하고 자극과 거리를 두세요.','억지로 끌어내거나 구석에 몰지 마세요.'),
      I('pain-illness','통증·몸 이상 가능성',1,{crouched:3,stiff:1},{night:2,bedtime:2},['medical','pain'],
        '평소와 다르게 숨고 식욕·활동·움직임이 변함','큰 소음 직후에만 숨고 곧 회복하면 두려움 쪽일 수 있어요',
        '억지로 꺼내지 말고 건강 체크와 변화 양상을 먼저 확인하세요.','아픈지 보려고 반복해서 만지지 마세요.',
        {flowId:'lethargy',label:'무기력 건강 체크'}),
      I('noise-sensitivity','소음 민감성 가능성',1,{crouched:3},{thunder:5,guest:1,newHome:1},['fear','anxiety'],
        '천둥·폭죽·큰 소리와 시간적으로 맞물림','소음이 없어도 계속 숨으면 통증·불안 쪽도 봐야 해요',
        '조용한 은신처와 익숙한 물건을 두고 보호자가 침착하게 행동하세요.','소음에 반복 노출해 익숙해지게 하지 마세요.'),
      I('rest-privacy','휴식·혼자 있고 싶은 상태 가능성',1,{loose:3},{bedtime:3,night:1},['relax'],
        '익숙한 자리에서 몸이 느슨하고 부르면 평소대로 반응함','떨림·헐떡임·식욕 저하가 함께면 휴식으로 단정하지 마세요',
        '쉬는 공간을 존중하고 방해하지 마세요.','쉬는 중에 갑자기 깨워 만지지 마세요.'),
    ],
    pace: [
      I('anxiety','불안·긴장 가능성',2,{stiff:2,crouched:2},{leavingPrep:3,alone:3,thunder:3,guest:2,newHome:3,vetGroom:2},['anxiety','stress','fear'],
        '헐떡임·낑낑거림·입술 핥기와 함께 반복','화장실·물 요구가 해결되면 멈추면 필요 쪽일 수 있어요',
        '자극을 줄이고 익숙한 자리에서 쉴 수 있게 하세요.','계속 따라다니며 만져 진정시키려 하지 마세요.'),
      I('need','화장실·물·자리 필요 가능성',1,{loose:1,stiff:1},{door:3,meal:1,bedtime:2,night:2},['need'],
        '문·물그릇·잠자리 쪽을 오감','배뇨 곤란·구토·배 팽창이 있으면 건강 확인이 먼저예요',
        '화장실, 물, 온도, 잠자리를 순서대로 확인하세요.','필요 신호를 불안으로만 넘기지 마세요.'),
      I('pain-discomfort','통증·몸 불편 가능성',1,{stiff:2,crouched:2},{night:3,bedtime:3},['medical','pain'],
        '눕지 못하고 자세를 바꾸거나 낑낑거림·떨림 동반','특정 자극이 있을 때만 나타나면 불안 쪽도 봐야 해요',
        '밤 서성임 건강 체크를 확인하고 동반 증상을 기록하세요.','통증이 의심되는데 운동으로 지치게 하지 마세요.',
        {flowId:'night-wandering',label:'밤 서성임 건강 체크'}),
      I('cognitive-sensory','노령·인지·감각 변화 가능성',0,{unknown:1,crouched:1},{night:4,bedtime:4,newHome:2},['cognitive','medical','anxiety'],
        '노령견에서 밤에 방향을 잃거나 수면 리듬이 바뀜','젊고 특정 소음에만 반응하면 불안 쪽일 수 있어요',
        '밤 환경과 동선을 일정하게 두고 건강 상담 기준을 확인하세요.','나이 탓으로만 넘기지 마세요.',
        {flowId:'night-wandering',label:'밤 서성임 건강 체크'}),
    ],
    belly: [
      I('relax','이완·편안함 가능성',2,{loose:4},{homecoming:1,play:1,bedtime:1},['relax','social'],
        '몸 전체가 느슨하고 입이 열려 있으며 스스로 다가옴','몸이 굳고 꼬리가 말리면 불안·달래기 쪽을 봐야 해요',
        '만지기를 멈췄을 때 다시 원하는지 확인하며 천천히 반응하세요.','배를 보인다고 항상 만져달라는 뜻으로 단정하지 마세요.'),
      I('appeasement','불안·달래기 신호 가능성',1,{crouched:4,stiff:2},{guest:3,child:3,vetGroom:2,care:2},['fear','anxiety','stress'],
        '몸이 굳고 귀가 붙으며 시선을 피하거나 꼬리가 말림','느슨하게 구르고 스스로 접촉을 이어가면 이완 쪽일 수 있어요',
        '손을 거두고 거리와 선택권을 주세요.','굳은 상태에서 배를 계속 만지지 마세요.'),
      I('play','놀이 초대 가능성',1,{loose:3},{play:4,homecoming:1},['play','social'],
        '플레이 보우와 번갈아 쉬는 놀이가 함께 있음','한쪽이 피하거나 몸이 굳으면 놀이가 아닐 수 있어요',
        '짧게 놀고 중간에 쉬며 몸이 느슨한지 확인하세요.','흥분이 과해지면 놀이를 계속 부추기지 마세요.'),
      I('cooling-itch','체온 조절·가려움 가능성',0,{loose:1},{bedtime:1,care:1},['medical','relax'],
        '더운 환경에서 배를 식히거나 같은 부위를 긁고 핥음','붉음·상처·반복 긁기가 있으면 피부 확인이 필요해요',
        '실내 온도와 피부 상태를 확인하세요.','가려움을 애교로만 넘기지 마세요.',
        {flowId:'scratching',label:'몸 긁기 건강 체크'}),
    ],
    bring: [
      I('play','놀이 초대 가능성',2,{loose:4},{play:4,homecoming:2,walkPrep:1},['play','social'],
        '몸이 느슨하고 물건을 놓고 다시 가져옴','물건을 지키며 굳으면 자원 지키기 쪽을 봐야 해요',
        '짧게 놀고 물건을 놓는 행동을 칭찬하세요.','억지로 빼앗아 놀이를 끝내지 마세요.'),
      I('learned-attention','학습된 관심·요구 가능성',1,{loose:2},{meal:1,homecoming:2,door:1},['need','social'],
        '보호자를 보며 반복하고 반응하면 행동이 늘어남','불안 신호와 함께 물고 다니면 스스로 진정하려는 행동일 수 있어요',
        '원하는 반응은 차분한 행동 뒤에 주고 대체 장난감을 제공하세요.','매번 바로 반응해 요구를 강화하지 마세요.'),
      I('resource-guard','자원 지키기 가능성',0,{stiff:4,crouched:1},{meal:2,child:2,guest:1},['resource','fear','alert'],
        '물건 위에서 굳고 고정 응시·으르렁·이빨 보임','느슨하게 놓고 물러나면 놀이 쪽일 수 있어요',
        '거리를 두고 더 가치 있는 간식과 교환하는 방식으로 안전하게 분리하세요.','손으로 억지로 빼앗거나 혼내지 마세요.'),
      I('self-soothe','불안·스스로 진정하려는 행동 가능성',1,{crouched:2},{alone:2,leavingPrep:3,thunder:2,newHome:2},['anxiety','stress'],
        '익숙한 물건을 물고 다니며 서성임·낑낑거림 동반','놀이 자세가 분명하면 놀이 쪽일 수 있어요',
        '안전한 씹을 거리와 쉴 자리를 제공하고 패턴을 기록하세요.','물건을 빼앗아 불안을 키우지 마세요.'),
    ],
    headTilt: [
      I('listening','소리·말에 집중하는 행동 가능성',2,{loose:3,unknown:1},{homecoming:1,play:1},['social','relax'],
        '특정 소리나 말에 잠깐 기울이고 곧 원래 자세로 돌아옴','계속 한쪽으로 기울거나 비틀거리면 귀·전정 확인이 필요해요',
        '잠깐의 반응이면 관찰하고 반복 여부를 기록하세요.','귀여운 행동으로만 단정하지 마세요.'),
      I('social-response','사회적 반응 가능성',1,{loose:2},{homecoming:2,guest:1},['social'],
        '보호자 말과 표정에 맞춰 반응하고 몸이 느슨함','반응이 없어도 계속 기울면 건강 쪽을 봐야 해요',
        '차분히 말을 걸고 몸 전체가 느슨한지 확인하세요.','계속 소리를 내며 반복시키지 마세요.'),
      I('ear-vestibular','귀·전정 문제 가능성',0,{stiff:2,crouched:2},{vetGroom:1,care:2},['medical','pain'],
        '한쪽으로 계속 기울어짐, 비틀거림, 눈 떨림, 구토, 귀 냄새·분비물','소리에만 잠깐 반응하고 균형이 정상이면 가능성이 낮아요',
        '귀 건강 체크로 바로 연결하고 지속 시간을 기록하세요.','귀 안을 깊이 닦거나 약을 임의로 넣지 마세요.',
        {flowId:'ear',label:'귀 건강 체크'}),
      I('sensory-compensation','시력·청력 변화 보상 가능성',0,{unknown:2},{newHome:1,night:1},['cognitive','medical'],
        '노령견에서 소리 방향을 찾기 어려워하거나 밤에 더 불안해함','젊고 특정 소리에만 잠깐 반응하면 집중 쪽일 수 있어요',
        '반응 변화와 밤 행동을 기록해 상담 기준을 확인하세요.','나이 탓으로만 넘기지 마세요.',
        {flowId:'night-wandering',label:'밤 서성임 건강 체크'}),
    ],
    shakeOff: [
      I('stress-release','긴장 뒤 이완·전환 신호 가능성',2,{loose:3},{guest:2,child:2,vetGroom:2,care:3,car:2},['stress','relax'],
        '만지기·목욕·낯선 만남 뒤 한 번 털고 몸이 느슨해짐','계속 반복하거나 귀를 긁으면 귀·피부 확인이 필요해요',
        '자극을 줄이고 스스로 진정할 시간을 주세요.','털기를 혼내거나 억지로 멈추게 하지 마세요.'),
      I('wet-itch','젖음·가려움·피부 불편 가능성',1,{stiff:1},{care:4,vetGroom:2},['medical'],
        '목욕 뒤, 몸 긁기·발 핥기·붉음 동반','건조한 상태에서 한 번만 털고 평소와 같으면 전환 신호일 수 있어요',
        '피부와 귀 상태를 확인하고 반복되면 건강 체크로 연결하세요.','피부 이상을 습관으로만 넘기지 마세요.',
        {flowId:'scratching',label:'몸 긁기 건강 체크'}),
      I('ear-discomfort','귀 불편 가능성',0,{crouched:1,stiff:2},{care:3,vetGroom:2},['medical','pain'],
        '머리 흔들기가 반복되고 귀 긁기·냄새·분비물·기울어짐 동반','몸 전체를 한 번 털고 끝나면 가능성이 낮아요',
        '귀 건강 체크를 확인하세요.','귀 안을 깊이 닦거나 임의로 약을 넣지 마세요.',
        {flowId:'ear',label:'귀 건강 체크'}),
      I('excitement-reset','흥분 뒤 진정하려는 행동 가능성',1,{loose:2},{play:3,homecoming:2,walkPrep:1},['play','stress'],
        '놀이·인사 뒤 한 번 털고 호흡과 몸이 가라앉음','몸이 계속 굳거나 피하면 스트레스 쪽을 봐야 해요',
        '놀이를 잠깐 쉬고 흥분이 가라앉는지 확인하세요.','흥분이 높은 상태에서 계속 부추기지 마세요.'),
    ],
    yawnLip: [
      I('stress-appeasement','스트레스·완화 신호 가능성',2,{crouched:3,stiff:1},{guest:3,child:3,vetGroom:3,care:3,car:2,newHome:2},['stress','fear','anxiety'],
        '입술 핥기·하품·고개 돌리기·몸 낮추기가 함께 있음','잠자리에서 몸이 느슨하게 하품하면 피로일 수 있어요',
        '자극을 줄이고 거리와 쉴 공간을 주세요.','신호를 무시하고 계속 다가가 만지지 마세요.'),
      I('tired-relax','피로·이완 가능성',1,{loose:3},{bedtime:4,night:2},['relax'],
        '잠자리·휴식 중 몸이 느슨하고 호흡이 고름','낯선 상황에서 반복되면 스트레스 쪽을 봐야 해요',
        '쉬는 환경을 유지하고 방해하지 마세요.','쉬는 중에 갑자기 깨우지 마세요.'),
      I('nausea-gi','메스꺼움·소화기 불편 가능성',0,{crouched:2,stiff:1},{meal:2,car:4},['medical','pain'],
        '침 흘림·구역질·식욕 저하·차 안 멀미와 함께 반복','특정 자극 뒤 한 번만 나타나면 완화 신호일 수 있어요',
        '침·입 냄새와 구토 건강 체크를 확인하세요.','메스꺼움이 의심되는데 억지로 먹이지 마세요.',
        {flowId:'drooling',label:'침·입 냄새 건강 체크'}),
      I('pain-discomfort','통증·몸 불편 가능성',0,{stiff:2,crouched:2},{care:2,vetGroom:2,night:1},['medical','pain'],
        '만질 때 피하고 자세 변화·식욕·활동 변화 동반','휴식 중 한 번 하품하고 평소와 같으면 가능성이 낮아요',
        '변화와 동반 증상을 기록해 건강 체크를 확인하세요.','아픈 부위를 반복해서 만져 확인하지 마세요.',
        {flowId:'whining',label:'낑낑거림 건강 체크'}),
    ],
  });

  const WHY_SIGNAL_GROUPS = [
    { id:'sound', label:'소리', signals:[
      ['bark','짖음','반복해서 짖음'],['whine','낑낑거림','높게 울음'],
      ['growl','으르렁','낮게 그르렁거림'],['howl','하울링','길게 울음'],
    ]},
    { id:'body', label:'동작', signals:[
      ['tail','꼬리 흔들기','소리는 없음'],['body','동작만','자세·표정 변화'],
      ['licking','핥기','발·몸·바닥을 핥음'],['paw','앞발로 치기','툭툭 치거나 올림'],
      ['follow','따라다니기','계속 붙어 다님'],['hide','숨기·피하기','멀어지거나 숨음'],
      ['pace','서성임','앉지 못하고 오감'],['belly','배 보이기','누워 배를 드러냄'],
      ['bring','물건 물어오기','장난감·물건을 가져옴'],['headTilt','고개 갸우뚱','한쪽으로 기울임'],
      ['shakeOff','몸 털기','몸이나 머리를 털음'],['yawnLip','하품·입술 핥기','하품하거나 입술을 핥음'],
    ]},
  ];
  const WHY_CONTEXTS = [
    ['none','해당 없음'],['door','현관·낯선 소리'],['food','음식·장난감 앞'],['play','놀이 중'],
    ['alone','혼자 있을 때'],['night','밤'],['stranger','낯선 사람·개'],['thunder','천둥·큰 소음'],['animal','다른 동물'],
    ['walkPrep','산책 준비'],['homecoming','보호자 귀가'],['leavingPrep','외출 준비'],['meal','식사 전후'],
    ['bedtime','잠자리·밤중'],['guest','손님 방문'],['child','어린이와 함께'],['vetGroom','병원·미용'],
    ['car','차 안'],['care','목욕·발톱·귀 청소'],['newHome','새 물건·이사'],
  ];
  const WHY_CLUES = [
    ['sudden','갑자기 시작됐어요'],['painTouch','만지거나 움직일 때 아파해요'],['appetiteChange','식욕·활동이 변했어요'],
    ['different','평소와 달라요'],['repeated','반복되거나 오래 지속돼요'],['resourceGuard','먹이·장난감·자리를 지켜요'],
    ['environmentChange','최근 환경이 바뀌었어요'],['senior','노령견이에요'],
  ];
  const WHY_AVOIDANCE = [['can','대상을 피할 수 있어요'],['cannot','피하기 어려운 상황이에요']];

  const EXISTING_TAGS = {
    bark:{alert:['alert','fear'],demand:['need','social'],anxiety:['anxiety','stress','fear'],play:['play','social']},
    whine:{need:['need'],anxiety:['anxiety','stress','fear'],animal:['alert','play'],excite:['play','social'],pain:['medical','pain']},
    growl:{distance:['resource','alert','fear'],fear:['fear','anxiety','stress'],play:['play','social'],pain:['medical','pain']},
    howl:{social:['social'],anxiety:['anxiety','stress'],discomfort:['medical','pain']},
    tail:{excite:['play','social'],tension:['alert','fear','stress'],anxiety:['fear','anxiety','stress']},
    body:{relax:['relax'],stress:['stress','fear','anxiety'],alert:['alert','fear'],play:['play','social']},
  };
  Object.keys(EXISTING_TAGS).forEach(function(signal){
    INTERPRETATIONS[signal].forEach(function(it){ it.tags = EXISTING_TAGS[signal][it.id] || []; });
  });
  const SIGNAL_HEALTH = {
    whine:{flowId:'whining',label:'낑낑거림 건강 체크'},
    growl:{flowId:'whining',label:'통증·낑낑거림 건강 체크'},
    howl:{flowId:'night-wandering',label:'밤 서성임 건강 체크'},
    licking:{flowId:'paw-licking',label:'발 핥기 건강 체크'},
    hide:{flowId:'lethargy',label:'무기력 건강 체크'},
    pace:{flowId:'night-wandering',label:'밤 서성임 건강 체크'},
    headTilt:{flowId:'ear',label:'귀 건강 체크'},
  };
  const CONTEXT_TAG_WEIGHTS = {
    walkPrep:{play:2,social:2,need:1,anxiety:1}, homecoming:{social:3,play:2,need:1,alert:1},
    leavingPrep:{anxiety:4,stress:3,fear:2}, meal:{need:3,resource:2,medical:1},
    bedtime:{relax:2,anxiety:2,medical:2,cognitive:2}, guest:{alert:3,fear:3,anxiety:2,social:1},
    child:{fear:3,anxiety:3,stress:2,alert:1}, vetGroom:{fear:4,anxiety:3,stress:3,pain:1},
    car:{anxiety:3,stress:2,medical:2,play:1}, care:{fear:3,stress:3,pain:2,medical:1},
    newHome:{anxiety:4,stress:3,fear:2},
    door:{alert:2,need:1}, food:{resource:2,need:2}, play:{play:2,social:1}, alone:{anxiety:3,stress:2},
    night:{anxiety:2,medical:2,cognitive:2}, stranger:{alert:2,fear:2,anxiety:1},
    thunder:{fear:4,anxiety:3,stress:2}, animal:{alert:3,play:2},
  };
  const CLUE_TAG_WEIGHTS = {
    sudden:{medical:3,pain:3,anxiety:1}, painTouch:{medical:4,pain:4},
    appetiteChange:{medical:3,pain:2,cognitive:1}, different:{medical:3,pain:2,anxiety:2,cognitive:2},
    repeated:{medical:2,anxiety:2,stress:2,resource:1}, resourceGuard:{resource:5,alert:3,fear:1},
    environmentChange:{anxiety:3,stress:3,fear:2}, senior:{cognitive:4,medical:2,pain:1,anxiety:1},
  };
  function tagWeight(tags, weights) {
    if (!weights) return 0;
    return (tags || []).reduce(function(sum,tag){ return sum + (weights[tag] || 0); }, 0);
  }

  function strengthOf(score, top) {
    if (score >= top - 1 && score >= 4) return '근거 강함';
    if (score >= 3) return '가능함';
    return '낮음';
  }

  function interpretWhy(signal, tension, extra) {
    extra = extra || {};
    const list = (INTERPRETATIONS[signal] || []).map(function (it) {
      let score = it.base + ((it.tension && it.tension[tension]) || 0);
      if (extra.context && extra.context !== 'none') {
        score += (it.context && it.context[extra.context]) || 0;
        score += tagWeight(it.tags, CONTEXT_TAG_WEIGHTS[extra.context]);
      }
      Object.keys(CLUE_TAG_WEIGHTS).forEach(function(clue){
        if (extra[clue]) score += tagWeight(it.tags, CLUE_TAG_WEIGHTS[clue]);
      });
      if (extra.avoidance === 'cannot') score += tagWeight(it.tags, {fear:3,stress:2,anxiety:2,alert:1,resource:1});
      if (extra.avoidance === 'can') score += tagWeight(it.tags, {social:2,play:2,relax:1,need:1}) - tagWeight(it.tags, {fear:1});
      if (it.id === 'pain') {
        if (extra.sudden) score += 1;
        if (extra.painTouch) score += 1;
        if (extra.appetiteChange) score += 1;
      }
      return Object.assign({}, it, { score: score });
    }).sort(function (a, b) { return b.score - a.score; });
    const top = list.length ? list[0].score : 0;
    const ranked = list.slice(0, 3).map(function (it) {
      return { id: it.id, title: it.title, score: it.score, strength: strengthOf(it.score, top),
               fit: it.fit, unfit: it.unfit, do: it.do, dont: it.dont,
               health: it.health || SIGNAL_HEALTH[signal] || null };
    });
    const healthLinks = [];
    ranked.forEach(function(it){
      if (it.health && !healthLinks.some(function(h){ return h.flowId === it.health.flowId; })) healthLinks.push(it.health);
    });
    const healthSensitive = ['whine','licking','hide','pace','headTilt'].includes(signal);
    const healthWarning = signal === 'whine'
      ? '낑낑거림이 갑자기 시작됐거나 만지거나 움직일 때 아파하면, 해석보다 건강 체크가 먼저예요.'
      : signal === 'licking'
        ? '반복 핥기는 건강 체크에서 원인 순서를 먼저 확인하세요.'
        : signal === 'headTilt'
          ? '고개가 한쪽으로 계속 기울거나 비틀거리면 귀·전정 문제 확인이 먼저예요.'
          : (signal === 'hide' || signal === 'pace')
            ? '평소와 다르게 숨거나 서성이고 식욕·활동 변화가 함께 있으면 건강 체크를 먼저 확인하세요.'
            : '';
    return {
      ranked: ranked,
      do: ranked.length ? ranked[0].do : '',
      dont: ranked.length ? ranked[0].dont : '',
      painWarning: healthSensitive,
      healthWarning: healthWarning,
      healthLinks: healthLinks,
      healthFirst: !!(extra.painTouch || extra.appetiteChange ||
        (extra.sudden && healthSensitive) || (extra.different && healthSensitive) ||
        (extra.repeated && ['licking','headTilt'].includes(signal))),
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
      sourceUrl: flow.sourceUrl || null,
      reviewedAt: flow.reviewedAt || '',
    };
  }

  function buildVetSummary(flow, result, date, dogName) {
    const d = date || new Date();
    const pad = function (n) { return String(n).padStart(2, '0'); };
    const stamp = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    const lines = [
      '[멍게 건강 요약]',
      '강아지: ' + (dogName || '우리 강아지'),
      '기록 시간: ' + stamp,
      '체크 항목: ' + flow.title,
      '안내 등급: ' + result.grade + ' (병명 진단이 아닌 병원 방문 시점 안내)',
      '선택한 내용:',
    ];
    result.chosen.forEach(function (c) { lines.push('- ' + c.question + ': ' + c.answer); });
    if (result.recheck) lines.push('다시 확인할 내용: ' + result.recheck);
    return lines.join('\n');
  }


  function buildWhySummary(input, result, date) {
    const d = date || new Date();
    const pad = function (n) { return String(n).padStart(2, '0'); };
    const stamp = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    const lines = [
      '[멍게 종합 해석 기록]',
      '강아지: ' + (input.dogName || '우리 강아지'),
      '기록 시간: ' + stamp,
      '신호: ' + input.signalLabel,
      '몸 상태: ' + input.tensionLabel,
    ];
    if (input.contextLabel && input.contextLabel !== '해당 없음') lines.push('상황: ' + input.contextLabel);
    if (input.clues && input.clues.length) lines.push('추가 단서: ' + input.clues.join(', '));
    lines.push('가능한 해석:');
    result.ranked.forEach(function (it, i) { lines.push('- ' + (i + 1) + '. ' + it.title + ' (' + it.strength + ')'); });
    if (result.do) lines.push('지금 할 행동: ' + result.do);
    if (result.dont) lines.push('하지 말 행동: ' + result.dont);
    return lines.join('\n');
  }

  function historyAction(current, target) {
    if (!target || target.app !== 'meongpone') return 'exit';
    if (current && current.detail && !target.detail &&
        current.tab === target.tab && current.flowId === target.flowId &&
        !!current.hasResult === !!target.hasResult) return 'close-detail';
    return 'restore';
  }
  const WHY_META = {
    signalCount: WHY_SIGNAL_GROUPS.reduce(function(n,g){ return n + g.signals.length; }, 0),
    contextCount: WHY_CONTEXTS.length - 1,
    contextOptionCount: WHY_CONTEXTS.length,
    clueCount: WHY_CLUES.length + 1,
    interpretationCount: Object.keys(INTERPRETATIONS).reduce(function(n,k){ return n + INTERPRETATIONS[k].length; }, 0),
  };
  return { GRADES: GRADES, GRADE_META: GRADE_META, gradeMeta: gradeMeta, normalizeProfiles: normalizeProfiles, interpretWhy: interpretWhy, historyAction: historyAction,
    evaluateHealth: evaluateHealth, buildVetSummary: buildVetSummary, buildWhySummary: buildWhySummary,
    INTERPRETATIONS: INTERPRETATIONS, WHY_SIGNAL_GROUPS: WHY_SIGNAL_GROUPS,
    WHY_CONTEXTS: WHY_CONTEXTS, WHY_CLUES: WHY_CLUES, WHY_AVOIDANCE: WHY_AVOIDANCE, WHY_META: WHY_META };
});
