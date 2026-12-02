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
// 혜택 100(블프, 7%, 11/20~11/30) 은 상품 1·2, 혜택 200(다른 행사, 30%)은 상품 3
const BEN = [
  { no: 100, name: '블프 7%', start: '2026-11-20T00:00:00', end: '2026-11-30T23:59:59', rate: 7, products: [1, 2] },
  { no: 200, name: '행사 30%', start: '2026-11-01T00:00:00', end: '2026-11-30T23:59:59', rate: 30, products: [3] },
];
const L = (o, sup, pno, sale, promo, extra = {}) => ({ order_id: o, supplier_id: sup, product_no: pno, date: '2026-11-21', time: '10:00', sale, promo, ok: true, ...extra });
S.c24 = { month: '2026-11', lines: [L(O1, 'S0000A', 1, 60000, 4200), L(O1, 'S0000A', 3, 10000, 3000), L(O1, 'S0000B', 1, 40000, 2800), L(O2, 'S0000A', 1, 50000, 3500, { ok: false }), L(O2, 'S0000A', 9, 20000, 0)] };
S.bf = { benefits: BEN };
S.pmBen = {};
eq('율을 안 넣으면 0', promoMap(), {});

S.pmBen = { 'S0000A|100': { rate: 100 } };
let pm = promoMap();
eq('블프 100%: 할인액 4,200 전부 (행사 30% 줄은 안 뺀다)', pm, { [O1 + '|S0000A']: 4200 });
S.pmBen = { 'S0000A|100': { rate: 100 }, 'S0000A|200': { rate: 50 } };
eq('혜택마다 따로: 4,200 + 3,000×50%', promoMap(), { [O1 + '|S0000A']: 5700 });
S.pmBen = { 'S0000A|100': { rate: 100 } };
eq('다른 공급사 줄은 영향 없다', promoMap()[O1 + '|S0000B'], undefined);
S.c24.lines[0].date = '2026-11-10';
eq('혜택 기간 밖 주문은 안 뺀다', promoMap(), {});
S.c24.lines[0].date = '2026-11-21';


const sup = { code: 'S0000A', name: '공급사A', rate: 0.5, doc: '세금계산서', type: '위탁', method: '', fee: null, feeRaw: '', policy: '' };
const rows = () => [{ voucher: 'v1', order: O1, code: 'X', name: '상품', qty: 1, price: 60000, tot: 60000, tax: '과세' }, { voucher: 'v2', order: O1, code: 'Y', name: '상품2', qty: 1, price: 10000, tot: 10000, tax: '과세' }];
const run = () => { S.pmMap = promoMap(); return compute({ sup, rows: rows(), brands: {}, shipOff: {}, rateOverride: null, feeOverride: null }); };
S.ship = {}; S.cpMap = {}; S.cpRates = {}; S.cpDefault = 0;

S.pmBen = {};
let c = run();
eq('율 없음은 기존과 같다', [c.items[0].pmn, c.items[0].settle, c.saleG], [0, 30000, 35000]);
S.pmBen = { 'S0000A|100': { rate: 100 } };
c = run();
eq('100%: (60,000−4,200)×50%', [c.items[0].pmn, c.items[0].settle], [4200, 27900]);
eq('주문의 첫 줄에만', [c.items[1].pmn, c.items[1].settle], [0, 5000]);
eq('합계', [c.pmnF, c.saleG], [4200, 32900]);

S.cpMap = { [O1 + '|S0000A']: 6000 };
S.cpRates = { S0000A: { rate: 100 } };
c = run(); eq('쿠폰 100% · 혜택 100%: (60,000−6,000−4,200)×50%', [c.items[0].cpn, c.items[0].pmn, c.items[0].settle], [6000, 4200, 24900]);

S.pmBen = { 'S0000A|100': { rate: 100 } }; S.cpMap = { [O1 + '|S0000A']: 50000 };
c = run(); eq('합쳐도 줄 금액까지만', [c.items[0].cpn, c.items[0].pmn, c.items[0].settle], [50000, 4200, 2900]);
S.pmBen = { 'S0000A|100': { rate: 50 } }; S.cpMap = {};
c = run(); eq('50%: 할인액 4,200의 절반', [c.items[0].pmn, c.items[0].settle], [2100, 28950]);

console.log(bad ? `FAIL ${bad}건 (통과 ${ok})` : `PASS — ${ok} 통과`);
process.exit(bad ? 1 : 0);
