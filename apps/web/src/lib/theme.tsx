import type { CSSProperties, ReactNode } from 'react';

/** 화면 껍데기. 디자인 가이드가 다크 모드를 쓰지 않도록 정해 밝은 화면 하나만 둔다 */
export function Root({ className = '', style, children }: { className?: string; style?: CSSProperties; children: ReactNode }) {
  return <div className={`root ${className}`} style={style}>{children}</div>;
}
