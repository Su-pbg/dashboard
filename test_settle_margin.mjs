// 위탁 정산 '우리 몫'(적자 여부) 점검.  실행: node test_settle_margin.mjs
// 우리 몫 = 정가 − 쿠폰·프로모션 전체 − 공급사 정산금액, PB 배송이면 받은 배송비 − 건당 4,000원. 저장소가 공개라 값은 전부 가짜다.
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
const { S, compute } = ctx.window.__settle;

// ---------- 가짜 데이터 ----------
const O1 = '20261120-0000001', O2 = '20261120-0000002';
const L = (o, sup) => ({ order_id: o, supplier_id: sup, ok: true, sale: 1 });
S.c24 = { month: '2026-11', lines: [L(O1, 'S0000A'), L(O1, 'S0000B'), L(O2, 'S0000A')],
  orders: [{ order_id: O1, shipping_fee: 3000 }, { order_id: O2, shipping_fee: 0 }] };
S.ship = {}; S.cpRates = {}; S.cpDefault = 0; S.pmRates = {}; S.pmDefault = 0; S.pmMap = {};
const mk = (method, rate) => ({ code: 'S0000A', name: '공급사A', rate, doc: '세금계산서', type: '위탁', method, fee: null, feeRaw: '', policy: '' });
const rows = (o, tot) => [{ voucher: 'v', order: o, code: 'X', name: '상품', qty: 1, price: tot, tot, tax: '과세' }];
const run = (sup, rs) => compute({ sup, rows: rs, brands: {}, shipOff: {}, rateOverride: null, feeOverride: null });

S.cpMap = {};
let c = run(mk('업체배송', 0.5), rows(O2, 100000));
eq('쿠폰 없음 → 50,000', [c.margin.ours, c.margin.total, c.margin.pb], [50000, 50000, false]);

S.cpMap = { [O2 + '|S0000A']: 30000 };
c = run(mk('업체배송', 0.5), rows(O2, 100000));
eq('부담 0% → 20,000', [c.margin.cpRaw, c.margin.net, c.margin.ours], [30000, 70000, 20000]);

S.cpRates = { S0000A: { rate: 100 } };
c = run(mk('업체배송', 0.5), rows(O2, 100000));
eq('부담 100% → 35,000', c.margin.ours, 35000);

S.cpRates = {}; S.cpMap = { [O2 + '|S0000A']: 60000 };
c = run(mk('업체배송', 0.5), rows(O2, 100000));
eq('할인 과다 → 적자', c.margin.total, -10000);

S.cpMap = {};
c = run(mk('PB배송', 0.5), rows(O1, 100000));
eq('PB 배송 분배', [c.margin.pb, c.margin.shipIn, c.margin.shipCost, c.margin.shipNet], [true, 1500, 2000, -500]);
eq('PB 배송 우리 몫', c.margin.total, 49500);

c = run(mk('PB배송', 0.5), rows(O2, 100000));
eq('PB 배송 단독', [c.margin.shipIn, c.margin.shipCost, c.margin.total], [0, 4000, 46000]);

c = run(mk('업체배송', 0.5), rows(O1, 100000));
eq('업체배송 배송 제외', [c.margin.shipCost, c.margin.total], [0, 50000]);

c = run(mk('PB배송', null), rows(O2, 100000));
eq('요율 없음', c.margin, null);

// 이카운트 합계가 카페24 정가와 5% 넘게 다르면 대조 차이로 표시 (적자 아님)
S.c24.lines = [{ order_id: O2, supplier_id: 'S0000A', ok: true, sale: 200000 }];
S.cpMap = {}; S.pmMap = { [O2 + '|S0000A']: 80000 };
c = run(mk('업체배송', 0.5), rows(O2, 100000));
eq('대조 차이 표시', [c.margin.mismatch, c.margin.c24Sale], [true, 200000]);
S.c24.lines = [{ order_id: O2, supplier_id: 'S0000A', ok: true, sale: 100000 }];
c = run(mk('업체배송', 0.5), rows(O2, 100000));
eq('같으면 표시 없음', c.margin.mismatch, false);

console.log(`${bad ? 'FAIL' : 'PASS'} — ${ok} 통과${bad ? `, ${bad} 실패` : ''}`);
process.exit(bad ? 1 : 0);
