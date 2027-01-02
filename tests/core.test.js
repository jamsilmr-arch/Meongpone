'use strict';
/* 멍게 코어 로직 테스트. 실행: node tests/core.test.js */
const fs = require('fs');
const path = require('path');
const Core = require('../js/core.js');
const root = path.join(__dirname, '..');
const sounds = JSON.parse(fs.readFileSync(path.join(root, 'data/sounds.json'), 'utf8')).items;
const body = JSON.parse(fs.readFileSync(path.join(root, 'data/body-signals.json'), 'utf8'));
const health = JSON.parse(fs.readFileSync(path.join(root, 'data/health-flows.json'), 'utf8')).items;
const flow = id => health.find(f => f.id === id);

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; } else { fail++; console.log('FAIL:', name); }
}

/* 기획서 8장 검증 기준 */
let r = Core.interpretWhy('growl', 'stiff', { context: 'food' });
check('1 으르렁+굳음+음식 앞 → 거리 경고 1순위', r.ranked[0].id === 'distance');

r = Core.interpretWhy('growl', 'loose', { context: 'play' });
check('2 으르렁+느슨함+놀이 → 놀이 가능성 + 반대 단서', r.ranked[0].id === 'play' && r.ranked[0].unfit.includes('굳'));

r = Core.interpretWhy('tail', 'unknown', {});
check('3 꼬리 흔들기만 → 기쁨 단정 없음', !r.ranked.some(x => x.title.includes('기쁨')) && r.ranked.length === 3);

let h = Core.evaluateHealth(flow('whining'), { specific0: 'o3', onset: 'today', general: 'normal', emergency: 'none' });
check('4 낑낑+만질 때 아픔 → 오늘 병원 이상', h.level >= 2);
r = Core.interpretWhy('whine', 'stiff', { sudden: true, painTouch: true });
check('4b 왜이래 낑낑+통증 → 건강 먼저 + 통증 상위', r.healthFirst === true && r.ranked.some(x => x.id === 'pain'));

h = Core.evaluateHealth(flow('urine-color'), { specific0: 'o0', specific1: 'o2', general: 'normal', emergency: 'none' });
check('5 소변 색 정상+힘주는데 안 나옴 → 지금 응급', h.grade === '지금 응급');

h = Core.evaluateHealth(flow('urine-color'), { specific0: 'o4', specific1: 'o0', general: 'normal', emergency: 'none' });
check('6 갈색·콜라색 소변 → 관찰로 안 내려감', h.level >= 2);

h = Core.evaluateHealth(flow('scooting'), { specific0: 'o2', general: 'normal', emergency: 'none' });
check('7 엉덩이 끌기+붓기·진물 → 오늘 병원 이상', h.level >= 2);

const allText = JSON.stringify({ sounds, body, health });
check('8 병명 확정 표현 없음', !/(입니다|확정|진단됩니다)/.test(JSON.stringify(health.map(f => f.why))) && !allText.includes('mg'));
check('8b 약 용량 안내 없음', !/\d+\s*(mg|정|알)/.test(allText));

check('9 음원 있는 카드 출처·라이선스 기록', sounds.every(s => !s.audio || (s.audio.credit && s.audio.license)));
check('9b 음원 없는 카드도 온전한 필드', sounds.every(s => s.name && s.onomatopoeia && s.meaning && s.do && s.dont));

r = Core.interpretWhy('growl', 'stiff', {});
check('11 입력 2개로 1차 결과', r.ranked.length === 3 && r.do && r.dont);
const r2 = Core.interpretWhy('growl', 'stiff', { context: 'food' });
check('11b 추가 단서로 결과 갱신', r2.ranked[0].score > r.ranked[0].score);

r = Core.interpretWhy('whine', 'loose', {});
check('12 낑낑 1차 결과에 통증 경고 항상 표시', r.painWarning === true);

h = Core.evaluateHealth(flow('gag-water'), { specific0: 'o0', specific1: 'o0', general: 'normal', emergency: 'none' });
const summary = Core.buildVetSummary(flow('gag-water'), h, new Date(2026, 11, 31, 13, 30));
check('13 병원용 요약에 입력·등급·시간 포함', summary.includes('물 마신 뒤 켁켁') && summary.includes('집에서 관찰') && summary.includes('2026-12-31 13:30'));
check('13b 요약에 병명 확정 없음', summary.includes('병명 진단이 아닌'));

check('14 물 마신 뒤 한 번 켁켁+정상 → 집에서 관찰', h.grade === '집에서 관찰' && h.recheck.length > 0);

h = Core.evaluateHealth(flow('gag-water'), { specific0: 'o0', specific1: 'o2', general: 'normal', emergency: 'none' });
check('15 켁켁+호흡곤란·잇몸 색 변화 → 관찰 아님(응급)', h.grade === '지금 응급');
h = Core.evaluateHealth(flow('cough'), { specific0: 'o0', specific1: 'o0', general: 'normal', emergency: 'breathing' });
check('15b 응급 신호는 점수 무관 강제', h.grade === '지금 응급');

check('16 건강 체크 30종', health.length === 30);
const cats = {};
health.forEach(f => { cats[f.category] = (cats[f.category] || 0) + 1; });
check('16b 분류 응급2/6/6/4/6/6', cats['응급'] === 2 && cats['호흡·목소리'] === 6 && cats['소화·입'] === 6 && cats['소변·물·변'] === 4 && cats['피부·귀·눈'] === 6 && cats['움직임·전신'] === 6);

/* 콘텐츠 구조 */
check('소리 카드 17종', sounds.length === 17);
check('소리 분류 6/4/3/2/2', ['짖음', '낑낑·울음', '으르렁', '하울링', '그 밖의 소리'].map(c => sounds.filter(s => s.category === c).length).join('/') === '6/4/3/2/2');
check('모든 소리 카드 출처·검토일', sounds.every(s => s.source && s.reviewedAt));
check('동작 사전+견종별 특성 7종', body.items.length >= 15 && body.breedTraits.length === 7);
check('모든 건강 항목 출처·검토일·원인·행동', health.every(f => f.source && f.reviewedAt && f.common.length && f.serious.length && f.do.length && f.dont.length));
check('모든 건강 항목 응급 질문 포함', health.every(f => f.questions.some(q => q.id === 'emergency' && q.options.some(o => o.level === 3))));
check('모든 건강 항목 등급별 설명 4단계', health.every(f => f.why.length === 4 && f.recheck.length === 4));
check('건강 항목 id 중복 없음', new Set(health.map(f => f.id)).size === 30);
check('소리 카드 id 중복 없음', new Set(sounds.map(s => s.id)).size === 17);

