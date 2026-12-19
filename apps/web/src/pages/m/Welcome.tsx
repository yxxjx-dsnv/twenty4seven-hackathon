import { useRef, useState, type ReactNode, type PointerEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { Camera, ChevronRight, FileSpreadsheet, MapPin, Search } from 'lucide-react';
import { MobileShell } from '../../layouts/MobileShell';
import { I } from './ui';

const KEY = 't47-onboard';
const finish = () => localStorage.setItem(KEY, 'done');

/* 앱 화면 조각을 그대로 쓴 작은 모형 */
const Frame = ({ children, pad = 16 }: { children: ReactNode; pad?: number }) => (
  <div className="panel" aria-hidden style={{ height: 320, padding: pad, overflow: 'hidden', pointerEvents: 'none', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>{children}</div>
);
const Field = ({ label, children, hl }: { label: string; children: ReactNode; hl?: boolean }) => (
  <div style={{ marginTop: 12 }}>
    <span className="lbl" style={{ fontSize: 14, lineHeight: '20px' }}>{label}</span>
    <div className="inp" style={{ marginTop: 6, height: 40, fontSize: 15, ...(hl ? { borderColor: 'var(--accent)' } : null) }}>{children}</div>
  </div>
);

const SHOT = (
  <Frame pad={0}>
    <div style={{ position: 'relative', flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--nav)' }}>
      <div className="rcpt-wrap" style={{ width: 168, transform: 'rotate(-2deg)' }}>
        <div className="rcpt" style={{ fontSize: 11, lineHeight: '16px' }}>
          <div className="rc" style={{ fontWeight: 700 }}>한솥도시락 판교점</div>
          <div className="rc">2026-12-18 12:41</div>
          <div style={{ margin: '6px 0', borderTop: '1px dashed #1F232866' }} />
          <div className="rr"><span>치킨마요</span><span>4,800</span></div>
          <div className="rr"><span>돈까스도련님</span><span>5,000</span></div>
          <div style={{ margin: '6px 0', borderTop: '1px dashed #1F232866' }} />
          <div className="rr" style={{ fontWeight: 700 }}><span>합계</span><span>9,800</span></div>
        </div>
      </div>
      {[[0, 0], [1, 0], [0, 1], [1, 1]].map(([r, b]) => (
        <span key={`${r}${b}`} style={{ position: 'absolute', width: 28, height: 28, [r ? 'right' : 'left']: 40, [b ? 'bottom' : 'top']: 28, borderColor: '#FFFFFF', borderStyle: 'solid', borderWidth: `${b ? 0 : 3}px ${r ? 3 : 0}px ${b ? 3 : 0}px ${r ? 0 : 3}px` }} />
      ))}
    </div>
    <div style={{ flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', height: 76, background: 'var(--nav)' }}>
      <span style={{ width: 52, height: 52, borderRadius: '50%', boxShadow: '0 0 0 3px #FFFFFF', background: 'rgba(255,255,255,.9)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0B1F4D' }}><Camera {...I} /></span>
    </div>
  </Frame>
);

const CONFIRM = (
  <Frame>
    <Field label="가게">한솥도시락 판교점</Field>
    <Field label="날짜"><span className="mono">2026-12-18</span></Field>
    <Field label="총 결제금액" hl><span style={{ flex: 1, textAlign: 'right', fontWeight: 600 }}>9,800</span><span className="muted">원</span></Field>
    <div className="btn btn-m pri" style={{ marginTop: 20, height: 44 }}>확인</div>
  </Frame>
);

const INFO = (
  <Frame>
    <span className="lbl" style={{ fontSize: 14, lineHeight: '20px' }}>동반 인원 <span className="muted" style={{ fontWeight: 400 }}>2명</span></span>
    <div style={{ marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      <span className="chip" style={{ padding: '0 8px' }}>이예시<span className="muted">나</span></span>
      <span className="chip" style={{ padding: '0 8px' }}>김가상<span className="muted">재무회계팀</span></span>
    </div>
    <Field label="사용 목적"><span className="muted">여비교통비</span><span style={{ flex: 1 }}>국내식비</span><span className="muted" style={{ display: 'inline-flex' }}><ChevronRight {...I} /></span></Field>
    <Field label="프로젝트"><span className="muted mono">P-2412</span><span style={{ flex: 1 }}>판교 검사장비</span><span className="muted" style={{ display: 'inline-flex' }}><ChevronRight {...I} /></span></Field>
  </Frame>
);

const recRow = (name: string, where: string, amt: string, last?: boolean) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: last ? 0 : '1px solid var(--line08)' }}>
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ color: 'var(--ink)', fontSize: 15 }}>{name}</div>
      <div className="muted" style={{ display: 'flex', alignItems: 'center', gap: 2, fontSize: 13, lineHeight: '18px' }}><MapPin size={12} strokeWidth={1.5} />{where}</div>
    </div>
    <span className="mono" style={{ color: 'var(--ink)', fontSize: 14 }}>{amt}</span>
  </div>
);

const RECORDS = (
  <Frame>
    <div className="seg" style={{ alignSelf: 'flex-start' }}><button type="button" aria-selected>목록</button><button type="button">지도</button></div>
    <div className="inp" style={{ marginTop: 12, height: 40, fontSize: 15 }}><span className="muted" style={{ display: 'inline-flex' }}><Search {...I} /></span><span className="muted">가게, 지역, 주소</span></div>
    <div style={{ marginTop: 4 }}>
      {recRow('한솥도시락 판교점', '성남 분당구', '9,800')}
      {recRow('KTX 서울', '서울 용산구', '59,800', true)}
    </div>
    <div className="btn line" style={{ marginTop: 12, height: 44 }}><FileSpreadsheet {...I} />12월 엑셀 내보내기</div>
  </Frame>
);

const HOME = (
  <Frame>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '16px 12px', justifyItems: 'center' }}>
      {Array.from({ length: 8 }, (_, i) => i === 5
        ? <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}><img src="/apple-touch-icon.png" alt="" width={52} height={52} style={{ display: 'block', borderRadius: 12, boxShadow: '0 0 0 3px var(--accent)' }} /><span style={{ fontSize: 12, lineHeight: '16px', color: 'var(--ink)' }}>영수증</span></div>
        : <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}><span style={{ width: 52, height: 52, borderRadius: 12, background: 'var(--fill08)' }} /><span style={{ width: 32, height: 8, borderRadius: 4, marginTop: 4, background: 'var(--fill08)' }} /></div>)}
    </div>
  </Frame>
);

