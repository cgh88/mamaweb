'use client';

import { useLayoutEffect, useRef } from 'react';

/** 가로 스크롤 영역을 처음에 오른쪽 끝(최근 날짜)으로 맞춤 — 모바일에서 그래프가 화면보다 넓을 때. dep가 바뀌면 다시 맞춤 */
export default function ScrollEnd({ children, dep, className = 'scroll' }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [dep]);
  return <div ref={ref} className={className}>{children}</div>;
}
