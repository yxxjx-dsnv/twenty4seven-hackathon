import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { ChevronLeft, Copy, EllipsisVertical, Share, SquarePlus, Bookmark, Download } from 'lucide-react';
import { MobileShell } from '../../layouts/MobileShell';
import { I } from './ui';

type BIP = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
declare global { interface Window { __bip?: BIP } }

const ua = navigator.userAgent;
const IOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

const appIcon = (s: number) => <img src="/apple-touch-icon.png" alt="" width={s} height={s} style={{ display: 'block', borderRadius: s * 0.22 }} />;

/* 단계 그림: 실제 화면 대신 그린 모형 */
const Mock = ({ children }: { children: ReactNode }) => (
  <div aria-hidden style={{ marginTop: 12, padding: 12, borderRadius: 12, background: 'var(--surface-2)', boxShadow: 'inset 0 0 0 1px var(--line08)', fontSize: 14, lineHeight: '20px', color: 'var(--ink)' }}>{children}</div>
);
const hit = { boxShadow: 'inset 0 0 0 2px var(--accent)', borderRadius: 8, color: 'var(--brand-ink)' } as const;
const row = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, height: 40, padding: '0 10px' } as const;
const icoBtn = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 36, height: 36 } as const;

function Step({ n, title, children }: { n: number; title: ReactNode; children: ReactNode }) {
  return (
    <li style={{ marginTop: 16 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'baseline' }}>
        <span className="mono" style={{ flex: 'none', fontWeight: 600, color: 'var(--brand-ink)' }}>{n}</span>
        <span style={{ color: 'var(--ink)', fontWeight: 500 }}>{title}</span>
      </div>
      {children}
    </li>
  );
}

function Ios() {
  return (
    <ol style={{ margin: 0, padding: 0, listStyle: 'none' }}>
      <Step n={1} title="Safari 아래쪽 공유 버튼을 누릅니다">
        <Mock>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 36, borderRadius: 10, background: 'var(--fill08)', color: 'var(--ink-3)', fontSize: 13 }}>{location.host}</div>
          <div style={{ display: 'flex', justifyContent: 'space-around', alignItems: 'center', marginTop: 8, color: 'var(--ink-3)' }}>
            <span style={icoBtn}><ChevronLeft {...I} /></span>
            <span style={{ ...icoBtn, ...hit }}><Share {...I} /></span>
            <span style={icoBtn}><Bookmark {...I} /></span>
          </div>
        </Mock>
        <p className="muted" style={{ margin: '8px 0 0', fontSize: 13, lineHeight: '18px' }}>공유 버튼이 안 보이면 주소창 옆 더보기 버튼을 먼저 누릅니다.</p>
      </Step>
      <Step n={2} title={<>목록을 내려 <b>홈 화면에 추가</b>를 누릅니다</>}>
        <Mock>
          <div style={{ ...row, color: 'var(--ink-3)' }}><span>복사</span><Copy {...I} /></div>
          <div style={{ ...row, ...hit, fontWeight: 600 }}><span>홈 화면에 추가</span><SquarePlus {...I} /></div>
          <div style={{ ...row, color: 'var(--ink-3)' }}><span>책갈피 추가</span><Bookmark {...I} /></div>
        </Mock>
      </Step>
      <Step n={3} title={<>오른쪽 위 <b>추가</b>를 누릅니다</>}>
        <Mock>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 36 }}>
            <span className="muted">취소</span>
            <span style={{ fontWeight: 600 }}>홈 화면에 추가</span>
            <span style={{ ...hit, padding: '4px 8px', fontWeight: 600 }}>추가</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 8, padding: 10, borderRadius: 10, background: 'var(--fill08)' }}>
            {appIcon(40)}<span>영수증</span>
          </div>
        </Mock>
      </Step>
    </ol>
  );
}