const STEPS: { title: string; body: string; mock: ReactNode }[] = [
  { title: '영수증 찍기', body: '홈에서 영수증을 찍으면 AI가 가게, 날짜, 금액을 읽습니다.', mock: SHOT },
  { title: '확인을 눌러야 저장', body: 'AI가 채운 칸을 보고 맞으면 [확인]을 누릅니다. 누르기 전에는 아무것도 저장되지 않습니다.', mock: CONFIRM },
  { title: '사용 정보 고르기', body: '사용 목적, 동반 인원, 프로젝트를 고릅니다. 인원을 넣으면 1인당 금액이 나옵니다.', mock: INFO },
  { title: '기록과 월말 정산', body: '기록에서 가게나 지역으로 찾고 지도로 봅니다. 월말에는 모바일앱입력목록 엑셀로 내보냅니다.', mock: RECORDS },
  { title: '홈 화면에 추가', body: '홈 화면에 아이콘을 두면 앱처럼 바로 열립니다.', mock: HOME },
];

export default function Welcome() {
  const nav = useNavigate();
  const [i, setI] = useState(0);
  const [dx, setDx] = useState(0);
  const start = useRef<number | null>(null);
  const last = i === STEPS.length - 1;

  const go = (n: number) => setI(Math.max(0, Math.min(STEPS.length - 1, n)));
  const done = () => { finish(); nav('/m', { replace: true }); };

  const down = (e: PointerEvent) => { start.current = e.clientX; };
  const move = (e: PointerEvent) => { if (start.current != null) setDx(e.clientX - start.current); };
  const up = () => {
    if (start.current == null) return;
    if (dx < -50) go(i + 1); else if (dx > 50) go(i - 1);
    start.current = null; setDx(0);
  };

  return (
    <MobileShell tab={false}>
      <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh', padding: '44px 0 24px' }}>
        <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 56, padding: '0 20px' }}>
          <span className="mono muted" style={{ fontSize: 14 }}>{i + 1} / {STEPS.length}</span>
          {!last && <button type="button" onClick={done} style={{ border: 0, padding: '8px 0', background: 'none', font: 'inherit', fontSize: 15, color: 'var(--ink-3)', cursor: 'pointer' }}>건너뛰기</button>}
        </header>

        <div onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={up}
          style={{ overflow: 'hidden', touchAction: 'pan-y', userSelect: 'none', marginTop: 8 }}>
          <div style={{ display: 'flex', transform: `translateX(calc(${-i * 100}% + ${dx}px))`, transition: start.current == null ? 'transform .3s cubic-bezier(.2,.8,.2,1)' : 'none' }}>
            {STEPS.map((s, n) => (
              <section key={n} aria-hidden={n !== i} style={{ flex: '0 0 100%', padding: '0 20px' }}>
                {s.mock}
                <h1 className="ttl" style={{ margin: '28px 0 0', fontSize: 22, lineHeight: '30px' }}>{s.title}</h1>
                <p style={{ margin: '8px 0 0', fontSize: 16, lineHeight: '24px', color: 'var(--ink-2)', wordBreak: 'keep-all' }}>{s.body}</p>
              </section>
            ))}
          </div>
        </div>

        <div role="tablist" aria-label="단계" style={{ display: 'flex', justifyContent: 'center', gap: 4, marginTop: 'auto', paddingTop: 24 }}>
          {STEPS.map((s, n) => (
            <button key={n} type="button" role="tab" aria-selected={n === i} aria-label={s.title} onClick={() => go(n)}
              style={{ width: 24, height: 24, padding: 0, border: 0, background: 'none', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: n === i ? 'var(--brand)' : 'var(--line24)', transition: 'background-color .2s' }} />
            </button>
          ))}
        </div>

        <div style={{ padding: '16px 20px 0', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {last ? (
            <>
              <button type="button" className="btn btn-m pri" onClick={done}>시작하기</button>
              <Link to="/m/install" onClick={finish} className="btn btn-m line">홈 화면에 추가하는 방법</Link>
            </>
          ) : (
            <button type="button" className="btn btn-m pri" onClick={() => go(i + 1)}>다음</button>
          )}
        </div>
      </div>
    </MobileShell>
  );
}