/* 등급 경계 */
h = Core.evaluateHealth(flow('urine-color'), { specific0: 'o1', specific1: 'o0', general: 'normal', emergency: 'none' });
check('진한 노랑 아침 소변 → 집에서 관찰', h.grade === '집에서 관찰');
h = Core.evaluateHealth(flow('urine-color'), { specific0: 'o3', specific1: 'o0', general: 'normal', emergency: 'none' });
check('분홍 소변 → 오늘 병원', h.grade === '오늘 병원');
h = Core.evaluateHealth(flow('night-wandering'), { specific0: 'o1', general: 'normal', emergency: 'none' });
check('밤 서성임 반복 → 예약 상담', h.grade === '예약 상담');
h = Core.evaluateHealth(flow('retching'), { specific0: 'o3', general: 'normal', emergency: 'none' });
check('배 팽창+헛구역질 → 지금 응급', h.grade === '지금 응급');
h = Core.evaluateHealth(flow('vomiting'), { specific0: 'o0', general: 'normal', emergency: 'none' });
check('구토 한 번+정상 → 집에서 관찰', h.grade === '집에서 관찰');

/* v2: 유튜브 채널 분석 후보 1~16 */
h = Core.evaluateHealth(flow('reverse-sneeze'), { specific0: 'o0', general: 'normal', emergency: 'none' });
check('v2-1 역재채기 짧게 끝나면 관찰', h.grade === '집에서 관찰');
h = Core.evaluateHealth(flow('reverse-sneeze'), { specific0: 'o1', general: 'normal', emergency: 'none' });
check('v2-1b 역재채기 하루 2~3회 이상 → 예약 이상', h.level >= 1);
h = Core.evaluateHealth(flow('reverse-sneeze'), { specific0: 'o2', general: 'normal', emergency: 'none' });
check('v2-1c 역재채기 1분 이상 지속 → 예약 이상', h.level >= 1);
h = Core.evaluateHealth(flow('reverse-sneeze'), { specific0: 'o3', general: 'normal', emergency: 'none' });
check('v2-1d 역재채기 피·농 콧물 → 오늘 병원', h.grade === '오늘 병원');
check('v2-1e 멈추는 법에 호흡 곤란 조건 문구', flow('reverse-sneeze').do.join(' ').includes('호흡 곤란이 없을 때만'));

check('v2-2 식기 높이 주의·상담 기준', flow('gag-water').do.join(' ').includes('30cm') && flow('gag-water').serious.includes('거대식도'));

h = Core.evaluateHealth(flow('drinking'), { specific0: 'o1', specific1: 'o2', general: 'normal', emergency: 'none' });
check('v2-3 음수량 100ml/kg 초과 → 예약 이상', h.level >= 1);
h = Core.evaluateHealth(flow('drinking'), { specific0: 'o0', specific1: 'o1', general: 'normal', emergency: 'none' });
check('v2-3b 음수량 기준 이하+일시적 → 관찰', h.grade === '집에서 관찰');
check('v2-3c 음수량 오해 정정 노트', flow('drinking').notes.join(' ').includes('건강한 게 아니'));

h = Core.evaluateHealth(flow('diarrhea'), { specific0: 'o1', specific1: 'o0', general: 'normal', emergency: 'none' });
check('v2-4 설사 하루 3회 이상 → 예약 이상', h.level >= 1);
h = Core.evaluateHealth(flow('diarrhea'), { specific0: 'o0', specific1: 'o0', general: 'bad', emergency: 'none' });
check('v2-4b 설사 횟수 적어도 컨디션 저하 → 오늘 병원', h.grade === '오늘 병원');
h = Core.evaluateHealth(flow('diarrhea'), { specific0: 'o4', specific1: 'o0', general: 'normal', emergency: 'none' });
check('v2-4c 검은 변 → 오늘 병원', h.grade === '오늘 병원');
h = Core.evaluateHealth(flow('diarrhea'), { specific0: 'o0', specific1: 'o2', general: 'normal', emergency: 'none' });
check('v2-4d 6개월 이하 설사 → 오늘 병원', h.grade === '오늘 병원');
check('v2-4e 피 보여도 기다리라는 문구 없음', flow('diarrhea').dont.join(' ').includes('기다려도 된다고 판단하지 마세요'));

h = Core.evaluateHealth(flow('paw-licking'), { specific0: 'o0', specific1: 'o1', general: 'normal', emergency: 'none' });
check('v2-5 바닥·허공 반복 핥기 → 예약 이상', h.level >= 1);
check('v2-5b 핥기 의학적 원인 먼저', flow('paw-licking').do.join(' ').includes('의학적 원인을 먼저'));

check('v2-6 꼬리 3요소 카드', body.items.some(b => b.id === 'tail-3factors' && b.desc.includes('높이') && b.desc.includes('폭') && b.desc.includes('속도')));
check('v2-7 갸우뚱 카드', body.items.some(b => b.id === 'head-tilt'));
h = Core.evaluateHealth(flow('ear'), { specific0: 'o0', specific1: 'o1', general: 'normal', emergency: 'none' });
check('v2-7b 계속 기울어짐 → 오늘 병원', h.grade === '오늘 병원');
h = Core.evaluateHealth(flow('ear'), { specific0: 'o0', specific1: 'o0', general: 'normal', emergency: 'none' });
check('v2-7c 잠깐 갸우뚱 → 관찰', h.grade === '집에서 관찰');

const appJs = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
check('v2-8 소리 재생 스트레스 중단 문구', appJs.includes('스트레스 신호이니 재생을 중단'));
check('v2-9 평소와 달라짐 기록+영상 팁', appJs.includes('평소와 달라짐 기록') && appJs.includes('짧은 영상') && appJs.includes('체크보다 병원이 먼저'));

check('v14 카밍 시그널 오해 스트레스 카드 흡수', !body.items.some(b => b.id === 'calming-myth') && body.items.find(b => b.id === 'stress-combo').counter.includes('흉내'));
r = Core.interpretWhy('body', 'crouched', { context: 'stranger' });
check('v2-10b 왜이래 스트레스 결과에 흉내 정정', r.ranked.some(x => x.do.includes('흉내')));

r = Core.interpretWhy('whine', 'crouched', { context: 'thunder' });
check('v2-11 천둥 낑낑 → 불안 1순위+대처', r.ranked[0].id === 'anxiety' && r.do.includes('억지로 끌어내지'));

