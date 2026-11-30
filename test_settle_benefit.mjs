// 위탁 정산 프로모션 혜택 확인(settle-tab.js benefitCheck) 점검.  실행: node test_settle_benefit.mjs
// 줄의 프로모션이 그 시각에 걸린 카페24 혜택(상품·할인율)과 맞는지 가른다. 값은 전부 가짜다.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

let bad = 0, ok = 0;
const eq = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) ok++; else { bad++; console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`); }
};
const el = () => ({ innerHTML: '', style: {}, dataset: {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], appendChild() {}, remove() {}, focus() {} });
const ctx = {
  window: {}, console, setTimeout: () => 0, clearTimeout() {}, Intl, Math, Date, JSON, Promise, Object, Array, String, Number, RegExp, Set, Map, Error, encodeURIComponent,
  WORKER: 'https://worker.test', authHeaders: () => ({}), setMenu() {}, fetch: async () => ({ ok: true, status: 200, json: async () => ({}) }), confirm: () => true, alert() {},
  localStorage: { getItem: () => null, setItem() {} },
  document: { getElementById: () => el(), createElement: el, head: el(), body: el(), activeElement: null },
};
vm.createContext(ctx);
vm.runInContext(readFileSync(new URL('./settle-tab.js', import.meta.url), 'utf8'), ctx);
const { benefitCheck } = ctx.window.__settle;

const B = [
  { no: 1, name: '향수 40%', start: '2026-11-05T00:00', end: '2026-11-30T23:55', rate: 40, products: [101] },
  { no: 2, name: '접시 40%', start: '2026-11-12T00:00', end: '2026-11-30T23:55', rate: 40, products: [202] },
];
const L = (o) => ({ ok: true, sale: 100000, promo: 0, promo_add: 0, promo_app: 0, date: '2026-11-12', time: '09:00', product_no: 101, ...o });

const r = benefitCheck([
  L({ promo: 40000, promo_add: 40000 }),                                   // 일치
  L({ promo: 52000, promo_add: 52000, product_no: 202 }),                  // 혜택은 걸렸는데 율이 다름
  L({ promo: 52000, promo_add: 40000, promo_app: 12000, product_no: 202 }), // 앱 할인 빼면 일치
  L({ promo: 10000, promo_add: 10000, product_no: 999 }),                  // 혜택 없음
  L({ promo: 40000, promo_add: 40000, date: '2026-11-04' }),               // 혜택 시작 전
  L({ promo: 40000, promo_add: 40000, ok: false }),                        // 취소 줄은 뺀다
  L({ promo: 0 }),                                                         // 프로모션 없는 줄은 뺀다
], B);
eq('일치', r.ok.length, 1);
eq('앱 프로모션 포함 일치', r.app.length, 1);
eq('할인율 다름', r.diff.length, 1);
eq('혜택 없음(상품 없음·시작 전)', r.none.length, 2);
eq('다른 율인 줄에 걸린 혜택을 같이 보여 준다', r.diff[0].hit.map(h => h.name), ['접시 40%']);
eq('혜택 시작 시각 전엔 안 걸린다', benefitCheck([L({ promo: 40000, promo_add: 40000, date: '2026-11-05', time: '00:00' })], B).ok.length, 1);
eq('종료 시각 뒤엔 안 걸린다', benefitCheck([L({ promo: 40000, promo_add: 40000, date: '2026-11-30', time: '23:56' })], B).none.length, 1);
eq('promo_add 가 없어도 죽지 않는다', benefitCheck([L({ promo: 52000, promo_add: undefined, promo_app: 12000, product_no: 202 })], B).diff.length, 1);

console.log(bad ? `${bad} FAIL / ${ok} ok` : `전부 통과 (${ok}개)`);
process.exit(bad ? 1 : 0);
