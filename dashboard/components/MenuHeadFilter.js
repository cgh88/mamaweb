'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

/** 판매 순위 표 머리글 필터: 메뉴 이름 검색 + 분류 선택. 상태는 URL(mq, mcat) */
function useGo() {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const go = (changes) => {
    const p = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(changes)) { if (v) p.set(k, v); else p.delete(k); }
    router.replace(`${path}?${p.toString()}`, { scroll: false });
  };
  return [sp, go];
}

export function MenuNameFilter() {
  const [sp, go] = useGo();
  const url = sp.get('mq') || '';
  const [v, setV] = useState(url);
  const sent = useRef(url);
  const goRef = useRef(go);
  goRef.current = go;

  // 초기화 등 밖에서 URL이 바뀌면 입력칸도 맞춤 (내가 보낸 값이면 입력 중인 글자를 덮지 않음)
  useEffect(() => {
    if (url !== sent.current) { sent.current = url; setV(url); }
  }, [url]);
  useEffect(() => {
    const next = v.trim();
    if (next === sent.current) return undefined;
    const t = setTimeout(() => { sent.current = next; goRef.current({ mq: next }); }, 350);
    return () => clearTimeout(t);
  }, [v]);

  return <input type="search" className={url ? 'thf on' : 'thf'} value={v} onChange={(e) => setV(e.target.value)} placeholder="검색" aria-label="메뉴 이름으로 필터" maxLength={40} />;
}

export function MenuCategoryFilter({ cats }) {
  const [sp, go] = useGo();
  const cat = sp.get('mcat') || '';
  return (
    <select className={cat ? 'thf on' : 'thf'} value={cat} onChange={(e) => go({ mcat: e.target.value })} aria-label="분류로 필터">
      <option value="">전체</option>
      {cats.map((c) => <option key={c} value={c}>{c}</option>)}
    </select>
  );
}
