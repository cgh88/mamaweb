import { half, pct, won } from '@/lib/format';
import { summarize } from '@/lib/menu-report';

// 색은 항목에 고정 (매장·기간이 바뀌어도 같은 색). 색각 이상 구분·명도 검사를 통과한 조합
const MIX = [['치킨', '#E5482B', '#fff'], ['햄버거', '#2F6FC0', '#fff'], ['사이드', '#D98A1F', '#1C1916'], ['음료', '#8E5CC0', '#fff'], ['주류', '#1F9A7A', '#fff']];
const FRY = [['후라이드', '#D98A1F'], ['소스', '#A8321A']];
const TASTE = [['마일드', '#3E73B8'], ['스파이시', '#E5482B']];
const pos = (n) => Math.max(0, Number(n) || 0);

/** 도넛: 좁은 조각의 글자가 겹치지 않도록 8% 이상만 조각 위에 쓰고, 전체 값은 옆 목록에 */
function Donut({ store, parts, total }) {
  const R = 88;
  const r = 50;
  let acc = 0;
  const at = (t, rad) => [100 + rad * Math.sin(2 * Math.PI * t), 100 - rad * Math.cos(2 * Math.PI * t)].map((v) => v.toFixed(2)).join(' ');
  const arcs = parts.filter((p) => p.v > 0).map((p) => {
    const share = p.v / total;
    const a = acc;
    const b = Math.min(acc + share, a + 0.99999); // 100% 한 조각도 원으로 그려지게
    acc += share;
    const big = b - a > 0.5 ? 1 : 0;
    const [x, y] = at((a + b) / 2, (R + r) / 2).split(' ');
    return { ...p, share, x, y, d: `M${at(a, R)}A${R} ${R} 0 ${big} 1 ${at(b, R)}L${at(b, r)}A${r} ${r} 0 ${big} 0 ${at(a, r)}Z` };
  });
  return (
    <svg viewBox="0 0 200 200" className="donut" role="img" aria-label={`${store} 매출 비중: ${parts.map((p) => `${p.name} ${pct(p.v, total)}%`).join(', ')}`}>
      {arcs.map((p) => (
        <path key={p.name} d={p.d} fill={p.color} stroke="#fff" strokeWidth={arcs.length > 1 ? 2 : 0} className="mark"><title>{`${p.name} ${won(p.v)}원 · ${pct(p.v, total)}%`}</title></path>
      ))}
      {arcs.filter((p) => p.share >= 0.08).map((p) => <text key={p.name} x={p.x} y={p.y} fill={p.on} className="in">{pct(p.v, total, 0)}%</text>)}
      <text x="100" y="93" className="cap">합계</text>
      <text x="100" y="112" className="tot">{won(total / 10000)}만원</text>
    </svg>
  );
}

/** 매장별 두 항목 비중 비교 (0% 기준 세로 막대) */
function PairColumns({ title, sub, note, series, stores }) {
  const top = Math.max(10, Math.ceil(Math.max(...stores.flatMap((s) => s.vals.map((v) => (s.total ? (v / s.total) * 100 : 0)))) / 20) * 20);
  const ticks = [];
  for (let t = 0; t <= top; t += 20) ticks.push(t);
  return (
    <section className="panel">
      <div className="ph"><h2>{title}</h2><div className="legend">{series.map(([n, c]) => <span key={n}><i className="sw" style={{ background: c }} />{n}</span>)}</div></div>
      <div className="small muted">{sub}</div>
      <div className="cols">
        <div className="plot">
          {ticks.map((t) => <div key={t} className="gl" style={{ bottom: `${(t / top) * 100}%` }}><span>{t}%</span></div>)}
          {stores.map((s) => (
            <div key={s.name} className="grp">
              {s.total ? series.map(([n, c], i) => (
                <div key={n} className="rcol" title={`${s.name} ${n} ${won(s.vals[i])}개 · ${pct(s.vals[i], s.total)}%`} style={{ height: `${((s.vals[i] / s.total) * 100 / top) * 100}%` }}>
                  <b>{pct(s.vals[i], s.total)}%</b><i style={{ background: c }} />
                </div>
              )) : <span className="small muted none">기록 없음</span>}
            </div>
          ))}
        </div>
        <div className="xl">{stores.map((s) => <span key={s.name}>{s.name}<em>{won(s.total)}개</em></span>)}</div>
      </div>
      {note && <div className="small muted">{note}</div>}
    </section>
  );
}