r = Core.interpretWhy('whine', 'stiff', { context: 'animal' });
check('v2-12 다른 동물 낑낑 → 동물 해석 1순위', r.ranked[0].id === 'animal' && r.ranked[0].fit.includes('사냥 욕구'));

check('v2-13 만지기 동의·앞발 카드', body.items.some(b => b.id === 'touch-consent') && body.items.some(b => b.id === 'paw-tap' && b.meaning.includes('단정하지')));
check('v14 수면 자세 3종+공통 단정 금지 안내', ['sleep-side', 'sleep-donut', 'sleep-belly'].every(id => body.items.some(b => b.id === id)) && appJs.includes('수면 자세만으로 심리 상태를 단정하지 마세요'));

h = Core.evaluateHealth(flow('choking'), { specific0: 'o2', general: 'normal', emergency: 'none' });
check('v2-15 질식 숨 못 쉼 → 지금 응급', h.grade === '지금 응급');
check('v2-15b 질식 카드 조건·금지 표현', flow('choking').notes.join(' ').includes('전문가 검수') && flow('choking').dont.join(' ').includes('뒷다리를 잡고 털'));
h = Core.evaluateHealth(flow('poisoning'), { onset: 'today', specific0: 'o0', specific1: 'o0', general: 'normal', emergency: 'none' });
check('v2-16 중독 방금 먹음 → 지금 응급', h.grade === '지금 응급');
check('v2-16b 중독 기록 4가지·안심 문구 없음', flow('poisoning').notes.join(' ').includes('종류') && !allText.includes('대부분 생존'));

check('v2 금지 항목 없음', !allText.includes('항문낭을 짜') && !allText.includes('굶기') && !allText.includes('이온음료'));
check('헤더·SW 버전은 v27으로 갱신', fs.readFileSync(path.join(root, 'index.html'), 'utf8').includes('class="ver">v27') && fs.readFileSync(path.join(root, 'sw.js'), 'utf8').includes("VERSION = 'v27'"));

const toxic = JSON.parse(fs.readFileSync(path.join(root, 'data/toxic-foods.json'), 'utf8'));
check('v2-16c 기존 금지·주의 음식 16종 존재', toxic.items.length >= 16 && ['chocolate', 'xylitol', 'grapes', 'allium', 'macadamia', 'alcohol', 'caffeine', 'cooked-bones', 'corn-cob', 'yeast-dough', 'moldy-food', 'salt', 'nutmeg', 'fruit-pits', 'raw-salmon', 'avocado'].every(id => toxic.items.some(f => f.id === id)));
check('v2-16d 음식별 이유·증상·발현·행동·출처', toxic.items.every(f => f.why && f.symptoms && f.onset && f.action && f.source && f.reviewedAt));
check('v2-16e 아보카도·육두구·생연어는 주의 구분', ['avocado', 'nutmeg', 'raw-salmon'].every(id => toxic.items.find(f => f.id === id).level === '주의') && toxic.items.find(f => f.id === 'raw-salmon').why.includes('지역 한정'));
check('v2-16f 병원 증상 목록 9종', toxic.hospitalSymptoms.length === 9 && toxic.hospitalSymptoms.join(' ').includes('황달'));
h = Core.evaluateHealth(flow('poisoning'), { onset: 'o1', specific0: 'o2', specific1: 'o0', specific2: 'o3', general: 'normal', emergency: 'none' });
check('v2-16g 중독 떨림·경련 → 지금 응급', h.grade === '지금 응급');
h = Core.evaluateHealth(flow('poisoning'), { onset: 'o1', specific0: 'o2', specific1: 'o0', specific2: 'o1', general: 'normal', emergency: 'none' });
check('v2-16h 중독 반복 구토·설사 → 오늘 병원', h.grade === '오늘 병원');
const toxicText = JSON.stringify(toxic) + JSON.stringify(flow('poisoning'));
check('v2-16i 안전량 판정 문구 없음', !/괜찮은 양|이 정도면 괜찮|조금이면 괜찮|먹어도 괜찮/.test(toxicText) && toxicText.includes('안전한 양을 이 앱에서 판정하지'));
check('v2-16j 구토 유도 금지·증상 전 전화 안내', toxicText.includes('구토 유도는 수의사 지시 없이') && toxicText.includes('증상이 아직 없어도 기다리지 말고 바로 전화'));
check('v2-16k 금지 음식·병원 증상 문구 존재', appJs.includes('절대 먹으면 안 되는 음식') && appJs.includes('먹고 나서 병원에 가야 하는 증상'));


/* v3: 음원 13종 + 접힘 출처 + 종합 해석 확장 + 이름/아이콘 + History */
const audioSounds = sounds.filter(s => s.audio);
check('v14 음원 12종', audioSounds.length === 12);
check('v3 음원 파일 존재·연결', audioSounds.every(s => fs.existsSync(path.join(root, s.audio.src))));
const audioTotal = audioSounds.reduce((sum,s) => sum + fs.statSync(path.join(root, s.audio.src)).size, 0);
check('v3 음원 총 용량 5MB 이하', audioTotal <= 5 * 1024 * 1024);
check('v3 음원 제작자·제목·라이선스·원본·맥락·수정 기록', audioSounds.every(s =>
  s.audio.creator && s.audio.title && s.audio.license === 'CC0 1.0' && s.audio.sourceUrl.startsWith('https://freesound.org/') &&
  s.audio.context && s.audio.modifications.includes('구간 자르기')));
check('v14 음원 없는 카드 5종도 도식 유지', sounds.filter(s => !s.audio).length === 5 && sounds.every(s => s.rhythm && s.onomatopoeia));
const swJs = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
check('v3 SW 오프라인 캐시에 음원 전수 포함', audioSounds.every(s => swJs.includes("'" + s.audio.src + "'")));
check('v3 재생/정지·다른 카드 정지·재생 중 표시 코드', appJs.includes('function toggleAudio') && appJs.includes('stopAudio();') && appJs.includes('■ 정지') && appJs.includes('aria-pressed'));
check('v3 작은 볼륨·스트레스 중단 안내 유지', appJs.includes('작은 볼륨') && appJs.includes('재생을 중단'));

check('v18 동작 카드 26종+견종별 특성 7종 출처 데이터 전수', body.items.length === 26 && body.breedTraits.length === 7 &&
  body.items.concat(body.breedTraits).every(b => b.source && b.reviewedAt && b.sourceUrl));
check('v18 동작 출처 링크 33종+병합 카드 추가 링크', body.items.concat(body.breedTraits).filter(b => b.sourceUrl).length === 33 &&
  body.items.every(b => b.source !== '출처 미확인') &&
  body.items.find(b => b.id === 'sleep-donut').sourceLinks.some(l => l.url.includes('petmd.com')));
