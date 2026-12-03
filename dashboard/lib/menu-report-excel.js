import 'server-only';
import { CHICKEN_KINDS, KINDS, otherKinds, summarize } from './menu-report';

const TASTE_FILL = { 마일드: 'FF0070C0', 스파이시: 'FFFF0000' };
const FILL = Object.fromEntries(KINDS);
const fill = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const thin = { style: 'thin', color: { argb: 'FF808080' } };
const BOX = { top: thin, bottom: thin, left: thin, right: thin };

/** 매장 시트: A~H 메뉴별 상세, J~N 요약표, P~R 소스. 요약은 H열(구분)을 SUMIF로 더하므로 엑셀에서 구분을 고치면 다시 계산됨 */
export function addMenuReportSheet(wb, rep) {
  const ws = wb.addWorksheet(rep.store.replace(/[\\/?*[\]:]/g, '·').slice(0, 31), { views: [{ state: 'frozen', ySplit: 2 }] });
  const heads = ['가맹점명', '메뉴분류', '메뉴코드', '메뉴명', '메뉴단가', '주문 건수', '주문금액', '구분'];
  [14, 18, 12, 62, 11, 10, 14, 11, 3, 11, 13, 9, 14, 9, 3, 13, 10, 10].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  heads.forEach((h, i) => {
    const c = ws.getCell(1, i + 1);
    c.value = h; c.font = { bold: true }; c.fill = fill('FFDDDDDD'); c.alignment = { horizontal: 'center' };
  });
  const last = rep.rows.length + 2;
  const put = (addr, value, o = {}) => {
    const c = ws.getCell(addr);
    c.value = value;
    if (o.fmt) c.numFmt = o.fmt;
    if (o.fill) c.fill = fill(o.fill);
    if (o.box) c.border = BOX;
    if (o.bold || o.color) c.font = { bold: !!o.bold, ...(o.color ? { color: { argb: o.color } } : {}) };
    if (o.right) c.alignment = { horizontal: 'right' };
  };
  const N = '#,##0';
  const P = '0.0%';
  const f = (formula, result) => ({ formula, result });
  const ratio = (a, b) => (b ? a / b : 0);
  const pctF = (a, b, va, vb) => f(`IF(${b}=0,0,${a}/${b})`, ratio(va, vb));

  put('D2', '합계', { bold: true, right: true });
  put('F2', f(`SUM(F3:F${last})`, rep.total.qty), { fmt: N, bold: true });
  put('G2', f(`SUM(G3:G${last})`, rep.total.amt), { fmt: N, bold: true });
  rep.rows.forEach((r, i) => {
    const n = i + 3;
    [rep.store, r.grp, r.code, r.name, r.price, r.qty, r.amt, r.kind].forEach((v, j) => { ws.getCell(n, j + 1).value = v; });
    ['E', 'F', 'G'].forEach((c) => { ws.getCell(`${c}${n}`).numFmt = N; });
    const color = r.taste ? TASTE_FILL[r.taste] : FILL[r.kind];
    if (color) ws.getCell(`D${n}`).fill = fill(color);
    if (r.taste) ws.getCell(`D${n}`).font = { color: { argb: 'FFFFFFFF' } };
  });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: last, column: 8 } };

  const s = summarize(rep);
  const k = rep.kinds;
  const sumif = (kind, col, v) => f(`SUMIF($H$3:$H$${last},"${kind}",${col}$3:${col}$${last})`, v);
  // 치킨 구분별
  ['수량', '비중', '금액', '비중'].forEach((h, i) => put(`${'KLMN'[i]}3`, h));
  CHICKEN_KINDS.forEach((name, i) => {
    const n = 4 + i;
    put(`J${n}`, name, { fill: FILL[name] });
    put(`K${n}`, sumif(name, 'F', k[name].qty), { fmt: N });
    put(`L${n}`, pctF(`K${n}`, 'K$7', k[name].qty, s.chicken.qty), { fmt: P });
    put(`M${n}`, sumif(name, 'G', k[name].amt), { fmt: N });
    put(`N${n}`, pctF(`M${n}`, 'M$7', k[name].amt, s.chicken.amt), { fmt: P });
  });
  put('J7', '합계');
  put('K7', f('SUM(K4:K6)', s.chicken.qty), { fmt: N });
  put('L7', pctF('K7', 'K$7', s.chicken.qty, s.chicken.qty), { fmt: P });
  put('M7', f('SUM(M4:M6)', s.chicken.amt), { fmt: N });
  put('N7', pctF('M7', 'M$7', s.chicken.amt, s.chicken.amt), { fmt: P });
  ['사이드', '햄버거', '음료'].forEach((name, i) => {
    put(`J${8 + i}`, name, { fill: FILL[name] });
    put(`K${8 + i}`, '-'); put(`L${8 + i}`, '-');
  });
  // 테두리 있는 표 3개: [이름, 값(수식), 결과, 색, 글자색]
  const table = (top, rows) => {
    const end = top + rows.length;
    const total = rows.reduce((a, r) => a + r[2], 0);
    rows.forEach(([name, formula, v, color, font], i) => {
      const n = top + i;
      put(`J${n}`, name, { box: true, fill: color, color: font });
      put(`K${n}`, formula ? f(formula, v) : v, { box: true, fmt: N });
      put(`L${n}`, pctF(`K${n}`, `K$${end}`, v, total), { box: true, fmt: P });
    });
    put(`J${end}`, '합계', { box: true });
    put(`K${end}`, f(`SUM(K${top}:K${end - 1})`, total), { box: true, fmt: N });
    put(`L${end}`, pctF(`K${end}`, `K$${end}`, total, total), { box: true, fmt: P });
  };
  put('J12', '', { box: true }); put('K12', '판매량', { box: true }); put('L12', '비중', { box: true });
  table(13, [['후라이드', 'K4', k['후라이드'].qty], ['양념', 'K5+K6', s.sauced.qty]]);
  table(17, [
    ['치킨', 'M7', s.chicken.amt],
    ...otherKinds(rep).map((name) => [name, sumif(name, 'G', 0).formula, k[name].amt, FILL[name]]),
  ]);
  table(24, ['마일드', '스파이시'].map((t) => [t, null, rep.taste[t], TASTE_FILL[t], 'FFFFFFFF']));
  ['소스', '반반 1/2', 'POS 횟수'].forEach((h, i) => put(`${'PQR'[i]}2`, h, { bold: true, right: i > 0 }));
  rep.sauces.forEach((x, i) => { put(`P${3 + i}`, x.name); put(`Q${3 + i}`, x.qty, { fmt: '#,##0.0' }); put(`R${3 + i}`, x.picks, { fmt: N }); });
  return ws;
}
