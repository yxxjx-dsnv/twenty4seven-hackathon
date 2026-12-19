import { useState, type ReactNode } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { handFile } from '../../lib/handoff';
import { Camera, ChevronRight, FileClock, Image, Receipt, Repeat, Search, TriangleAlert, X, FileSpreadsheet } from 'lucide-react';
import { MobileShell } from '../../layouts/MobileShell';
import { won } from '../../lib/fmt';
import { useSession } from '../../lib/session';
import { I, localDay, monthRange, nextPayment, status, sum, useLoad, useMine, whenLabel } from './ui';

/** 누르면 바로 카메라(camera) 또는 사진 앱(album)이 열리고, 고른 사진으로 등록 화면에 들어간다 */
function Pick({ camera, className, label, children }: { camera?: boolean; className?: string; label?: string; children: ReactNode }) {
  const nav = useNavigate();
  return (
    <label className={className} aria-label={label} style={{ cursor: 'pointer' }}>
      {children}
      <input type="file" accept="image/*" capture={camera ? 'environment' : undefined} hidden
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { handFile(f); nav('/m/new'); } }} />
    </label>
  );
}

/** 카드 한 줄: 동그라미 아이콘, 큰 숫자, 작은 설명, 오른쪽 회색 버튼 */
function Row({ icon, big, sub, to, action }: { icon: ReactNode; big: ReactNode; sub: ReactNode; to: string; action: string }) {
  return (
    <Link to={to} className="t-row">
      <span className="t-ic">{icon}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span className="t-big">{big}</span>
        <span className="t-sub">{sub}</span>
      </span>
      <span className="t-btn">{action}</span>
    </Link>
  );
}

export default function Home() {
  const { session } = useSession();
  const [rows] = useMine();
  const [next] = useLoad(() => (session ? nextPayment(session.user.id) : Promise.resolve(null)), [session?.user.id]);
  const [hide, setHide] = useState(false);

  if (localStorage.getItem('t47-onboard') === 'pending') return <Navigate to="/m/welcome" replace />;

  const t = localDay(), ym = t.slice(0, 7);
  const { last, m } = monthRange(ym);
  const dday = last - Number(t.slice(8));
  const all = rows ?? [];
  const cur = all.filter((r) => r.used_at.startsWith(ym));
  const amount = sum(cur, 'amount'), expense = sum(cur, 'expense_amount');
  const waiting = all.filter((r) => r.review_status === '대기').length;
  const rejected = all.filter((r) => r.review_status === '반려');
  const flagged = all.filter((r) => r.review_status === '대기' && r.ai_checks?.length);

  const notice = rejected.length
    ? { tone: 's-bad', title: `반려된 영수증이 ${rejected.length}건 있어요`, sub: rejected[0].review_note || '사유를 보고 고쳐 주세요', to: `/m/r/${rejected[0].id}`, action: '보기' }
    : flagged.length
      ? { tone: 's-warn', title: `다시 볼 영수증이 ${flagged.length}건 있어요`, sub: flagged[0].ai_checks![0], to: `/m/r/${flagged[0].id}`, action: '보기' }
      : null;

  return (
    <MobileShell>
      <div className="t-page">
        <header className="t-head">
          <Link to="/m" className="brand" style={{ gap: 8, fontSize: 18, lineHeight: '26px' }}>
            <span className="logo" role="img" aria-label="enscape" style={{ width: 112, height: 16 }} />
            영수증
          </Link>
          <span style={{ flex: 1 }} />
          <Link to="/m/history" className="t-hbtn" aria-label="기록 검색"><Search size={22} strokeWidth={1.5} /></Link>
          <Pick camera className="t-hbtn" label="영수증 찍기"><Camera size={22} strokeWidth={1.5} /></Pick>
        </header>

        {notice && !hide && (
          <section className="t-card" style={{ position: 'relative' }}>
            <Row icon={<TriangleAlert {...I} className={notice.tone} />} big={<span style={{ fontSize: 18, lineHeight: '26px' }}>{notice.title}</span>} sub={notice.sub} to={notice.to} action={notice.action} />
            <button type="button" className="t-x" aria-label="닫기" onClick={() => setHide(true)}><X size={16} strokeWidth={1.5} /></button>
          </section>
        )}

        <section className="t-card" aria-label={`${m}월 요약`}>
          <Row icon={<Receipt {...I} />} big={rows ? `${won(expense)}원` : ''} sub={`${m}월 비용처리 금액`} to="/m/spend" action="내역" />
          <Row icon={<FileClock {...I} />} big={rows ? `${waiting}건` : ''} sub="재무팀 확인 기다리는 영수증" to="/m/history" action="기록" />
          <Row
            icon={<Repeat {...I} />}
            big={next ? `${won(next.amount)}원` : '없음'}
            sub={next ? `${whenLabel(next.date)} ${next.name} 결제 예정` : '다가오는 구독 결제'}
            to="/m/subs"
            action="구독"
          />
          <nav className="t-links" aria-label="바로 가기">
            <Link to="/m/history">기록</Link><i />
            <Link to="/m/spend">지출</Link><i />
            <Link to="/m/memory">추억</Link>
            <span style={{ flex: 1 }} />
            <Link to="/m/history">모두 보기</Link>
          </nav>
        </section>

        <section className="t-card">
          <Link to="/m/spend" className="t-row">
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className="t-big" style={{ fontSize: 22, lineHeight: '30px' }}>{rows ? `${won(amount)}원` : ''}</span>
              <span className="t-sub">{m}월에 결제한 돈</span>
            </span>
            <span className="t-btn">내역</span>
          </Link>
        </section>

        <section className="t-card">
          <Link to="/m/monthly" className="t-row">
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className="t-big" style={{ fontSize: 18, lineHeight: '26px' }}>{m}월 정리</span>
              <span className="t-sub">마감까지 {dday}일</span>
            </span>
            <span className="t-btn">엑셀</span>
          </Link>
          <nav className="t-links t-links-3" aria-label="영수증 올리기">
            <Pick camera><Camera {...I} />찍기</Pick><i />
            <Pick><Image {...I} />앨범</Pick><i />
            <Link to="/m/monthly"><FileSpreadsheet {...I} />내보내기</Link>
          </nav>
        </section>

        <section className="t-card" aria-labelledby="recent">
          <Link to="/m/history" className="t-title">
            <h2 id="recent">최근 등록</h2>
            <ChevronRight {...I} />
          </Link>
          <ul style={{ listStyle: 'none', margin: 0, padding: '0 0 8px' }}>
            {all.slice(0, 3).map((r) => {
              const s = status(r);
              return (
                <li key={r.id}>
                  <Link to={`/m/r/${r.id}`} className="t-row" style={{ minHeight: 64 }}>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span className="t-name">{r.merchant_name_ko || r.merchant}</span>
                      <span className="t-sub">{r.used_at.slice(5).replace('-', '.')} {r.sub_account || r.account || ''}</span>
                    </span>
                    <span style={{ flex: 'none', textAlign: 'right' }}>
                      <span className="t-name">{won(r.expense_amount)}원</span>
                      <span className={`t-sub ${s.cls}`}>{s.label}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
            {rows && !all.length && <li className="muted" style={{ padding: '16px 20px 8px', fontSize: 14 }}>아직 등록한 영수증이 없어요</li>}
          </ul>
        </section>
      </div>
    </MobileShell>
  );
}
