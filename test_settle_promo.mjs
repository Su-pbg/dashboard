// 위탁 정산 프로모션·자체 할인 반영(settle-tab.js) 점검.  실행: node test_settle_promo.mjs
// 프로모션 금액 집계(promoMap)와 쿠폰·프로모션 종류별 부담율(compute)을 본다. 값은 전부 가짜다.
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
const { S, promoMap, compute } = ctx.window.__settle;

const O1 = '20261120-0000001', O2 = '20261120-0000002';
const L = (o, sup, sale, promo, extra = {}) => ({ order_id: o, supplier_id: sup, sale, promo, ok: true, ...extra });
S.c24 = { month: '2026-11', lines: [L(O1, 'S0000A', 60000, 6000), L(O1, 'S0000A', 10000, 1000), L(O1, 'S0000B', 40000, 0), L(O2, 'S0000A', 50000, 5000, { ok: false }), L(O2, 'S0000A', 20000, 0)] };
const pm = promoMap();
eq('프로모션은 주문×공급사로 더한다', pm, { [O1 + '|S0000A']: 7000 });
eq('취소 줄·0원 줄은 뺀다', Object.keys(pm).length, 1);

const sup = { code: 'S0000A', name: '공급사A', rate: 0.5, doc: '세금계산서', type: '위탁', method: '', fee: null, feeRaw: '', policy: '' };
const rows = () => [{ voucher: 'v1', order: O1, code: 'X', name: '상품', qty: 1, price: 60000, tot: 60000, tax: '과세' }, { voucher: 'v2', order: O1, code: 'Y', name: '상품2', qty: 1, price: 10000, tot: 10000, tax: '과세' }];
const run = () => compute({ sup, rows: rows(), brands: {}, shipOff: {}, rateOverride: null, feeOverride: null });
S.ship = {}; S.cpMap = {}; S.pmMap = pm; S.cpRates = {}; S.cpDefault = 0; S.pmRates = {}; S.pmDefault = 0;

let c = run();
eq('부담율 0% 는 기존과 같다', [c.items[0].pmn, c.items[0].settle, c.saleG], [0, 30000, 35000]);

S.pmRates = { S0000A: { rate: 100 } };
c = run();
eq('프로모션 100%: (60,000−7,000)×50%', [c.items[0].pmn, c.items[0].settle], [7000, 26500]);
eq('프로모션은 주문의 첫 줄에만', [c.items[1].pmn, c.items[1].settle], [0, 5000]);
eq('합계', [c.pmnF, c.saleG], [7000, 31500]);

// 종류별로 따로: 쿠폰 0%·프로모션 100%, 반대, 둘 다
S.cpMap = { [O1 + '|S0000A']: 6000 };
S.cpRates = {}; S.pmRates = { S0000A: { rate: 100 } };
c = run(); eq('쿠폰 0% · 프로모션 100%', [c.items[0].cpn, c.items[0].pmn, c.items[0].settle], [0, 7000, 26500]);
S.cpRates = { S0000A: { rate: 100 } }; S.pmRates = {};
c = run(); eq('쿠폰 100% · 프로모션 0%', [c.items[0].cpn, c.items[0].pmn, c.items[0].settle], [6000, 0, 27000]);
S.cpRates = { S0000A: { rate: 100 } }; S.pmRates = { S0000A: { rate: 50 } };
c = run(); eq('쿠폰 100% · 프로모션 50%: (60,000−6,000−3,500)×50%', [c.items[0].cpn, c.items[0].pmn, c.items[0].settle], [6000, 3500, 25250]);

// 기본 부담율
S.cpRates = {}; S.pmRates = {}; S.pmDefault = 20;
c = run(); eq('프로모션 기본 20%', [c.items[0].pmn, c.items[0].settle], [1400, 29300]);

// 둘을 합쳐도 줄 금액을 넘지 않는다
S.cpMap = { [O1 + '|S0000A']: 50000 }; S.pmMap = { [O1 + '|S0000A']: 50000 };
S.cpRates = { S0000A: { rate: 100 } }; S.pmRates = { S0000A: { rate: 100 } };
c = run(); eq('합쳐도 줄 금액까지만', [c.items[0].cpn, c.items[0].pmn, c.items[0].settle], [50000, 10000, 0]);

console.log(`${bad ? 'FAIL' : 'PASS'} — ${ok} 통과${bad ? `, ${bad} 실패` : ''}`);
process.exit(bad ? 1 : 0);
