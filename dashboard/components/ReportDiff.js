import Link from 'next/link';
import { won } from '@/lib/format';
import { DIFF_REASONS, diffSteps } from '@/lib/report-diff';

const signed = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${won(Math.abs(n))}`;
const orderHref = (store, o) => `/orders?${new URLSearchParams({ period: 'custom', from: o.sale_date, to: o.sale_date, store, q: o.inv_seq })}`;

/** 차이 이유 하나: 설명 + 해당 주문 (주문번호를 누르면 주문 리포트에서 그 주문만) */
function Reason({ store, r, list }) {
  const table = (
    <div className="scroll">
      <table>
        <thead><tr><th className="l">영업일</th><th className="l">주문 시각</th><th className="l">주문번호</th><th className="l">POS</th><th className="l">구분</th><th className="l">메뉴</th><th>리포트</th><th>매출 현황</th><th>차이</th></tr></thead>
        <tbody>
          {list.map((o) => (
            <tr key={o.inv_seq}>
              <td className="l nw">{o.sale_date}</td><td className="l nw">{o.order_time || '-'}</td>
              <td className="l nw"><Link href={orderHref(store, o)}>{o.inv_seq}</Link></td>
              <td className="l">{o.pos_no || '-'}</td><td className="l nw">{o.order_kind}</td>
              <td className="l small muted diff-items">{o.items || '메뉴 줄 없음'}</td>
              <td>{won(o.menu_amt)}</td><td>{won(o.gross_amt)}</td><td>{signed(o.diff)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  return (
    <div className="diff-why">
      <h3>{DIFF_REASONS[r.key][0]} · {won(r.n)}건 {signed(r.amt)}원</h3>
      <p>{DIFF_REASONS[r.key][1]}</p>
      {r.n <= 10 ? table : (
        <details className="fb">
          <summary>주문 {won(r.n)}건 보기{r.n > list.length ? ` (차이가 큰 ${list.length}건)` : ''}</summary>
          {table}
        </details>
      )}
    </div>
  );
}

/** 리포트와 매출 현황 금액이 다른 이유: 단계별 금액 + 이유마다 해당 주문 */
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
      <table className="rpt" aria-label="리포트 합계에서 매출 현황까지">
        <tbody>
          {diffSteps(d).map(([name, v, sum]) => <tr key={name} className={sum ? 'sum' : ''}><th>{name}</th><td>{sum ? won(v) : signed(v)}</td></tr>)}
        </tbody>
      </table>
      {d.reasons.map((r) => <Reason key={r.key} store={store} r={r} list={d.list.filter((o) => o.reason === r.key)} />)}
      {n > 0 && (
        <div className="small muted">
          주문번호를 누르면 주문 리포트에서 그 주문을 볼 수 있습니다. 여기 주문번호는 POS 번호라 배달앱 정산 내역의 번호와 다를 수 있으니, 정산 내역에서는 주문 시각·메뉴·금액으로 찾으세요.
          자정 이후 주문은 영업일이 전날로 잡힐 수 있습니다.
        </div>
      )}
    </section>
  );
}