/** 리포트 그래프: 매장 전체 비교 */
export default function ReportCharts({ reports }) {
  const data = reports.map((rep) => ({ rep, s: summarize(rep) }));
  const fry = data.map(({ rep, s }) => { const vals = [pos(rep.kinds['후라이드'].qty), pos(s.sauced.qty)]; return { name: rep.store, vals, total: vals[0] + vals[1] }; });
  const taste = data.map(({ rep }) => { const vals = [pos(rep.taste['마일드']), pos(rep.taste['스파이시'])]; return { name: rep.store, vals, total: vals[0] + vals[1] }; });
  const oneSided = taste.filter((t) => t.total >= 20 && t.vals.some((v) => v === 0)).map((t) => t.name);
  const overall = (list, i) => pct(list.reduce((a, x) => a + x.vals[i], 0), list.reduce((a, x) => a + x.total, 0));
  const sauces = reports[0].sauces.map(({ name }, i) => ({ name, qty: pos(reports.reduce((a, r) => a + r.sauces[i].qty, 0)), by: reports.map((r) => `${r.store} ${half(r.sauces[i].qty)}`).join(' · ') }))
    .sort((a, b) => b.qty - a.qty);
  const sauceTotal = sauces.reduce((a, x) => a + x.qty, 0);
  const sauceMax = Math.max(1, sauces[0]?.qty || 0);
  return (
    <>
      <section className="panel">
        <div className="ph"><h2>매장별 메뉴 매출 비중</h2><span className="small muted">할인 전 정가 금액 기준</span></div>
        <div className="mix-grid">
          {data.map(({ rep, s }) => {
            const parts = MIX.map(([name, color, on]) => ({ name, color, on, v: pos(name === '치킨' ? s.chicken.amt : rep.kinds[name].amt) })).filter((p) => p.name !== '주류' || p.v > 0);
            const total = parts.reduce((a, p) => a + p.v, 0);
            return (
              <div key={rep.store} className="rmix">
                <h3>{rep.store}</h3>
                {total ? (
                  <div className="mix-in">
                    <Donut store={rep.store} parts={parts} total={total} />
                    <table><tbody>
                      {parts.map((p) => <tr key={p.name}><th><i className="sw" style={{ background: p.color }} />{p.name}</th><td><b>{pct(p.v, total)}%</b></td><td className="muted">{won(p.v / 10000)}만</td></tr>)}
                    </tbody></table>
                  </div>
                ) : <div className="empty">판매 없음</div>}
              </div>
            );
          })}
        </div>
      </section>
      <div className="chart-grid">
        <div className="chart-col">
          <PairColumns title="후라이드 / 소스치킨" sub={`전체 후라이드 ${overall(fry, 0)}% · 소스치킨 ${overall(fry, 1)}% (소스 = 반반 + 양념, 판매량 기준)`} series={FRY} stores={fry} />
          <PairColumns title="마일드 / 스파이시" sub={`전체 마일드 ${overall(taste, 0)}% · 스파이시 ${overall(taste, 1)}% (맛을 고른 주문 기준)`} series={TASTE} stores={taste}
            note={oneSided.length ? `${oneSided.join('·')}은 이 기간 POS에 한 가지 맛만 기록되어 실제 비중과 다를 수 있습니다.` : null} />
        </div>
        <section className="panel">
          <div className="ph"><h2>소스 선택 순위</h2><span className="small muted">매장 합계 {half(sauceTotal)}회 · 반반은 소스 하나당 ½</span></div>
          {!sauceTotal ? <div className="empty">소스 선택 기록이 없습니다.</div> : (
            <div className="sauce-rank">
              {sauces.map((x, i) => (
                <div key={x.name} className="sr" title={`${x.name} ${half(x.qty)}회 (${x.by})`}>
                  <span className="muted">{i + 1}</span><span>{x.name}</span>
                  <div className="bar-t"><i style={{ width: `${(x.qty / sauceMax) * 100}%` }} /></div>
                  <b>{pct(x.qty, sauceTotal)}%</b><span className="muted">{half(x.qty)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