function Android() {
  return (
    <ol style={{ margin: 0, padding: 0, listStyle: 'none' }}>
      <Step n={1} title="Chrome 오른쪽 위 메뉴를 누릅니다">
        <Mock>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ flex: 1, display: 'flex', alignItems: 'center', height: 36, padding: '0 12px', borderRadius: 10, background: 'var(--fill08)', color: 'var(--ink-3)', fontSize: 13 }}>{location.host}</div>
            <span style={{ ...icoBtn, ...hit }}><EllipsisVertical {...I} /></span>
          </div>
        </Mock>
      </Step>
      <Step n={2} title={<><b>홈 화면에 추가</b> 또는 <b>앱 설치</b>를 누릅니다</>}>
        <Mock>
          <div style={{ ...row, color: 'var(--ink-3)' }}><span>새 탭</span></div>
          <div style={{ ...row, ...hit, fontWeight: 600 }}><span>홈 화면에 추가</span><Download {...I} /></div>
          <div style={{ ...row, color: 'var(--ink-3)' }}><span>공유</span></div>
        </Mock>
      </Step>
      <Step n={3} title={<><b>설치</b>를 누릅니다</>}>
        <Mock>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {appIcon(40)}
            <span style={{ flex: 1 }}>enscape 영수증</span>
            <span style={{ ...hit, padding: '4px 10px', fontWeight: 600 }}>설치</span>
          </div>
        </Mock>
      </Step>
    </ol>
  );
}

export default function Install() {
  const [ios, setIos] = useState(IOS);
  const [bip, setBip] = useState<BIP | undefined>(window.__bip);
  const [done, setDone] = useState(standalone);

  useEffect(() => {
    const onBip = (e: Event) => { e.preventDefault(); window.__bip = e as BIP; setBip(e as BIP); };
    const onInstalled = () => { window.__bip = undefined; setBip(undefined); setDone(true); };
    addEventListener('beforeinstallprompt', onBip);
    addEventListener('appinstalled', onInstalled);
    return () => { removeEventListener('beforeinstallprompt', onBip); removeEventListener('appinstalled', onInstalled); };
  }, []);

  async function install() {
    if (!bip) return;
    await bip.prompt();
    const { outcome } = await bip.userChoice;
    window.__bip = undefined; setBip(undefined);
    if (outcome === 'accepted') setDone(true);
  }

  return (
    <MobileShell tab={false}>
      <div style={{ padding: '44px 20px 32px' }}>
        <header style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', height: 56 }}>
          <Link to="/m/settings" aria-label="뒤로" style={{ justifySelf: 'start', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 40, height: 40, marginLeft: -11, color: 'var(--ink)' }}><ChevronLeft {...I} /></Link>
          <h1 className="ttl" style={{ margin: 0, fontSize: 16, lineHeight: '24px' }}>홈 화면에 추가</h1>
          <span />
        </header>

        <section className="panel" style={{ marginTop: 16, padding: 20, display: 'flex', alignItems: 'center', gap: 16 }}>
          {appIcon(56)}
          <div style={{ minWidth: 0 }}>
            <div className="ttl" style={{ fontSize: 16, lineHeight: '24px' }}>영수증</div>
            <div className="muted" style={{ marginTop: 2, fontSize: 14, lineHeight: '20px' }}>{done ? '홈 화면에 설치되어 있습니다' : '홈 화면 아이콘으로 바로 엽니다'}</div>
          </div>
        </section>

        {!done && (
          <>
            {!ios && bip && <button type="button" className="btn btn-m pri" onClick={install} style={{ marginTop: 16 }}>설치</button>}

            <div className="seg" role="tablist" aria-label="기기" style={{ marginTop: 24 }}>
              <button type="button" role="tab" aria-selected={ios} onClick={() => setIos(true)}>iPhone</button>
              <button type="button" role="tab" aria-selected={!ios} onClick={() => setIos(false)}>Android</button>
            </div>

            <section className="panel" style={{ marginTop: 12, padding: '4px 16px 16px' }}>
              {ios ? <Ios /> : <Android />}
            </section>
          </>
        )}
      </div>
    </MobileShell>
  );
}