check('v3 소리·건강 출처 데이터 전수', sounds.every(s => s.source && s.sourceUrl && s.reviewedAt) && health.every(f => f.source && f.reviewedAt && ('sourceUrl' in f)));
check('v3 접힘 출처 UI 전 화면 적용', appJs.includes('details class="source-fold"') && appJs.includes('<summary>출처</summary>') &&
  (appJs.match(/sourceFold\(/g) || []).length >= 8);

check('v14 종합 해석 신호16·상황19·단서9·해석63', Core.WHY_META.signalCount === 16 && Core.WHY_META.contextCount === 19 &&
  Core.WHY_META.clueCount === 9 && Core.WHY_META.interpretationCount === 63);
const allSignals = Core.WHY_SIGNAL_GROUPS.flatMap(g => g.signals.map(x => x[0]));
check('v3 새 신호 10종 전수 해석 3개 반환', ['licking','paw','follow','hide','pace','belly','bring','headTilt','shakeOff','yawnLip']
  .every(id => Core.INTERPRETATIONS[id].length >= 3 && Core.interpretWhy(id,'unknown',{}).ranked.length === 3));
check('v3 모든 신호 해석 반환', allSignals.every(id => Core.interpretWhy(id,'loose',{}).ranked.length === 3));
function scoreMap(signal, extra) {
  const out = {};
  // ranked는 상위 3개만 반환하므로 전체 규칙 점수는 interpretWhy 결과와 별도로 태그 가중치 반영을 확인한다.
  Core.interpretWhy(signal,'unknown',extra).ranked.forEach(x => { out[x.id] = x.score; });
  return out;
}
function anyScoreChange(extra) {
  return allSignals.some(signal => {
    const a = scoreMap(signal, {}), b = scoreMap(signal, extra);
    return Object.keys(b).some(id => a[id] !== b[id]) || Object.keys(a).join() !== Object.keys(b).join();
  });
}
const newContexts = ['walkPrep','homecoming','leavingPrep','meal','bedtime','guest','child','vetGroom','car','care','newHome'];
check('v14 새 상황 11종 전수 점수 반영·고양이새 삭제', newContexts.every(c => anyScoreChange({context:c})) && !Core.WHY_CONTEXTS.some(c => c[0] === 'catBird'));
check('v3 새 단서 6종 전수 점수 반영',
  ['different','repeated','resourceGuard','environmentChange','senior'].every(c => anyScoreChange({[c]:true})) &&
  anyScoreChange({avoidance:'cannot'}) && anyScoreChange({avoidance:'can'}));
r = Core.interpretWhy('licking','crouched',{context:'meal',different:true,repeated:true});
check('v3 핥기 의료 원인 우선+건강 연결', r.ranked[0].id === 'medical-gi' && r.healthFirst && r.healthLinks.some(h => h.flowId === 'paw-licking'));
r = Core.interpretWhy('headTilt','stiff',{repeated:true,painTouch:true});
check('v3 갸우뚱 지속 시 귀 건강 연결', r.healthLinks.some(h => h.flowId === 'ear') && r.healthWarning.includes('귀·전정'));
r = Core.interpretWhy('belly','crouched',{context:'guest',avoidance:'cannot'});
check('v3 배 보이기 불안 구분', r.ranked[0].id === 'appeasement');
r = Core.interpretWhy('paw','loose',{context:'meal'});
check('v3 앞발 치기 단정 없는 요구 해석', r.ranked[0].id === 'need-attention' && r.ranked.every(x => x.fit && x.unfit && x.do && x.dont));
check('v3 종합 해석 그룹핑·첫 화면 2입력 유지', appJs.includes('WHY_SIGNAL_GROUPS') && appJs.includes('signal-group-label') && appJs.includes('신호와 몸 긴장도 두 가지'));

const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
check('v3 메뉴명 종합 해석·옛 이름 없음', indexHtml.includes('aria-label="종합 해석"') && indexHtml.includes('<span>종합 해석</span>') &&
  !indexHtml.includes('왜 이래') && !appJs.includes('왜 이래'));
check('v3 하단 B안 SVG 아이콘·문자 기호 제거', (indexHtml.match(/<svg viewBox="0 0 24 24"/g) || []).length === 5 &&
  indexHtml.includes('ellipse cx="5.2"') && indexHtml.includes('m12 3 9 4.5') && indexHtml.includes('M12 3 5 5.5') &&
  !indexHtml.includes('<b>◐</b>') && !indexHtml.includes('<b>?</b>') && !indexHtml.includes('<b>＋</b>'));
check('v24 하단 선택 테라코타·라벨 줄바꿈 방지', indexHtml.includes('nav button.on svg{color:#B65C38}') && indexHtml.includes('white-space:nowrap'));

/* popstate 시뮬레이션 */
const histSound = {app:'meongpone',tab:'sound',flowId:null,hasResult:false,depth:0,detail:null};
const histWhy = {app:'meongpone',tab:'why',flowId:null,hasResult:false,depth:1,detail:null};
const histHealth = {app:'meongpone',tab:'health',flowId:null,hasResult:false,depth:2,detail:null};
const histFlow = {app:'meongpone',tab:'health',flowId:'cough',hasResult:false,depth:3,detail:null};
const histDetail = Object.assign({}, histFlow, {depth:4,detail:'details-health-0-source-fold'});
check('v3 popstate 탭 복귀', Core.historyAction(histWhy,histSound) === 'restore');
check('v3 popstate 건강 상세에서 목록 복귀', Core.historyAction(histFlow,histHealth) === 'restore');
check('v3 popstate 접힘 상세 먼저 닫기', Core.historyAction(histDetail,histFlow) === 'close-detail');
check('v3 popstate 첫 화면 히스토리 소진 시 기본 동작', Core.historyAction(histSound,null) === 'exit' && appJs.includes("if (action === 'exit') return;"));
check('v3 History API·같은 탭 재선택 비누적·스크롤 복원 코드', appJs.includes('history.pushState') && appJs.includes("window.addEventListener('popstate'") &&
  appJs.includes("if (state.tab === tab && !state.flowId) return;") && appJs.includes('target.scrollY'));
check('v3 iOS 스와이프 차단 코드 없음', !appJs.includes('preventDefault') && !indexHtml.includes('touch-action:none'));

check('v4 검색창·검색 상태·필터 제거', !appJs.includes('soundSearch') && !appJs.includes('bodySearch') &&
  !appJs.includes('healthSearch') && !appJs.includes('soundQuery') && !appJs.includes('bodyQuery') &&
  !appJs.includes('healthQuery') && !indexHtml.includes('class="search"') && !indexHtml.includes('.search{'));
check('v27 버전 표시·캐시·멍게 이름·F 테마·응급 레드 유지', indexHtml.includes('<div class="ver">v27</div>') &&
  fs.readFileSync(path.join(root, 'sw.js'), 'utf8').includes("const VERSION = 'v27';") &&
  indexHtml.includes('--bg:#FBF7F0') && indexHtml.includes('--brown:#B65C38') &&
  indexHtml.includes('--sage:#7D8C6F') && indexHtml.includes('--ink:#3E3A34') &&
  indexHtml.includes('--red:#C62828') && indexHtml.includes('--orange:#E65100') &&
  indexHtml.includes('<title>멍게. 강아지 소리·동작·건강 신호 사전</title>') &&
  indexHtml.includes('<div class="word">멍게<span>.</span></div>') &&
  fs.readFileSync(path.join(root, 'manifest-meongge.webmanifest'), 'utf8').includes('"name":"멍게"') &&
  fs.readFileSync(path.join(root, 'manifest-meongge.webmanifest'), 'utf8').includes('"short_name":"멍게"') &&
  indexHtml.includes('<link rel="manifest" href="manifest-meongge.webmanifest">') &&
  !indexHtml.includes('href="manifest.webmanifest"') &&
  fs.readFileSync(path.join(root, 'sw.js'), 'utf8').includes("'manifest-meongge.webmanifest'") &&
  !fs.readFileSync(path.join(root, 'sw.js'), 'utf8').includes("'manifest.webmanifest'") &&
  !indexHtml.includes('멍포네') && !appJs.includes('멍포네') &&
  appJs.includes("const REC_KEY = 'meongpone.records.v1';") &&
  indexHtml.includes('<img class="mark" src="icon-512-v22.png" alt="멍게 로고" width="68" height="68">') &&
  indexHtml.includes('.mark{width:68px;height:68px;padding:0;border-radius:16px;object-fit:cover;overflow:hidden;') &&
  indexHtml.includes('@media(max-width:380px)') && indexHtml.includes('.mark{width:62px;height:62px}'));
check('v4 기록 저장 기능 유지', appJs.includes('loadRecords') && appJs.includes('saveRecords') &&
  appJs.includes('REC_KEY') && appJs.includes('saveRecord') && appJs.includes('saveWhyRecord') &&
  appJs.includes('saveChange') && appJs.includes('changeMarks') && appJs.includes('내 기록') &&
  appJs.includes('기록 전체 삭제') && appJs.includes('localStorage.setItem') && appJs.includes('localStorage.getItem') &&
  indexHtml.includes('.record{') && indexHtml.includes('.del{') && typeof Core.buildWhySummary === 'function' &&
  !appJs.includes("localStorage.removeItem('meongpone.records.v1')"));
const whySummary = Core.buildWhySummary(
  { signalLabel: '낑낑거림', tensionLabel: '웅크렸어요', contextLabel: '혼자 있을 때', clues: ['갑자기 시작됐어요'] },
  Core.interpretWhy('whine', 'crouched', { context: 'alone', sudden: true }), new Date(2026, 11, 31, 17, 56));
check('v4 종합 해석 기록 요약 생성', whySummary.includes('[멍게 종합 해석 기록]') &&
  whySummary.includes('기록 시간: 2026-12-31 17:56') && whySummary.includes('신호: 낑낑거림') &&
  whySummary.includes('가능한 해석:'));
const vetSummary = Core.buildVetSummary(flow('cough'),
  Core.evaluateHealth(flow('cough'), { specific0: 'o0', general: 'normal', emergency: 'none' }),
  new Date(2026, 11, 31, 17, 56));
check('v4 병원용 요약 기록 시간 표기·복사 유지', vetSummary.includes('기록 시간: 2026-12-31 17:56') &&
  appJs.includes('copySummary') && appJs.includes('요약 복사'));

/* v5 동작 카테고리 칩 */
const bodyCounts = {};
body.items.forEach(b => { bodyCounts[b.part] = (bodyCounts[b.part] || 0) + 1; });
check('v14 동작 카테고리별 개수 전체26 귀4 꼬리4 눈·입5 자세3 대표조합7 수면3',
  body.items.length === 26 && bodyCounts['귀'] === 4 && bodyCounts['꼬리'] === 4 &&
  bodyCounts['눈·입'] === 5 && bodyCounts['자세'] === 3 && bodyCounts['대표 조합'] === 7 &&
  bodyCounts['수면 자세'] === 3 && Object.keys(bodyCounts).length === 6);
check('v18 동작 칩 순서·필터·견종별 특성 전체에서만 표시',
  appJs.includes("['전체', '귀', '꼬리', '눈·입', '자세', '대표 조합', '수면 자세']") &&
  appJs.includes('data-body-cat') &&
  appJs.includes("state.bodyCat === '전체' || part === state.bodyCat") &&
  appJs.includes("if (state.bodyCat === '전체' && DATA.breedTraits.length)") &&
  !appJs.includes('신체 특성 예외') && !appJs.includes('DATA.exceptions'));
check('v5 동작 칩 히스토리 스냅샷·복원·같은 칩 재선택 비누적',
  appJs.includes('bodyCat: state.bodyCat') &&
  appJs.includes("state.bodyCat = target.bodyCat || '전체';") &&
  appJs.includes('if (state.bodyCat === b.dataset.bodyCat) return;') &&
  appJs.includes('renderBody(); pushHistory();'));
check('v18 견종별 특성 쉬운 칩·제목 7종·대표 견종·대신 볼 것·출처 하단',
  ['코가 짧아요','꼬리가 짧아요','귀가 늘어졌어요','소형견','하운드','목양·사냥견','노령견'].every(t => body.breedTraits.some(b => b.title === t && b.chip === t)) &&
  body.breedTraits[0].examples.includes('단두종') && !body.breedTraits[4].examples.includes('하운드 계열') && !body.breedTraits[5].examples.includes('목양견·사냥견') &&
  body.breedTraits.every(b => b.chip && b.examples && b.desc && b.watch && b.source && b.sourceUrl && b.reviewedAt) &&
  body.breedTraits.map(b => b.chip).join('/') === '코가 짧아요/꼬리가 짧아요/귀가 늘어졌어요/소형견/하운드/목양·사냥견/노령견' &&
  appJs.includes('같은 신호도 견종과 신체 특성에 따라 다르게 읽을 수 있어요') &&
  appJs.includes('<b>대신 볼 것</b>') &&
  appJs.indexOf('<b>대신 볼 것</b>') < appJs.indexOf('sourceFold(e.source'));
check('v18 견종별 특성 칩 하나만 표시·저장/점수 연결 없음',
  appJs.includes('data-breed-trait') && appJs.includes("DATA.breedTraits.find(x => x.chip === state.breedTraitCat)") &&
  !appJs.includes('DATA.breedTraits.forEach') &&
  appJs.includes('breedTraitCat: state.breedTraitCat') &&
  appJs.includes("state.breedTraitCat = target.breedTraitCat || '코가 짧아요'") &&
  !appJs.includes('meongpone.breedTrait'));

/* v6 앱 아이콘 */
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest-meongge.webmanifest'), 'utf8'));
check('v26 manifest 아이콘 원래 PNG v22 any+maskable 복원',
  manifest.icons.length === 3 &&
  manifest.icons.some(i => i.src === 'icon-192-v22.png' && i.type === 'image/png' && i.purpose === 'any') &&
  manifest.icons.some(i => i.src === 'icon-512-v22.png' && i.type === 'image/png' && i.purpose === 'any') &&
  manifest.icons.some(i => i.src === 'icon-maskable-512-v22.png' && i.type === 'image/png' && i.purpose === 'maskable') &&
  manifest.icons.every(i => fs.existsSync(path.join(root, i.src))));
check('v26 favicon·apple-touch-icon 원래 PNG, SW 캐시 포함·테마 SVG 참조 없음',
  indexHtml.includes('<link rel="icon" href="icon-192-v22.png" type="image/png">') &&
  indexHtml.includes('<link rel="apple-touch-icon" href="icon-192-v22.png">') &&
  !indexHtml.includes('icon.svg?v=25') && !indexHtml.includes('icon-maskable.svg') &&
  ['icon-192-v22.png', 'icon-512-v22.png', 'icon-maskable-512-v22.png'].every(f =>
    fs.readFileSync(path.join(root, 'sw.js'), 'utf8').includes("'" + f + "'")));
check('v26 아이콘 SVG 원래 색상 복원(브라운 배경·크림 얼굴·골드 파동)', (() => {
  const svg = fs.readFileSync(path.join(root, 'icon.svg'), 'utf8');
  return svg.includes('fill="#FAF5EC"') && svg.includes('fill="#3B2416"') &&
    svg.includes('fill="#FFF8EC"') && svg.includes('stroke="#C98A3D"') &&
    !svg.includes('#B65C38') && !svg.includes('#7D8C6F');
})());
check('v26 원래 PNG 아이콘 규격·시그니처', [
  ['icon-192-v22.png', 192], ['icon-512-v22.png', 512], ['icon-maskable-512-v22.png', 512],
].every(([f, size]) => {
  const b = fs.readFileSync(path.join(root, f));
  return b.readUInt32BE(0) === 0x89504e47 && b.readUInt32BE(16) === size && b.readUInt32BE(20) === size;
}));

/* v7 예시 듣기 버튼 오른쪽 상단 */
check('v7 예시 듣기 버튼 카드 상단 행·flex 고정', appJs.includes('class="card-head"') &&
  appJs.includes('class="card-title"') && indexHtml.includes('.card-head{display:flex') &&
  indexHtml.includes('.card-title{flex:1 1 auto;min-width:0}') &&
  indexHtml.includes('.play{flex:0 0 auto') && !appJs.includes('audio-row'));
check('v7 음원 없음 표시·aria-pressed', appJs.includes('class="audio-pending">음원 준비 중') &&
  appJs.includes('aria-pressed') && appJs.includes('▶ 예시 듣기') && appJs.includes('■ 정지'));
check('v8 음원 설명 문구 상시 표시 제거·출처 펼침에만 표시', !appJs.includes('audio-credit') &&
  !appJs.includes('s.audio.credit') && appJs.includes('esc(s.audio.creator)') &&
  appJs.includes('esc(s.audio.license)') && appJs.includes('녹음 맥락: ') &&
  appJs.includes('음원 원본 페이지'));

/* v7 출처 제일 하단 */
check('v7 소리 카드 출처가 토글 버튼 아래 마지막 요소', (() => {
  const seg = appJs.slice(appJs.indexOf('function renderSound'), appJs.indexOf('function renderBody'));
  return seg.indexOf('class="toggle"') > -1 && seg.indexOf('class="toggle"') < seg.indexOf('sourceFold(s.source') &&
    seg.includes("sourceFold(s.source") && seg.trimEnd().includes("'</div>';");
})());
check('v7 전 카드 출처 마지막·구분선', appJs.includes("sourceFold(b.source, b.reviewedAt, b.sourceUrl, (b.sourceLinks") &&
  appJs.includes("sourceFold(e.source, e.reviewedAt, e.sourceUrl, (e.sourceLinks") &&
  appJs.includes("sourceFold(f.source, f.reviewedAt, f.sourceUrl) + '</details>'") &&
  appJs.includes("sourceFold(DATA.toxicSource, DATA.toxicReviewedAt, DATA.toxicSourceUrl) + '</div>'") &&
  indexHtml.includes('details.source-fold{margin-top:13px;border-top:1px solid var(--surface);padding-top:10px}'));


/* v9 종합 해석 신호 펼침·칩 재클릭 취소 */
check('v9 동작 신호 접기 제거·소리4 동작12 전부 펼침', !appJs.includes('signal-fold') &&
  !indexHtml.includes('signal-fold') &&
  Core.WHY_SIGNAL_GROUPS.length === 2 &&
  Core.WHY_SIGNAL_GROUPS[0].label === '소리' && Core.WHY_SIGNAL_GROUPS[0].signals.length === 4 &&
  Core.WHY_SIGNAL_GROUPS[1].label === '동작' && Core.WHY_SIGNAL_GROUPS[1].signals.length === 12 &&
  appJs.includes("html += '<div class=\"signal-group-label\">' + esc(g.label) + '</div>' + buttons;"));
check('v9 신호·몸 긴장도·상황 재클릭 취소', appJs.includes('w.signal = w.signal === b.dataset.signal ? null : b.dataset.signal') &&
  appJs.includes('w.tension = w.tension === b.dataset.tension ? null : b.dataset.tension') &&
  appJs.includes('w.context = w.context === b.dataset.context ? null : b.dataset.context'));
check('v9 추가 단서·피할 수 있는지 재클릭 취소 유지', appJs.includes('w[k] = !w[k]') &&
  appJs.includes('w.avoidance = w.avoidance === b.dataset.avoidance ? null : b.dataset.avoidance'));
check('v13 종합 해석 맨 하단 안내 제거, 제목 아래 설명 유지', !appJs.includes('신호와 몸 긴장도를 고르면 해석을 보여줘요.') &&
  !appJs.includes('선택한 칩을 다시 누르면 선택이 취소돼요.') &&
  appJs.includes('신호와 몸 긴장도 두 가지만 고르면 먼저 1차 해석을 보여줘요.'));
check('v9 상황 취소 시 추가 단서 펼침 판정·기록 저장 유지', appJs.includes("(!!w.context && w.context !== 'none')") &&
  appJs.includes('saveWhyRecord') && appJs.includes('Core.buildWhySummary'));

/* v10 소리 사전 안내 문구 정리 */
check('v10 무음 모드·동정심 문장 제거, 나머지 안내·설명 유지',
  !appJs.includes('소리가 나지 않으면 iPhone 무음 모드') &&
  !appJs.includes('동정심이라고 단정하지 마세요') &&
  appJs.includes('예시 소리는 <b>작은 볼륨으로, 강아지와 떨어져서</b> 들어주세요. 크게 재생하면 강아지가 흥분할 수 있어요. 입술 핥기, 하품, 몸 낮추기, 떨림이 보이면 스트레스 신호이니 재생을 중단하세요.') &&
  appJs.includes('예시 소리와 비교해 비슷한 카드를 찾아보세요. 소리만으로 단정하지 말고 몸짓과 상황을 함께 보세요.'));

/* v11 간식 탭 */
const snacks = JSON.parse(fs.readFileSync(path.join(root, 'data/snacks.json'), 'utf8'));
check('v27 좋은 간식 30종·주는 방법·주의점·출처', snacks.items.length === 30 &&
  ['carrot','cucumber','apple','blueberry','sweet-potato','pumpkin','green-beans','watermelon'].every(id => snacks.items.some(f => f.id === id)) &&
  snacks.items.every(f => f.how && f.caution && f.source && f.reviewedAt));
check('v11 사과 씨·심, 수박 씨·껍질, 고구마 생것 금지 안내',
  snacks.items.find(f => f.id === 'apple').how.includes('씨와 심') &&
  snacks.items.find(f => f.id === 'watermelon').how.includes('씨와 껍질') &&
  snacks.items.find(f => f.id === 'sweet-potato').caution.includes('생고구마'));
check('v11 급여량 단정 없음·일반 안내', !/\d+\s*(g|그램|개|조각)/.test(JSON.stringify(snacks)) &&
  appJs.includes('하루 칼로리의 일부') && appJs.includes('처음 주는 음식은 조금만') &&
  appJs.includes('알레르기 반응과 변 변화'));
check('v11 하단 5메뉴·간식 뼈다귀 SVG·선택 캐러멜', indexHtml.includes('data-tab="snack"') &&
  indexHtml.includes('aria-label="간식"') && indexHtml.includes('<span>간식</span>') &&
  indexHtml.includes('grid-template-columns:repeat(5,1fr)') &&
  indexHtml.indexOf('data-tab="health"') < indexHtml.indexOf('data-tab="snack"') &&
  !indexHtml.includes('🦴'));
check('v11 간식 칩 4종·섹션 분리·절대 금지 맨 아래', (() => {
  const seg = appJs.slice(appJs.indexOf('function renderSnack'), appJs.indexOf('/* ---------- 탭'));
  const good = seg.indexOf("group-title\">좋은 간식");
  const caution = seg.indexOf("group-title\">주의");
  const ban = seg.indexOf("group-title\">절대 금지");
  const hospital = seg.indexOf('먹고 나서 병원에 가야 하는 증상');
  return seg.includes("['전체', '좋은 간식', '주의', '절대 금지']") &&
    good > -1 && caution > good && ban > caution && hospital > ban &&
    seg.includes("f.level === '주의'") && seg.includes("f.level === '절대 금지'") &&
    seg.includes("show('절대 금지')");
})());
check('v11 건강 탭 금지 목록 제거·중독 체크 유지·간식 연결', (() => {
  const seg = appJs.slice(appJs.indexOf('function renderHealth'), appJs.indexOf('function openFlow'));
  return !seg.includes('DATA.toxicFoods') && seg.includes('간식 탭에서 금지 음식 보기') &&
    seg.includes("switchTab('snack')");
})() && !!flow('poisoning'));
check('v11 간식 탭 히스토리 스냅샷·렌더 등록·오프라인 캐시',
  appJs.includes('snackCat: state.snackCat') && appJs.includes('state.snackCat = target.snackCat') &&
  appJs.includes('snack: renderSnack') && appJs.includes("fetch('data/snacks.json')") &&
  fs.readFileSync(path.join(root, 'sw.js'), 'utf8').includes("'data/snacks.json'"));
check('v11 간식 출처 제일 하단', appJs.includes("sourceFold(f.source, f.reviewedAt, f.sourceUrl) + '</div>'") &&
  appJs.includes("sourceFold(f.source, f.reviewedAt, f.sourceUrl) + '</details>'"));


/* v14 콘텐츠 정리: 병합·삭제·축소·유지 */
check('v14 병합 카드만 남고 삭제 카드 참조 없음', (() => {
  const deleted = ['tail-wag','calming-myth','cry-repeat','teeth-chatter','grunt','sigh','sleep-superman','sleep-lion','sleep-wall','sleep-face-paw','sleep-nose-tail'];
  const ids = sounds.map(x => x.id).concat(body.items.map(x => x.id));
  return deleted.every(id => !ids.includes(id)) &&
    body.items.some(b => b.id === 'tail-3factors' && b.meaning.includes('기쁨만이 아니라')) &&
    sounds.some(x => x.id === 'relax-sound' && x.name.includes('그르렁·한숨')) &&
    !swJs.includes('cry-repeat') && !fs.existsSync(path.join(root, 'audio/cry-repeat.mp3'));
})());
check('v14 반복 울음 경계 낑낑 카드 흡수', sounds.find(x => x.id === 'whine-anxiety').bodySigns.includes('자리 잡지 못함') &&
  sounds.find(x => x.id === 'whine-need').counterSigns.includes('규칙적으로 반복'));
check('v14 수면 3종·도넛 병합 출처 합침', body.items.filter(b => b.part === '수면 자세').map(b => b.id).join(',') === 'sleep-donut,sleep-belly,sleep-side' &&
  body.items.find(b => b.id === 'sleep-donut').desc.includes('코를 꼬리') &&
  body.items.find(b => b.id === 'sleep-donut').source.includes('AKC') &&
  body.items.find(b => b.id === 'sleep-donut').source.includes('PetMD'));
check('v14 역재채기·핥기·중독 역할 분리 축소', sounds.find(x => x.id === 'reverse-sneeze').do.includes('건강 체크') &&
  body.items.find(b => b.id === 'licking-order').meaning.includes('건강 체크에서 판정') &&
  !flow('poisoning').notes.join(' ').includes('먹고 나서 병원에 가야 하는 증상:') &&
  toxic.hospitalSymptoms.length === 9);
check('v14 낮아도 유지 항목 유지', !!flow('choking') && !!flow('poisoning') &&
  ['vetGroom','car','thunder'].every(c => Core.WHY_CONTEXTS.some(x => x[0] === c)) &&
  Core.WHY_CLUES.some(c => c[0] === 'senior') && Core.WHY_CLUES.some(c => c[0] === 'resourceGuard'));
check('v14 기존 좋은 간식 8종 앞쪽 순서 유지', snacks.items.slice(0, 8).map(f => f.id).join(',') === 'carrot,apple,blueberry,sweet-potato,cucumber,pumpkin,green-beans,watermelon' &&
  snacks.items.slice(0, 8).every(f => !f.how.includes('소량만') && !f.caution.includes('처음에는 조금만')) &&
  appJs.includes('깨끗이 씻어 소량만'));
check('v14 짧은 하울링·지루함 짖음·음수량 축소', sounds.find(x => x.id === 'howl-answer').meaning.length < 45 &&
  sounds.find(x => x.id === 'bark-bored').meaning.length < 30 &&
  flow('drinking').do[0].includes('필요하면 하루 동안'));


/* v27: 간식 DB 64종 + 다견 프로필 + 등급 접근성 */
const allFoods = snacks.items.concat(toxic.items);
check('v27 음식 총 64종·분류 30/16/18', allFoods.length === 64 &&
  allFoods.filter(f => f.level === '좋은 간식').length === 30 &&
  allFoods.filter(f => f.level === '주의').length === 16 &&
  allFoods.filter(f => f.level === '절대 금지').length === 18);
check('v27 음식 종류 4분류 전수·id 중복 없음', allFoods.every(f => ['과일','채소','유제품·고기','기타'].includes(f.kind)) &&
  new Set(allFoods.map(f => f.id)).size === 64);
check('v27 기존 24종 분류 유지', ['carrot','apple','blueberry','sweet-potato','cucumber','pumpkin','green-beans','watermelon'].every(id => snacks.items.find(f => f.id === id).level === '좋은 간식') &&
  ['avocado','nutmeg','raw-salmon'].every(id => toxic.items.find(f => f.id === id).level === '주의') &&
  ['chocolate','xylitol','grapes','allium','macadamia','alcohol','caffeine','cooked-bones','corn-cob','yeast-dough','moldy-food','salt','fruit-pits'].every(id => toxic.items.find(f => f.id === id).level === '절대 금지'));
check('v27 추가 음식 전부 출처·링크·검수일', allFoods.every(f => f.source && f.sourceUrl && f.sourceUrl.startsWith('https://') && f.reviewedAt));
check('v27 간식 분류+종류 칩 조합 필터 코드', appJs.includes('data-snack-kind') && appJs.includes('kindOk') &&
  appJs.includes("'과일', '채소', '유제품·고기', '기타'") && appJs.includes('snackKind: state.snackKind'));
check('v27 절대 금지 맨 아래·병원 증상 카드 유지', appJs.indexOf("show('절대 금지')") > appJs.indexOf("show('주의')") &&
  appJs.includes('먹고 나서 병원에 가야 하는 증상'));
const legacy = [{ id: 1, type: '건강 체크', title: 'a', body: 'b', at: '2027-01-01T00:00:00.000Z' },
  { id: 2, type: '종합 해석', title: 'c', body: 'd', at: '2027-01-02T00:00:00.000Z' }];
const migrated = Core.normalizeProfiles(null, legacy);
check('v27 기존 기록 첫 프로필 마이그레이션·손실 없음', migrated.profiles.length === 1 &&
  migrated.records.length === 2 && migrated.records.every(r => r.profileId === migrated.profiles[0].id));
const multi = Core.normalizeProfiles({ profiles: [{ id: 'a', name: '초코' }, { id: 'b', name: '보리' }], activeId: 'b' },
  [{ id: 3, profileId: 'b', type: '건강 체크', title: 'x', body: 'y', at: '2027-01-03T00:00:00.000Z' }, legacy[0]]);
check('v27 다견 프로필 활성 유지·기록 분리', multi.activeId === 'b' &&
  multi.records.filter(r => r.profileId === 'b').length === 1 &&
  multi.records.filter(r => r.profileId === 'a').length === 1);
check('v27 프로필 칩·추가·편집 UI 코드', indexHtml.includes('id="profileBar"') && appJs.includes('renderProfileBar') &&
  appJs.includes('+ 추가') && appJs.includes('meongpone.profiles.v1') && appJs.includes('meongpone.records.v1'));
check('v27 병원용·종합 해석 요약에 강아지 이름', Core.buildVetSummary(flow('cough'), Core.evaluateHealth(flow('cough'), {}), new Date(2027, 0, 3), '초코').includes('강아지: 초코') &&
  Core.buildWhySummary({ dogName: '보리', signalLabel: '짖음', tensionLabel: '느슨해요', clues: [] }, Core.interpretWhy('bark', 'loose', {}), new Date(2027, 0, 3)).includes('강아지: 보리'));
check('v27 등급 아이콘 4종 모양 구분', Core.GRADE_META.map(m => m.icon).join('') === '◎▦◐⚠' &&
  Core.GRADE_META.map(m => m.grade).join('/') === '집에서 관찰/예약 상담/오늘 병원/지금 응급');
check('v27 등급 배지·aria-live·모션 줄이기', appJs.includes('gradeBadge') && appJs.includes('recordGradeBadge') &&
  appJs.includes('role="status" aria-live="polite"') && indexHtml.includes('prefers-reduced-motion'));
check('v27 새 색상 없음·기존 토큰 사용', indexHtml.includes('.profile-chip.on{background:var(--brown)') &&
  indexHtml.includes('.kind-chips .chip.on{background:var(--green)') &&
  indexHtml.includes('.grade-badge.lv3{border-color:var(--red)') &&
  !/#FAF5EC|#B96F24|#3B2416/.test(indexHtml));

console.log(`\n${pass}/${pass + fail} 통과` + (fail ? `, ${fail} 실패` : ''));
process.exit(fail ? 1 : 0);
