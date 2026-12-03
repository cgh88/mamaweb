import { addDays } from './period';

// 메뉴별 매출 리포트 — POS(스마일비즈) 「메뉴별 매출」과 같은 기준으로 집계
//  · 주문상세를 매장 × POS 분류 × 메뉴코드 × 메뉴명 × 단가로 묶음, 수량은 취소분 차감 합계
//  · POS에서 삭제된 줄(data_stat='D')과 POS 분류가 없는 0원 요청 줄(피클 빼주세요 등)은 제외
//  · 금액은 할인 전 정가
export const MENU_REPORT_SQL = `
  SELECT COALESCE(s.store_name, d.store_code) AS store_name, COALESCE(d.id_menuname, '') AS grp, COALESCE(d.id_code, '') AS code,
         COALESCE(btrim(d.id_desc), '') AS name, COALESCE(d.qtyprice, 0)::float8 AS price,
         sum(d.qty)::float8 AS qty, sum(d.sumprice)::float8 AS amt, max(m.category) AS category
  FROM pos_order_detail d
  LEFT JOIN store_info s ON s.store_code = d.store_code
  LEFT JOIN pos_menu_map m
    ON m.src = CASE WHEN d.id_code ~ '^[A-Z]' THEN 'APP' ELSE 'POS' END
   AND m.menu_group = CASE WHEN d.id_code ~ '^[A-Z]' THEN '' ELSE COALESCE(d.id_menuname, '') END
   AND m.item_text = btrim(d.id_desc)
  WHERE d.sale_date BETWEEN $1 AND $2 AND d.data_stat IS DISTINCT FROM 'D'
    AND NOT (COALESCE(d.id_menuname, '') = '' AND COALESCE(d.qtyprice, 0) = 0 AND COALESCE(d.sumprice, 0) = 0)
  GROUP BY 1, 2, 3, 4, 5
  HAVING sum(d.qty) <> 0 OR sum(d.sumprice) <> 0`;

// 소스 선택 (메뉴 분석·리포트 공용): 0원 선택 줄만, '빼주세요' 같은 요청 줄은 제외. $1~$2 기간
//  g = 주문 안에서 몇 번째 치킨(세트)에 딸린 줄인지 — 본품 다음에 고른 옵션이 이어서 들어옴
//  반반(본품 이름에 '반반' 또는 한 치킨에 맛을 2개 이상 고름)이면 고른 소스를 하나당 1/2로. picks는 나누지 않은 POS 횟수
export const sauceSql = (where) => `
  WITH i AS (
    SELECT inv_seq, store_name, item_text, qty,
           (NOT is_option AND category IN ('후라이드 치킨', '소스 치킨', '세트·기타')) AS main,
           (COALESCE(qtyprice, 0) = 0 AND COALESCE(sumprice, 0) = 0 AND category <> '요청사항') AS free,
           (is_option AND category <> '요청사항' AND COALESCE(qtyprice, 0) = 0 AND COALESCE(sumprice, 0) = 0
            AND (category = '옵션(소스선택)' OR item_text ~ '후라이드|콘소메|스위트 ?[갈칼]릭|[아어]메리칸 ?징')) AS taste,
           count(*) FILTER (WHERE NOT is_option AND category IN ('후라이드 치킨', '소스 치킨', '세트·기타')) OVER (PARTITION BY inv_seq ORDER BY inv_nos) AS g
    FROM v_pos_sales_item WHERE sale_date BETWEEN $1 AND $2 AND ${where}),
  h AS (
    SELECT *, g > 0 AND (COALESCE(bool_or(main AND item_text ~ '반반') OVER w, false) OR count(*) FILTER (WHERE taste) OVER w >= 2) AS half
    FROM i WINDOW w AS (PARTITION BY inv_seq, g))
  SELECT store_name, item_text, sum(qty)::float8 AS picks, sum(qty * CASE WHEN half THEN 0.5 ELSE 1 END)::float8 AS qty
  FROM h WHERE free AND item_text IS NOT NULL GROUP BY 1, 2`;

/** 구분 이름과 엑셀 칸 색 */
export const KINDS = [
  ['후라이드', null], ['반반', 'FFB7DEE8'], ['양념', 'FFFCD5B4'], ['햄버거', 'FFFFFF00'], ['사이드', null], ['음료', 'FFDCE6F1'], ['주류', 'FFD5E8D4'], ['0원 옵션', 'FFF1EEE9'],
];
export const CHICKEN_KINDS = ['후라이드', '반반', '양념'];
/** 매출 구성 표의 치킨 외 구분 (주류는 판매가 있을 때만) */
export const otherKinds = (rep) => ['햄버거', '사이드', '음료', ...(rep.kinds['주류'].amt ? ['주류'] : [])];
export const SORTS = [['amt', '금액순'], ['qty', '수량순'], ['price', '단가순']];

const SAUCES = [
  ['마늘간장', /마늘 ?간장/], ['마마양념', /마마 ?양념/], ['아메리칸징', /[아어]메리칸 ?징/], ['버팔로', /버팔로/], ['블랙페퍼', /블랙 ?페퍼/], ['오렌지', /오렌지/],
  ['저크', /저크/], ['매운양념', /매운 ?양념/], ['삼양불닭', /불닭/], ['콘소메', /콘소메/], ['스위트갈릭', /스위트 ?[갈칼]릭/],
];

