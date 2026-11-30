// 위탁 정산 쿠폰 반영(settle-tab.js) 점검.  실행: node test_settle_coupon.mjs
// 쿠폰 금액 배분(cpnMap)과 정산금액 계산(compute)을 본다. 저장소가 공개라 값은 전부 가짜다.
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
const { S, cpnMap, compute } = ctx.window.__settle;

// ---------- 가짜 데이터 ----------
const O1 = '20261120-0000001', O2 = '20261120-0000002';
const L = (o, code, sup, sale, extra = {}) => ({ order_id: o, item_code: code, supplier_id: sup, sale, ok: true, ...extra });
S.c24 = { month: '2026-11', lines: [
  L(O1, 'O-1', 'S0000A', 60000), L(O1, 'O-2', 'S0000B', 40000),   // 한 주문에 공급사 둘
  L(O2, 'O-3', 'S0000A', 50000),
] };
S.cp = { orders: {
  [O1]: { order_id: O1, coupons: [{ name: '블프 10%', value: 10000, item_code: '' }] },                 // 품목 지정 없음 → 판매가 비례(A 6,000 · B 4,000)
  [O2]: { order_id: O2, coupons: [{ name: '블프 10%', value: 5000, item_code: 'O-3' }, { name: '신규 쿠폰', value: 1000, item_code: '' }] },
} };

// 쿠폰을 안 골랐으면 아무것도 안 뺀다
S.cpSel = [];
eq('안 고르면 비어 있음', cpnMap(), {});

S.cpSel = ['블프 10%'];
const m = cpnMap();
eq('품목 지정 없는 쿠폰은 판매가 비례', [Math.round(m[O1 + '|S0000A']), Math.round(m[O1 + '|S0000B'])], [6000, 4000]);
eq('품목 지정 쿠폰은 그 품목 공급사에', Math.round(m[O2 + '|S0000A']), 5000);
eq('고르지 않은 쿠폰은 제외', Object.keys(m).length, 3);

// 취소된 줄에는 붙이지 않는다
S.c24.lines.push(L(O2, 'O-4', 'S0000C', 50000, { ok: false }));
S.cp.orders[O2].coupons.push({ name: '블프 10%', value: 2000, item_code: '' });
const m2 = cpnMap();
eq('취소 줄 제외', m2[O2 + '|S0000C'], undefined);

// ---------- 정산금액 ----------
S.cpMap = { [O1 + '|S0000A']: 6000 };
S.ship = {};
const sup = { code: 'S0000A', name: '공급사A', rate: 0.5, doc: '세금계산서', type: '위탁', method: '', fee: null, feeRaw: '', policy: '' };
const rows = () => [{ voucher: 'v1', order: O1, code: 'X', name: '상품', qty: 1, price: 60000, tot: 60000, tax: '과세' }, { voucher: 'v2', order: O1, code: 'Y', name: '상품2', qty: 1, price: 10000, tot: 10000, tax: '과세' }];

S.cpRates = {}; S.cpDefault = 0;
let c = compute({ sup, rows: rows(), brands: {}, shipOff: {}, rateOverride: null, feeOverride: null });
eq('부담율 0% 는 기존과 같다', [c.items[0].cpn, c.items[0].settle, c.saleG], [0, 30000, 35000]);

S.cpRates = { S0000A: { rate: 100 } };
c = compute({ sup, rows: rows(), brands: {}, shipOff: {}, rateOverride: null, feeOverride: null });
eq('부담 100%: (60,000−6,000)×50%', [c.items[0].cpn, c.items[0].settle], [6000, 27000]);
eq('쿠폰은 주문의 첫 줄에만', [c.items[1].cpn, c.items[1].settle], [0, 5000]);
eq('합계', [c.cpnF, c.saleG, c.saleF], [6000, 32000, 70000]);

S.cpRates = { S0000A: { rate: 50 } };
c = compute({ sup, rows: rows(), brands: {}, shipOff: {}, rateOverride: null, feeOverride: null });
eq('부담 50%: (60,000−3,000)×50%', [c.items[0].cpn, c.items[0].settle, c.burden], [3000, 28500, 50]);

// 값이 없으면 기본 부담율
S.cpRates = {}; S.cpDefault = 20;
c = compute({ sup, rows: rows(), brands: {}, shipOff: {}, rateOverride: null, feeOverride: null });
eq('기본 부담율 20%', [c.items[0].cpn, c.items[0].settle], [1200, 29400]);

// 쿠폰이 줄 금액보다 크면 줄 금액까지만
S.cpRates = { S0000A: { rate: 100 } }; S.cpMap = { [O1 + '|S0000A']: 99999 };
c = compute({ sup, rows: rows(), brands: {}, shipOff: {}, rateOverride: null, feeOverride: null });
eq('줄 금액 넘지 않음', [c.items[0].cpn, c.items[0].settle], [60000, 0]);

// 대조 조정 줄과 주문번호 없는 줄에는 안 붙는다
S.cpMap = { [O1 + '|S0000A']: 6000 };
c = compute({ sup, rows: [{ voucher: 'adj', order: O1, name: '조정', qty: 1, price: 1000, tot: 1000, adj: true, tax: '과세' }, ...rows()], brands: {}, shipOff: {}, rateOverride: null, feeOverride: null });
eq('조정 줄 제외, 다음 줄에 붙음', [c.items[0].cpn, c.items[1].cpn], [0, 6000]);

console.log(`${bad ? 'FAIL' : 'PASS'} — ${ok} 통과${bad ? `, ${bad} 실패` : ''}`);
process.exit(bad ? 1 : 0);
