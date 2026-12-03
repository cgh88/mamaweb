import 'server-only';
import { q } from './db';

/*
 * 리포트(메뉴 줄 정가 합계)와 매출 현황(주문 헤더)의 차이
 *   리포트 합계 - 차이(주문별) = 매출 현황 총매출 → - 할인 = 실매출 → - 부가세 = 순매출
 *   메뉴 줄 조건은 lib/menu-report.js MENU_REPORT_SQL과 같아야 함
 */
export const DIFF_REASONS = {
  void: ['주문 취소', 'POS에서 취소된 주문인데 메뉴 줄이 남아 있습니다. 리포트는 POS 메뉴별 매출 엑셀처럼 포함하고, 매출 현황은 뺍니다.'],
  zero: ['결제 금액 0원', '메뉴 금액은 있는데 POS에 결제 금액이 0원으로 들어온 주문입니다. 실제로 받은 돈이면 매출 현황이 실제보다 적으니 배달앱 정산 내역과 비교해 보세요.'],
  lines: ['메뉴 줄과 주문 금액이 다름', '부분취소했거나, 메뉴 줄이 중복·누락되어 메뉴 합계와 주문 금액이 다른 주문입니다.'],
};

const PER_ORDER = `
  WITH d AS (
    SELECT inv_seq, sum(sumprice) AS menu_amt, string_agg(btrim(id_desc), ', ' ORDER BY inv_nos) FILTER (WHERE sumprice <> 0) AS items
    FROM pos_order_detail
    WHERE sale_date BETWEEN $1 AND $2 AND data_stat IS DISTINCT FROM 'D'
      AND NOT (COALESCE(id_menuname, '') = '' AND COALESCE(qtyprice, 0) = 0 AND COALESCE(sumprice, 0) = 0)
    GROUP BY 1),
  x AS (
    SELECT o.store_name, o.sale_date, o.order_date, o.inv_seq, o.pos_no, o.order_kind, o.gross_amt, o.grand_total, o.tax_tot, o.sub_tot, d.items,
           COALESCE(d.menu_amt, 0) AS menu_amt, COALESCE(d.menu_amt, 0) - o.gross_amt AS diff,
           CASE WHEN o.sale_stat = 'Y' THEN 'void' WHEN o.gross_amt = 0 THEN 'zero' ELSE 'lines' END AS reason
    FROM v_pos_order o LEFT JOIN d USING (inv_seq) WHERE o.sale_date BETWEEN $1 AND $2)`;

/** 매장명 → { gross, paid, tax, net, orders, reasons: [{ key, n, amt }], list } */
export async function reportDiff(from, to) {
  const [totals, reasons, list] = await Promise.all([
    q(`${PER_ORDER} SELECT store_name, sum(menu_amt)::float8 AS menu, sum(gross_amt)::float8 AS gross, sum(grand_total)::float8 AS paid,
                           sum(tax_tot)::float8 AS tax, sum(sub_tot)::float8 AS net, count(*)::int AS orders FROM x GROUP BY 1`, [from, to]),
    q(`${PER_ORDER} SELECT store_name, reason AS key, count(*)::int AS n, sum(diff)::float8 AS amt FROM x WHERE diff <> 0 GROUP BY 1, 2`, [from, to]),
    q(`${PER_ORDER}, n AS (SELECT *, row_number() OVER (PARTITION BY store_name, reason ORDER BY abs(diff) DESC, inv_seq) AS rn FROM x WHERE diff <> 0)
       SELECT store_name, sale_date, to_char(order_date, 'YYYY-MM-DD HH24:MI') AS order_time, inv_seq, pos_no, order_kind, reason, items,
              menu_amt::float8, gross_amt::float8, diff::float8 FROM n WHERE rn <= 100 ORDER BY inv_seq`, [from, to]),
  ]);
  return Object.fromEntries(totals.map((t) => [t.store_name, {
    ...t,
    reasons: Object.keys(DIFF_REASONS).map((key) => reasons.find((r) => r.store_name === t.store_name && r.key === key)).filter(Boolean),
    list: list.filter((r) => r.store_name === t.store_name).sort((a, b) => String(a.order_time).localeCompare(String(b.order_time))),
  }]));
}

/** 리포트 합계에서 순매출까지 내려가는 단계 [이름, 금액, 'sum'이면 합계 줄] */
export function diffSteps(d) {
  return [
    ['리포트 합계 (메뉴 정가)', d.menu, 'sum'],
    ...d.reasons.map((r) => [`${DIFF_REASONS[r.key][0]} ${r.n}건`, -r.amt]),
    ['매출 현황 총매출', d.gross, 'sum'],
    ['할인', d.paid - d.gross],
    ['매출 현황 실매출', d.paid, 'sum'],
    ['부가세', -d.tax],
    ['매출 현황 순매출', d.net, 'sum'],
  ];
}
