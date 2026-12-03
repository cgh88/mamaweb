import Link from 'next/link';
import ExportButton from '@/components/ExportButton';
import ReportDiff from '@/components/ReportDiff';
import ReportCharts from '@/components/ReportCharts';
import ReportPeriod from '@/components/ReportPeriod';
import { requireUser } from '@/lib/auth';
import { half, pct, won } from '@/lib/format';
import { CHICKEN_KINDS, KINDS, SORTS, buildMenuReport, otherKinds, reportPeriod, summarize } from '@/lib/menu-report';
import { addDays, todayKst, withParams } from '@/lib/period';
import { firstSaleDate, menuReportRows } from '@/lib/queries';
import { reportDiff } from '@/lib/report-diff';

export const metadata = { title: '일·주·월간 리포트 · 마마치킨' };

const DETAIL_COMPLETE_FROM = '2024-11-01'; // 그 이전 주문상세는 기존 수집 프로그램 문제로 일부 누락
const KIND_CLASS = { 반반: 'k-half', 양념: 'k-sauce', 햄버거: 'k-burger', 음료: 'k-drink' };
const TASTE_CLASS = { 마일드: 'k-mild', 스파이시: 'k-spicy' };

function monthsBetween(first, last) {
  const out = [];
  for (let d = new Date(`${last}-01T00:00:00Z`); d.toISOString().slice(0, 7) >= first; d.setUTCMonth(d.getUTCMonth() - 1)) out.push(d.toISOString().slice(0, 7));
  return out;
}

/** 이름 · 값 · 비중 + 합계 */
function ShareTable({ label, head, rows }) {
  const total = rows.reduce((s, r) => s + r[1], 0);
  return (
    <table className="rpt" aria-label={label}>
      {head && <thead><tr><th /><th>{head}</th><th>비중</th></tr></thead>}
      <tbody>
        {rows.map(([name, v, cls]) => <tr key={name}><th className={cls}>{name}</th><td>{won(v)}</td><td>{pct(v, total)}%</td></tr>)}
        <tr className="sum"><th>합계</th><td>{won(total)}</td><td>{total ? '100.0' : '0.0'}%</td></tr>
      </tbody>
    </table>
  );
}

