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
const { S, compute, parseSales } = ctx.window.__settle;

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

// ---------- 배송비: 실결제 배송비가 있는 주문에만 ----------
S.c24.orders = [{ order_id: O1, shipping_fee: 3000 }, { order_id: O2, shipping_fee: 0 }];
S.c24.lines = [{ order_id: O1, supplier_id: 'S0000A', ok: true, sale: 1 }, { order_id: O2, supplier_id: 'S0000A', ok: true, sale: 1 }];
const sup4 = { ...mk('업체배송', 0.5), fee: 4000 };
c = run(sup4, [...rows(O1, 100000), ...rows(O2, 100000)]);
eq('실결제 0원 주문은 배송비 없음', [c.ships.length, c.ships.filter(o => o.on).length, c.shipF, c.ships.find(o => o.order === O2).free], [2, 1, 4000, true]);
S.c24.orders = [];
c = run(sup4, [...rows(O1, 100000), ...rows(O2, 100000)]);
eq('카페24 주문을 못 찾으면 예전처럼 부과', [c.ships.filter(o => o.on).length, c.shipF], [2, 8000]);

// ---------- 이카운트 배송비 행은 판매가 아니다 ----------
const hdr = ['일자', '품목코드', '품명 및 규격', '수량', '정가', '합 계', '고객명', '적요', '결제일'];
const R = (v, code, name, q, p, o) => [v, code, name, q, p, q * p, '고객', '', o];
ctx.XLSX = { utils: { sheet_to_json: () => [hdr,
  R('11/05-56', 'OATCCRM0019', '세라믹몽 / 타원 수저받침', 4, 10000, O1),
  R('11/05-56', 'ONLINE0013', '[온라인전용] 배송비 - 4,000', 1, 4000, O1),
  R('11/06-61', '00001', '배송비', 1, 3000, O2),
  R('11/07-01', 'OATCCRM0020', '세라믹몽 / 컵', 1, 12000, O2)] } };
const ps = parseSales({ SheetNames: ['s'], Sheets: { s: {} } });
eq('배송비 행은 읽지 않는다', [ps.rows.length, ps.shipSkipped, ps.rows.map(r => r.code)], [2, 2, ['OATCCRM0019', 'OATCCRM0020']]);

console.log(`${bad ? 'FAIL' : 'PASS'} — ${ok} 통과${bad ? `, ${bad} 실패` : ''}`);
process.exit(bad ? 1 : 0);
