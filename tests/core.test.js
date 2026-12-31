'use strict';
/* 멍포네 코어 로직 테스트. 실행: node tests/core.test.js */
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
check('소리 카드 20종', sounds.length === 20);
check('소리 분류 6/5/3/2/4', ['짖음', '낑낑·울음', '으르렁', '하울링', '그 밖의 소리'].map(c => sounds.filter(s => s.category === c).length).join('/') === '6/5/3/2/4');
check('모든 소리 카드 출처·검토일', sounds.every(s => s.source && s.reviewedAt));
check('동작 사전+신체 특성 예외 4종', body.items.length >= 15 && body.exceptions.length === 4);
check('모든 건강 항목 출처·검토일·원인·행동', health.every(f => f.source && f.reviewedAt && f.common.length && f.serious.length && f.do.length && f.dont.length));
check('모든 건강 항목 응급 질문 포함', health.every(f => f.questions.some(q => q.id === 'emergency' && q.options.some(o => o.level === 3))));
check('모든 건강 항목 등급별 설명 4단계', health.every(f => f.why.length === 4 && f.recheck.length === 4));
check('건강 항목 id 중복 없음', new Set(health.map(f => f.id)).size === 30);
check('소리 카드 id 중복 없음', new Set(sounds.map(s => s.id)).size === 20);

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
check('v2-8 소리 재생 반응 주의 문구', appJs.includes('동정심이라고 단정하지') && appJs.includes('재생을 중단'));
check('v2-9 평소와 달라짐 기록 UI+영상 팁', appJs.includes('평소와 달라짐 기록') && appJs.includes('짧은 영상') && appJs.includes('기록보다 병원이 먼저'));

check('v2-10 카밍 시그널 오해 카드', body.items.some(b => b.id === 'calming-myth'));
r = Core.interpretWhy('body', 'crouched', { context: 'stranger' });
check('v2-10b 왜이래 스트레스 결과에 흉내 정정', r.ranked.some(x => x.do.includes('흉내')));

r = Core.interpretWhy('whine', 'crouched', { context: 'thunder' });
check('v2-11 천둥 낑낑 → 불안 1순위+대처', r.ranked[0].id === 'anxiety' && r.do.includes('억지로 끌어내지'));

r = Core.interpretWhy('whine', 'stiff', { context: 'animal' });
check('v2-12 다른 동물 낑낑 → 동물 해석 1순위', r.ranked[0].id === 'animal' && r.ranked[0].fit.includes('사냥 욕구'));

check('v2-13 만지기 동의·앞발 카드', body.items.some(b => b.id === 'touch-consent') && body.items.some(b => b.id === 'paw-tap' && b.meaning.includes('단정하지')));
check('v2-14 수면 자세 카드 3종+단정 없음', ['sleep-superman', 'sleep-donut', 'sleep-belly'].every(id => body.items.some(b => b.id === id && b.meaning.includes('단정하지'))));

h = Core.evaluateHealth(flow('choking'), { specific0: 'o2', general: 'normal', emergency: 'none' });
check('v2-15 질식 숨 못 쉼 → 지금 응급', h.grade === '지금 응급');
check('v2-15b 질식 카드 조건·금지 표현', flow('choking').notes.join(' ').includes('전문가 검수') && flow('choking').dont.join(' ').includes('뒷다리를 잡고 털'));
h = Core.evaluateHealth(flow('poisoning'), { onset: 'today', specific0: 'o0', specific1: 'o0', general: 'normal', emergency: 'none' });
check('v2-16 중독 방금 먹음 → 지금 응급', h.grade === '지금 응급');
check('v2-16b 중독 기록 4가지·안심 문구 없음', flow('poisoning').notes.join(' ').includes('종류') && !allText.includes('대부분 생존'));

check('v2 금지 항목 없음', !allText.includes('항문낭을 짜') && !allText.includes('굶기') && !allText.includes('이온음료'));
check('v2 헤더·SW 버전', fs.readFileSync(path.join(root, 'index.html'), 'utf8').includes('class="ver">v2') && fs.readFileSync(path.join(root, 'sw.js'), 'utf8').includes("VERSION = 'v2.1'"));

const toxic = JSON.parse(fs.readFileSync(path.join(root, 'data/toxic-foods.json'), 'utf8'));
check('v2-16c 금지 음식 목록 16종 존재', toxic.items.length === 16 && ['chocolate', 'xylitol', 'grapes', 'allium', 'macadamia', 'alcohol', 'caffeine', 'cooked-bones', 'corn-cob', 'yeast-dough', 'moldy-food', 'salt', 'nutmeg', 'fruit-pits', 'raw-salmon', 'avocado'].every(id => toxic.items.some(f => f.id === id)));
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
check('v2-16k 건강 탭 금지 음식 섹션', appJs.includes('절대 먹으면 안 되는 음식') && appJs.includes('먹고 나서 병원에 가야 하는 증상'));

console.log(`\n${pass}/${pass + fail} 통과` + (fail ? `, ${fail} 실패` : ''));
process.exit(fail ? 1 : 0);
