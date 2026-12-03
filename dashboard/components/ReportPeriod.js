'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';

const UNITS = [['day', '일간'], ['week', '주간'], ['month', '월간']];

/** 리포트 조회 기간: 일간·주간·월간 + 이전/다음 + 날짜(월) 선택. 상태는 URL(?u=단위&d=기간에 속한 날짜) */
export default function ReportPeriod({ period, months, first, yesterday }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const { unit, from, to, prev, next } = period;
  const go = (changes) => {
    const p = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(changes)) { if (v) p.set(k, v); else p.delete(k); }
    router.push(`${path}?${p.toString()}`, { scroll: false });
  };
  const name = { day: '날', week: '주', month: '달' }[unit];
  return (
    <div className="rpt-period">
      <div className="seg" role="group" aria-label="조회 단위">
        {/* 날짜를 고른 상태면 보던 기간의 마지막 날을 기준으로, 아니면 그 단위의 최근 기간으로 */}
        {UNITS.map(([k, l]) => (
          <button key={k} type="button" className={k === unit ? 'on' : ''} aria-pressed={k === unit}
            onClick={() => k !== unit && go({ u: k, d: sp.get('d') ? to : '' })}>{l}</button>
        ))}
      </div>
      <div className="month-pick" role="group" aria-label="조회 기간">
        <button type="button" className="btn" disabled={!prev || prev < first} onClick={() => go({ u: unit, d: prev })} aria-label={`이전 ${name}`}>‹</button>
        {unit === 'month' ? (
          <select value={from.slice(0, 7)} onChange={(e) => go({ u: unit, d: `${e.target.value}-01` })} aria-label="월 선택">
            {months.map((m) => <option key={m} value={m}>{m.slice(0, 4)}년 {+m.slice(5)}월</option>)}
          </select>
        ) : (
          <input type="date" key={from} defaultValue={from} min={first} max={yesterday} aria-label={unit === 'week' ? '조회할 주에 속한 날짜' : '조회할 날짜'}
            onChange={(e) => { const v = e.target.value; if (v && v >= first && v <= yesterday) go({ u: unit, d: v }); }} />
        )}
        <button type="button" className="btn" disabled={!next} onClick={() => go({ u: unit, d: next })} aria-label={`다음 ${name}`}>›</button>
      </div>
    </div>
  );
}
