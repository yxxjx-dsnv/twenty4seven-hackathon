import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Moon, Sun } from 'lucide-react';

let listeners: ((d: boolean) => void)[] = [];
let dark = localStorage.getItem('t47-dark') === '1';
export function useDark(): [boolean, () => void] {
  const [d, set] = useState(dark);
  useEffect(() => { listeners.push(set); return () => { listeners = listeners.filter((l) => l !== set); }; }, []);
  return [d, () => { dark = !dark; localStorage.setItem('t47-dark', dark ? '1' : '0'); listeners.forEach((l) => l(dark)); }];
}

/** 캔버스와 같은 .root / .root.dark 껍데기 */
export function Root({ className = '', style, children }: { className?: string; style?: CSSProperties; children: ReactNode }) {
  const [d] = useDark();
  return <div className={`root${d ? ' dark' : ''} ${className}`} style={style}>{children}</div>;
}

export function ModeButton() {
  const [d, toggle] = useDark();
  return (
    <button type="button" className="btn line" aria-label={d ? '밝은 모드로 바꾸기' : '다크 모드로 바꾸기'} style={{ width: 36, padding: 0 }} onClick={toggle}>
      {d ? <Sun size={18} strokeWidth={1.5} /> : <Moon size={18} strokeWidth={1.5} />}
    </button>
  );
}
