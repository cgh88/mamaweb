'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { PERIODS } from '@/lib/period';
import AmountSwitch from './AmountSwitch';
import { AMOUNTS } from '@/lib/amount';

/**
 * 기간·매장·비교 기준 필터. 상태는 URL 쿼리에 저장 (링크 공유·새로고침 시 유지)
 *  amount: 매출 금액 기준 키(있으면 순매출·실매출·총매출 토글 표시)
 *  periods: 보여줄 기간 키 목록 / cmp: 비교 기준 토글 / stores: [{store_name, open}] / selects: 추가 드롭다운
 */
export default function FilterBar({ periodKey, from, to, periods, cmp, stores, selects = [], extra, amount }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const [custom, setCustom] = useState(periodKey === 'custom');
  const [range, setRange] = useState({ from, to });
  const [open, setOpen] = useState(false); // 모바일: 기본 접힘, 요약 줄을 눌러 펼침

  const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`;
  const periodLabel = periodKey === 'custom' ? '직접 선택' : PERIODS.find((x) => x.key === periodKey)?.label;
  const store = sp.get('store');
  const summary = [
    `${periodLabel ? `${periodLabel} ` : ''}${from === to ? md(from) : `${md(from)}~${md(to)}`}`,
    stores ? (store === 'all' ? '폐점 포함 전체' : store || '운영 매장 전체') : null,
    ...selects.map((s) => s.options.find(([v]) => v === (sp.get(s.name) || ''))?.[1]).filter((v) => v && !/^전체/.test(v)),
    amount ? AMOUNTS[amount]?.label : null,
    cmp === 'yoy' ? '전년 대비' : null,
  ].filter(Boolean);

  const go = (changes) => {
    const p = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(changes)) {
      if (v === undefined || v === null || v === '') p.delete(k);
      else p.set(k, v);
    }
    router.push(`${path}?${p.toString()}`, { scroll: false });
  };

  return (
    <div className={open ? 'bar open' : 'bar'}>
      <button type="button" className="bar-toggle" aria-expanded={open} aria-controls="filter-body" onClick={() => setOpen(!open)}>
        <span className="bar-sum">{summary.join(' · ')}</span>
        <span className="bar-act">{open ? '접기 ▲' : '조회 조건 ▼'}</span>
      </button>
      <div className="bar-body" id="filter-body">
      <div className="seg" role="group" aria-label="기간">
        {PERIODS.filter((x) => periods.includes(x.key)).map((x) => (
          <button key={x.key} type="button" className={periodKey === x.key && !custom ? 'on' : ''}
            onClick={() => { setCustom(false); go({ period: x.key, from: '', to: '' }); }}>
            {x.label}
          </button>
        ))}
        <button type="button" className={custom ? 'on' : ''} onClick={() => setCustom(true)}>직접 선택</button>
      </div>
      {custom && (
        <form className="field" onSubmit={(e) => { e.preventDefault(); go({ period: 'custom', from: range.from, to: range.to }); }}>
          <input type="date" aria-label="시작일" value={range.from} max={to} onChange={(e) => setRange({ ...range, from: e.target.value })} />
          ~
          <input type="date" aria-label="종료일" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} />
          <button className="btn small" type="submit">적용</button>
        </form>
      )}
      {stores && (
        <label className="field">매장
          <select value={sp.get('store') || ''} onChange={(e) => go({ store: e.target.value })}>
            <option value="">운영 매장 전체</option>
            {stores.map((s) => (
              <option key={s.store_name} value={s.store_name}>{s.store_name}{s.open ? '' : ' (폐점)'}</option>
            ))}
            <option value="all">폐점 매장 포함 전체</option>
          </select>
        </label>
      )}
      {selects.map((s) => (
        <label key={s.name} className="field">{s.label}
          <select value={sp.get(s.name) || ''} onChange={(e) => go({ [s.name]: e.target.value })}>
            {s.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      ))}
      {amount && <AmountSwitch value={amount} className={cmp ? '' : 'push'} />}
      {cmp && (
        <div className={amount ? 'seg' : 'seg push'} role="group" aria-label="비교 기준">
          <button type="button" className={cmp !== 'yoy' ? 'on' : ''} onClick={() => go({ cmp: '' })}>전월·직전 기간 대비</button>
          <button type="button" className={cmp === 'yoy' ? 'on' : ''} onClick={() => go({ cmp: 'yoy' })}>전년 동기 · 동일 매장</button>
        </div>
      )}
      {extra && <span className="small muted push">{extra}</span>}
      </div>
    </div>
  );
}
