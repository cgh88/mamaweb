import { won } from '@/lib/format';
import { DIFF_REASONS, diffSteps } from '@/lib/report-diff';

const signed = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${won(Math.abs(n))}`;

/** 리포트와 매출 현황 금액이 다른 이유: 단계별 금액 + 차이 나는 주문 */
export default function ReportDiff({ store, d }) {
  const n = d.reasons.reduce((a, r) => a + r.n, 0);
  const gap = d.menu - d.gross;
  return (
    <section className="panel" id="diff">
      <div className="ph"><h2>{store} 매출 현황과 차이</h2><span className="small muted">주문 {won(d.orders)}건 중 {won(n)}건의 금액이 다름</span></div>
      <p className="diff-lead">
        {gap
          ? <>이 기간 리포트는 매출 현황의 총매출보다 <b>{won(Math.abs(gap))}원 {gap > 0 ? '많습니다' : '적습니다'}</b>.</>
          : <>이 기간 리포트 합계는 매출 현황의 <b>총매출과 같습니다</b>.</>}
        {' '}리포트는 POS 메뉴별 매출 엑셀처럼 메뉴 줄의 할인 전 정가를 더하고, 매출 현황은 주문별 결제 금액을 더합니다.
        매출 현황에서 실매출이나 순매출을 보고 있다면 할인과 부가세만큼 더 차이가 납니다.
      </p>
      <div className="diff-grid">
        <table className="rpt" aria-label="리포트 합계에서 매출 현황까지">
          <tbody>
            {diffSteps(d).map(([name, v, sum]) => <tr key={name} className={sum ? 'sum' : ''}><th>{name}</th><td>{sum ? won(v) : signed(v)}</td></tr>)}
          </tbody>
        </table>
        {n > 0 && (
          <dl className="diff-why">
            {d.reasons.map((r) => <div key={r.key}><dt>{DIFF_REASONS[r.key][0]} · {r.n}건 {signed(r.amt)}원</dt><dd>{DIFF_REASONS[r.key][1]}</dd></div>)}
          </dl>
        )}
      </div>
      {n > 0 && (
        <details className="fb">
          <summary>금액이 다른 주문 {won(n)}건 보기{n > d.list.length ? ` (차이가 큰 ${d.list.length}건)` : ''}</summary>
          <div className="scroll">
            <table>
              <thead><tr><th className="l">주문 시각</th><th className="l">구분</th><th className="l">이유</th><th className="l">메뉴</th><th>리포트</th><th>매출 현황</th><th>차이</th></tr></thead>
              <tbody>
                {d.list.map((o) => (
                  <tr key={o.inv_seq}>
                    <td className="l" style={{ whiteSpace: 'nowrap' }}>{o.order_time || o.sale_date}</td><td className="l" style={{ whiteSpace: 'nowrap' }}>{o.order_kind}</td>
                    <td className="l">{DIFF_REASONS[o.reason][0]}</td><td className="l small muted diff-items">{o.items || '메뉴 줄 없음'}</td>
                    <td>{won(o.menu_amt)}</td><td>{won(o.gross_amt)}</td><td>{signed(o.diff)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </section>
  );
}