export default async function ReportPage({ searchParams }) {
  await requireUser();
  const sp = await searchParams;
  const yesterday = addDays(todayKst(), -1);
  const rp = reportPeriod(sp, yesterday);
  const sort = SORTS.some(([k]) => k === sp.sort) ? sp.sort : 'amt';
  const [raw, firstDay, diffs] = await Promise.all([menuReportRows(rp.from, rp.to), firstSaleDate(), reportDiff(rp.from, rp.to)]);
  const first = firstDay || rp.from;
  const reports = buildMenuReport(raw, sort);
  const rep = reports.find((r) => r.store === sp.store) || reports[0];
  const months = monthsBetween((first < rp.from ? first : rp.from).slice(0, 7), yesterday.slice(0, 7));
  const s = rep && summarize(rep);
  const kind = KINDS.some(([k]) => k === sp.kind) ? sp.kind : '';
  const rows = rep ? rep.rows.filter((r) => !kind || r.kind === kind) : [];

  return (
    <>
      <div className="head">
        <div>
          <h1>{rp.name} 리포트</h1>
          <div className="muted">{rp.label} 메뉴별 매출 · 할인 전 정가 · 취소 차감{rep && <> · <a href="#diff">매출 현황과 금액이 다른 이유</a></>}</div>
        </div>
        <ExportButton view="report" sp={{ u: rp.unit, d: rp.to, sort }} />
      </div>
      <div className="rpt-bar">
        <ReportPeriod period={rp} months={months} first={first} yesterday={yesterday} />
      </div>
      {rp.from < DETAIL_COMPLETE_FROM && <div className="notice">2024년 10월 이전 주문상세는 기존 수집 프로그램 문제로 일부 누락되어 실제보다 적습니다.</div>}

      {!rep ? <section className="panel"><div className="empty">이 기간에는 판매가 없습니다.</div></section> : (
        <>
          <ReportCharts reports={reports} />
          <div className="rpt-bar">
            <h2 className="rpt-h">매장별 상세</h2>
            <div className="tabs" role="group" aria-label="매장">
              {reports.map((r) => <Link key={r.store} scroll={false} className={r === rep ? 'on' : ''} href={withParams(sp, { store: r.store })}>{r.store}</Link>)}
            </div>
          </div>
          <section className="panel">
            <div className="ph"><h2>{rep.store} 요약</h2><span className="small muted">전체 {won(rep.total.amt)}원</span></div>
            <div className="rpt-grid">
              <div className="rpt-left">
                <div className="scroll">
                  <table className="rpt wide" aria-label="치킨 구분별 판매">
                    <thead><tr><th /><th>수량</th><th>비중</th><th>금액</th><th>비중</th></tr></thead>
                    <tbody>
                      {CHICKEN_KINDS.map((k) => (
                        <tr key={k}><th className={KIND_CLASS[k]}>{k}</th><td>{won(rep.kinds[k].qty)}</td><td>{pct(rep.kinds[k].qty, s.chicken.qty)}%</td><td>{won(rep.kinds[k].amt)}</td><td>{pct(rep.kinds[k].amt, s.chicken.amt)}%</td></tr>
                      ))}
                      <tr className="sum"><th>합계</th><td>{won(s.chicken.qty)}</td><td>100.0%</td><td>{won(s.chicken.amt)}</td><td>100.0%</td></tr>
                      {['사이드', '햄버거', '음료'].map((k) => <tr key={k}><th className={KIND_CLASS[k]}>{k}</th><td>-</td><td>-</td><td /><td /></tr>)}
                    </tbody>
                  </table>
                </div>
                <ShareTable label="후라이드와 양념 판매량" head="판매량" rows={[['후라이드', rep.kinds['후라이드'].qty], ['양념', s.sauced.qty]]} />
                <ShareTable label="매출 구성" rows={[['치킨', s.chicken.amt], ...otherKinds(rep).map((k) => [k, rep.kinds[k].amt, KIND_CLASS[k]])]} />
                <ShareTable label="마일드와 스파이시" rows={['마일드', '스파이시'].map((t) => [t, rep.taste[t], TASTE_CLASS[t]])} />
              </div>
              <table className="rpt sauce" aria-label="소스 선택 수">
                <thead><tr><th /><th>반반 ½</th><th>POS 횟수</th></tr></thead>
                <tbody>{rep.sauces.map((x) => <tr key={x.name}><th>{x.name}</th><td>{half(x.qty)}</td><td className="muted">{won(x.picks)}</td></tr>)}</tbody>
              </table>
            </div>
            <div className="small muted">
              두 번째 표의 양념 = 반반 + 양념 · 사이드에는 버켓·디핑소스·치킨무·배달료 포함 · 마일드/스파이시는 맛을 고른 주문만(매장 POS 주문은 맛 기록 없음) ·
              소스는 0원 선택 옵션 기준이며 「반반 ½」은 반반 치킨의 소스를 하나당 ½로, 「POS 횟수」는 POS 엑셀처럼 고른 소스마다 1회로 셉니다.
            </div>
          </section>

          {diffs[rep.store] && <ReportDiff store={rep.store} d={diffs[rep.store]} />}

          <section className="panel">
            <div className="ph"><h2>메뉴별 상세</h2><span className="small muted">{won(rows.length)}줄 · 수량 {won(rows.reduce((a, r) => a + r.qty, 0))} · {won(rows.reduce((a, r) => a + r.amt, 0))}원</span></div>
            <div className="rpt-bar">
              <div className="tabs" role="group" aria-label="구분">
                {['', ...KINDS.map(([k]) => k)].map((k) => <Link key={k} scroll={false} className={k === kind ? 'on' : ''} href={withParams(sp, { kind: k })}>{k || '전체'}</Link>)}
              </div>
              <div className="tabs" role="group" aria-label="정렬">
                {SORTS.map(([k, l]) => <Link key={k} scroll={false} className={k === sort ? 'on' : ''} href={withParams(sp, { sort: k })}>{l}</Link>)}
              </div>
            </div>
            <div className="scroll rpt-detail">
              <table>
                <thead><tr><th className="l">#</th><th className="l">메뉴명</th><th className="l">구분</th><th className="l">메뉴분류</th><th className="l">코드</th><th>단가</th><th>주문 건수</th><th>주문금액</th></tr></thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={`${r.grp}|${r.code}|${r.name}|${r.price}`}>
                      <td className="l muted">{i + 1}</td>
                      <td className="l nm"><b>{r.name || '(이름 없음)'}</b></td>
                      <td className="l"><span className={`tag ${r.taste ? TASTE_CLASS[r.taste] : KIND_CLASS[r.kind] || ''}`}>{r.kind}</span></td>
                      <td className="l muted">{r.grp}</td><td className="l muted">{r.code}</td>
                      <td>{won(r.price)}</td><td>{won(r.qty)}</td><td>{won(r.amt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </>
  );
}
