// 메뉴 분석 판매 순위 표 필터 (화면·엑셀 공용). URL: mq=메뉴 이름 일부, mcat=분류
const TOP = 15;
const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, '');

/** 순위는 필터 전 기준을 유지. 필터가 없으면 상위 15개, 있으면 조건에 맞는 메뉴 전부 */
export function filterRanking(all, sp) {
  const name = String(sp.mq || '').trim().slice(0, 40);
  const ranked = all.map((r, i) => ({ ...r, rank: i + 1 }));
  const cats = [...new Set(all.map((r) => r.category))].sort((a, b) => a.localeCompare(b, 'ko'));
  // 분류 탭·기간을 바꿔 목록에 없는 분류가 되면 무시하지 않고 그대로 적용 (선택 값도 목록에 남김)
  const cat = String(sp.mcat || '').slice(0, 40);
  if (cat && !cats.includes(cat)) cats.push(cat);
  const active = !!(name || cat);
  const rows = active
    ? ranked.filter((r) => (!cat || r.category === cat) && norm(r.std_name).includes(norm(name)))
    : ranked.slice(0, TOP);
  return { rows, cats, name, cat, active, total: all.length };
}