function kindOf(r) {
  if (!r.price && !r.amt) return '0원 옵션';
  // '후라이드치킨+새우버거 or 감자튀김'과 콤보 치킨은 세트로 매핑되어 있어도 치킨 본품
  if (['후라이드 치킨', '소스 치킨'].includes(r.category) || /^후라이드 ?치킨 ?\+|콤보.*치킨|치킨.*콤보/.test(r.name)) {
    if (/반반/.test(r.name)) return '반반';
    return r.category === '소스 치킨' || /소스|양념/.test(r.name) ? '양념' : '후라이드';
  }
  if (r.category === '버거' || (/버거/.test(r.name) && !/버켓/.test(r.name))) return '햄버거';
  if (r.category === '음료' || r.category === '주류') return r.category;
  return '사이드';
}

/** 스파이스/마일드: 맛 선택 옵션 또는 이름에 맛이 붙은 치킨 */
const tasteOf = (name) => (/스파이[시스]/.test(name) ? '스파이시' : /마일드/.test(name) ? '마일드' : null);
// 괄호 설명('양념소스에 …')에 다른 소스 이름이 섞여 있어 괄호를 떼고 판정 (POS에서 잘려 닫히지 않은 괄호 포함)
const sauceOf = (name) => SAUCES.find(([, re]) => re.test(name.replace(/\([^)]*(\)|$)/g, '')))?.[0] || null;

/** 소스 줄 → [{ name, qty(반반 1/2 적용), picks(POS 횟수) }] */
export const sumSauces = (lines) => SAUCES.map(([name]) => {
  const part = lines.filter((r) => sauceOf(r.item_text) === name);
  return { name, qty: sum(part, 'qty'), picks: sum(part, 'picks') };
});

const CMP = {
  amt: (a, b) => b.amt - a.amt || b.qty - a.qty,
  qty: (a, b) => b.qty - a.qty || b.amt - a.amt,
  price: (a, b) => b.price - a.price || a.qty - b.qty,
};
const sum = (rows, k) => rows.reduce((s, r) => s + r[k], 0);

const dow = (d) => new Date(`${d}T00:00:00Z`).getUTCDay();
const monthEnd = (d) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 0)).toISOString().slice(0, 10);
const isDate = (s) => typeof s === 'string' && /^20\d\d-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
const UNIT_NAMES = { day: '일간', week: '주간', month: '월간' };

/**
 * ?u=day|week|month &d=기간에 속한 날짜 → 조회 기간
 *  기본: 월간은 지난달, 주간은 지난주(월~일), 일간은 어제. 아직 안 끝난 기간은 어제까지(partial)
 */
export function reportPeriod(sp, yesterday) {
  const unit = UNIT_NAMES[sp.u] ? sp.u : 'month';
  const range = (d) => {
    if (unit === 'day') return [d, d];
    if (unit === 'month') return [`${d.slice(0, 7)}-01`, monthEnd(d)];
    const mon = addDays(d, -((dow(d) + 6) % 7));
    return [mon, addDays(mon, 6)];
  };
  let [from, end] = range(isDate(sp.d) && sp.d <= yesterday ? sp.d : yesterday);
  // 날짜를 고르지 않았으면 끝난 기간 중 가장 최근
  if (!(isDate(sp.d) && sp.d <= yesterday) && end > yesterday) [from, end] = range(addDays(from, -1));
  const partial = end > yesterday;
  const to = partial ? yesterday : end;
  const ko = (d) => `${+d.slice(5, 7)}월 ${+d.slice(8)}일(${'일월화수목금토'[dow(d)]})`;
  const label = unit === 'month'
    ? `${from.slice(0, 4)}년 ${+from.slice(5, 7)}월${partial ? ` (${+to.slice(8)}일까지)` : ''}`
    : `${from.slice(0, 4)}년 ${ko(from)}${from === to ? '' : ` ~ ${ko(to)}`}`;
  const file = unit === 'month' ? `${from.slice(0, 7)}${partial ? `_${to.slice(8)}일까지` : ''}` : from === to ? from : `${from}~${to}`;
  return { unit, name: UNIT_NAMES[unit], from, to, partial, label, file, prev: addDays(from, -1), next: partial || end >= yesterday ? null : addDays(end, 1) };
}

/** 요약표 (화면·엑셀 공용): 치킨 구분별, 후라이드/양념, 매출 구성, 마일드/스파이시 */
export function summarize(rep) {
  const k = rep.kinds;
  const add = (...names) => names.reduce((s, n) => ({ qty: s.qty + k[n].qty, amt: s.amt + k[n].amt }), { qty: 0, amt: 0 });
  return { chicken: add(...CHICKEN_KINDS), sauced: add('반반', '양념') };
}

/** SQL 결과(메뉴별 줄, 소스 줄) → 매장별 { store, rows, total, kinds, taste, sauces } */
export function buildMenuReport({ rows: raw, sauces: sauceLines }, sort = 'amt') {
  const cmp = CMP[sort] || CMP.amt;
  const stores = [...new Set(raw.map((r) => r.store_name))];
  return stores.map((store) => {
    const rows = raw.filter((r) => r.store_name === store)
      .map((r) => ({ ...r, kind: kindOf(r), taste: tasteOf(r.name) }))
      .sort((a, b) => cmp(a, b) || a.code.localeCompare(b.code) || a.name.localeCompare(b.name, 'ko'));
    const kinds = Object.fromEntries(KINDS.map(([k]) => {
      const part = rows.filter((r) => r.kind === k);
      return [k, { qty: sum(part, 'qty'), amt: sum(part, 'amt') }];
    }));
    const taste = Object.fromEntries(['마일드', '스파이시'].map((t) => [t, sum(rows.filter((r) => r.taste === t), 'qty')]));
    const sauces = sumSauces(sauceLines.filter((r) => r.store_name === store));
    return { store, rows, total: { qty: sum(rows, 'qty'), amt: sum(rows, 'amt') }, kinds, taste, sauces };
  }).sort((a, b) => b.total.amt - a.total.amt);
}
