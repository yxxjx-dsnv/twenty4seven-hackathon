import { Link } from 'react-router';
import { Camera, Check, ChevronRight, Image, Repeat, TrendingDown, TrendingUp } from 'lucide-react';
import { MobileShell } from '../../layouts/MobileShell';
import { useSession } from '../../lib/session';
import { won } from '../../lib/fmt';
import { I, RecRow, localDay, monthRange, nextPayment, shiftMonth, sum, useLoad, useMine, whenLabel } from './ui';

export default function Home() {
  const { session, profile } = useSession();
  const [rows] = useMine();
  const [next] = useLoad(() => (session ? nextPayment(session.user.id) : Promise.resolve(null)), [session?.user.id]);

  const t = localDay(), ym = t.slice(0, 7), dd = t.slice(8);
  const { last, m } = monthRange(ym);
  const prevYm = shiftMonth(ym, -1);
  const all = rows ?? [];
  const cur = all.filter((r) => r.used_at.startsWith(ym));
  const prev = all.filter((r) => r.used_at.startsWith(prevYm) && r.used_at.slice(8) <= dd);
  const amount = sum(cur, 'amount'), vat = sum(cur, 'vat'), expense = sum(cur, 'expense_amount');
  const diff = amount - sum(prev, 'amount');

  return (
    <MobileShell>
      <div style={{ padding: '44px 20px 0' }}>
        <header>
          <p style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, lineHeight: '20px' }}>
            <span style={{ fontWeight: 500 }}>{profile ? `${profile.dept} ${profile.name}` : ''}</span>
          </p>
          <div style={{ marginTop: 4, display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
            <h1 className="ttl" style={{ margin: 0, fontSize: 24, lineHeight: '32px' }}>{m}월</h1>
            <span className="muted" style={{ fontSize: 14, lineHeight: '20px' }}>마감 D-{last - Number(dd)}</span>
          </div>
        </header>

        <section className="panel" aria-label={`${m}월 요약`} style={{ marginTop: 16, padding: 20 }}>
          <Link to="/m/spend" aria-label={`${m}월 사용 금액 보기`} style={{ display: 'block', color: 'inherit' }}>
            <div className="muted" style={{ fontSize: 14, lineHeight: '20px' }}>비용처리 금액</div>
            <div style={{ marginTop: 4, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <span className="ttl" style={{ fontSize: 28, lineHeight: '36px' }}>{rows ? `${won(expense)}원` : ''}</span>
              <span className="muted" style={{ flex: 'none', display: 'inline-flex' }}><ChevronRight {...I} /></span>
            </div>
            {rows && (
              <p className="muted" style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '4px 0 0', fontSize: 14, lineHeight: '20px' }}>
                {diff <= 0 ? <TrendingDown {...I} /> : <TrendingUp {...I} />}
                {diff === 0 ? '지난달 이맘때와 결제 금액이 같아요' : `지난달 이맘때보다 결제 ${won(Math.abs(diff))}원 ${diff < 0 ? '적게' : '많이'}`}
              </p>
            )}
          </Link>
          <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span className="muted" style={{ fontSize: 14, lineHeight: '20px' }}>결제 − 부가세</span>
            <div className="calc"><span>{won(amount)} − {won(vat)} = {won(expense)}</span><span className="s-ok" style={{ display: 'inline-flex' }} aria-label="맞음"><Check {...I} /></span></div>
          </div>
          <hr className="hr" style={{ margin: '16px 0 0' }} />
          <Link to="/m/monthly" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, height: 40, paddingTop: 16 }}>
            <span style={{ fontWeight: 500, color: 'var(--ink)' }}>{m}월 정리</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: 14, lineHeight: '20px', fontWeight: 600 }}>월말 내보내기<ChevronRight {...I} /></span>
          </Link>
        </section>

        {next && (
          <Link to="/m/subs" className="panel" style={{ display: 'flex', alignItems: 'center', gap: 12, height: 48, marginTop: 12, padding: '0 16px', color: 'var(--ink-2)' }}>
            <span className="muted" style={{ flex: 'none', display: 'inline-flex' }}><Repeat {...I} /></span>
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 14, lineHeight: '20px' }}>{whenLabel(next.date)} {next.name} <span style={{ fontWeight: 600, color: 'var(--ink)' }}>{won(next.amount)}원</span> 결제 예정</span>
            <span className="muted" style={{ flex: 'none', display: 'inline-flex' }}><ChevronRight {...I} /></span>
          </Link>
        )}
      </div>

      <section aria-labelledby="recent" style={{ marginTop: 20, minHeight: 420, padding: '16px 0 84px', background: 'var(--surface)', borderTop: '1px solid var(--line08)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 20px' }}>
          <h2 id="recent" className="ttl" style={{ margin: 0, fontSize: 18, lineHeight: '26px' }}>최근 등록</h2>
          <Link to="/m/history" style={{ display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: 14, lineHeight: '20px', fontWeight: 600 }}>전체 {all.length}건<ChevronRight {...I} /></Link>
        </div>
        <ul style={{ margin: '4px 0 0', padding: 0, listStyle: 'none' }}>
          {all.slice(0, 4).map((r, i) => <RecRow key={r.id} r={r} top={i > 0} />)}
          {rows && !all.length && <li className="muted" style={{ padding: '24px 20px', textAlign: 'center', fontSize: 14 }}>아직 등록한 영수증이 없어요</li>}
        </ul>
      </section>

      <div style={{ position: 'fixed', left: '50%', transform: 'translateX(-50%)', bottom: 87, width: 'calc(min(100%, 390px) - 40px)', display: 'flex', gap: 8 }}>
        <Link to="/m/new" className="btn btn-m pri" style={{ flex: 1 }}><Camera size={20} strokeWidth={1.5} />영수증 찍기</Link>
        <Link to="/m/new?from=album" className="btn sec" aria-label="앨범에서 고르기" style={{ flex: 'none', width: 52, height: 52, padding: 0, borderRadius: 12 }}><Image size={20} strokeWidth={1.5} /></Link>
      </div>
    </MobileShell>
  );
}
