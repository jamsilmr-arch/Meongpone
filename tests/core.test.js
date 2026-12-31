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
check('8b 약 용량 안내 없음', !/\d+\s*(mg|ml|정|알)/.test(allText));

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

check('16 건강 체크 28종', health.length === 28);
const cats = {};
health.forEach(f => { cats[f.category] = (cats[f.category] || 0) + 1; });
check('16b 분류 6/6/4/6/6', cats['호흡·목소리'] === 6 && cats['소화·입'] === 6 && cats['소변·물·변'] === 4 && cats['피부·귀·눈'] === 6 && cats['움직임·전신'] === 6);

/* 콘텐츠 구조 */
check('소리 카드 20종', sounds.length === 20);
check('소리 분류 6/5/3/2/4', ['짖음', '낑낑·울음', '으르렁', '하울링', '그 밖의 소리'].map(c => sounds.filter(s => s.category === c).length).join('/') === '6/5/3/2/4');
check('모든 소리 카드 출처·검토일', sounds.every(s => s.source && s.reviewedAt));
check('동작 사전+신체 특성 예외 4종', body.items.length >= 15 && body.exceptions.length === 4);
check('모든 건강 항목 출처·검토일·원인·행동', health.every(f => f.source && f.reviewedAt && f.common.length && f.serious.length && f.do.length && f.dont.length));
check('모든 건강 항목 응급 질문 포함', health.every(f => f.questions.some(q => q.id === 'emergency' && q.options.some(o => o.level === 3))));
check('모든 건강 항목 등급별 설명 4단계', health.every(f => f.why.length === 4 && f.recheck.length === 4));
check('건강 항목 id 중복 없음', new Set(health.map(f => f.id)).size === 28);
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

console.log(`\n${pass}/${pass + fail} 통과` + (fail ? `, ${fail} 실패` : ''));
process.exit(fail ? 1 : 0);
