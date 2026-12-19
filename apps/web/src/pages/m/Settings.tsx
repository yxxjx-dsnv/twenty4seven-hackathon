import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { ChevronRight } from 'lucide-react';
import { MobileShell } from '../../layouts/MobileShell';
import { useDark } from '../../lib/theme';
import { signOut, useSession } from '../../lib/session';
import { I, Switch } from './ui';

/** 등록 화면이 읽는 값: '0'이면 찍은 곳(좌표)을 저장하지 않는다 */
const LOC_KEY = 't47-save-location';

const h2 = { margin: '0 0 8px 4px', fontSize: 13, lineHeight: '18px', fontWeight: 500 } as const;
const li = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 52, padding: '8px 0' } as const;

function Sec({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} style={{ marginTop: 24 }}>
      <h2 id={id} className="muted" style={h2}>{title}</h2>
      {children}
    </section>
  );
}

export default function Settings() {
  const { profile, refresh } = useSession();
  const nav = useNavigate();
  const [dark, toggle] = useDark();
  const [loc, setLoc] = useState(localStorage.getItem(LOC_KEY) !== '0');
  const setLocation = (v: boolean) => { localStorage.setItem(LOC_KEY, v ? '1' : '0'); setLoc(v); };

  return (
    <MobileShell>
      <div style={{ padding: '44px 20px 24px' }}>
        <h1 className="ttl" style={{ margin: 0, fontSize: 24, lineHeight: '32px' }}>설정</h1>

        <section className="panel" aria-label="내 정보" style={{ marginTop: 16, padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
            <span className="ttl" style={{ fontSize: 18, lineHeight: '26px' }}>{profile?.name}</span>
            <span className="mono muted" style={{ fontSize: 13, lineHeight: '20px' }}>사번 {profile?.emp_no}</span>
          </div>
          <div style={{ marginTop: 2, fontSize: 14, lineHeight: '20px' }}>{profile?.dept}{profile?.role === 'admin' ? ', 관리자' : ''}</div>
          <hr className="hr" style={{ margin: '16px 0 12px' }} />
          <button type="button" onClick={refresh} style={{ display: 'block', border: 0, padding: 0, background: 'none', font: 'inherit', fontSize: 14, lineHeight: '20px', fontWeight: 600, color: 'var(--brand-ink)', cursor: 'pointer' }}>조직도에서 다시 불러오기</button>
        </section>

        <Sec id="s0" title="화면">
          <div className="panel" style={{ padding: 16, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <span style={{ color: 'var(--ink)' }}>화면 모드</span>
            <div className="seg" role="tablist" aria-label="화면 모드">
              <button type="button" role="tab" aria-selected={!dark} onClick={() => dark && toggle()}>라이트</button>
              <button type="button" role="tab" aria-selected={dark} onClick={() => !dark && toggle()}>다크</button>
            </div>
          </div>
        </Sec>

        <Sec id="s1" title="촬영">
          <ul className="panel" style={{ margin: 0, padding: '0 16px', listStyle: 'none' }}>
            <li style={li}>
              <span style={{ color: 'var(--ink)' }}>찍은 곳 저장</span>
              <Switch on={loc} set={setLocation} label="찍은 곳 저장" />
            </li>
          </ul>
        </Sec>

        <Sec id="s4" title="내보내기">
          <ul className="panel" style={{ margin: 0, padding: '0 16px', listStyle: 'none' }}>
            <li><Link to="/m/monthly" style={{ ...li, color: 'inherit' }}><span style={{ color: 'var(--ink)' }}>ERP 입력 양식</span><span className="muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: 14, lineHeight: '20px', whiteSpace: 'nowrap' }}>모바일앱입력목록<ChevronRight {...I} /></span></Link></li>
          </ul>
        </Sec>

        <Sec id="s5" title="기타">
          <ul className="panel" style={{ margin: 0, padding: '0 16px', listStyle: 'none' }}>
            <li><Link to="/m/install" style={{ ...li, borderBottom: '1px solid var(--line08)', color: 'inherit' }}><span style={{ color: 'var(--ink)' }}>홈 화면에 추가</span><span className="muted" style={{ display: 'inline-flex' }}><ChevronRight {...I} /></span></Link></li>
            <li><Link to="/m/welcome" style={{ ...li, borderBottom: '1px solid var(--line08)', color: 'inherit' }}><span style={{ color: 'var(--ink)' }}>앱 사용법 다시 보기</span><span className="muted" style={{ display: 'inline-flex' }}><ChevronRight {...I} /></span></Link></li>
            <li style={{ ...li, borderBottom: '1px solid var(--line08)' }}><span style={{ color: 'var(--ink)' }}>앱 버전</span><span className="mono muted" style={{ fontSize: 13, lineHeight: '20px' }}>1.0.0</span></li>
            <li><button type="button" onClick={async () => { await signOut(); nav('/m/login', { replace: true }); }} style={{ display: 'flex', alignItems: 'center', width: '100%', minHeight: 52, padding: '8px 0', border: 0, background: 'none', font: 'inherit', color: 'var(--danger-ink)', cursor: 'pointer' }}>로그아웃</button></li>
          </ul>
        </Sec>
      </div>
    </MobileShell>
  );
}
