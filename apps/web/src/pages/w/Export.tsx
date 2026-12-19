import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import * as XLSX from 'xlsx';
import { EXPORT_HEADER, exportRow } from '@t47/core';
import { WebShell } from '../../layouts/WebShell';
import { EMPLOYEE_NAV } from '../../layouts/nav';
import { supabase, type MobileReceipt } from '../../lib/supabase';
import { useSession } from '../../lib/session';
import { won } from '../../lib/fmt';
import { monthRange, thisMonth, Calc } from './Records';

const ic = { size: 18, strokeWidth: 1.5 };
// 금액 열(승인금액, 부가세, 합계금액, 공급가액)은 오른쪽 정렬
const NUM_COLS = new Set(['승인금액', '부가세', '합계금액', '공급가액']);
const serialToDate = (n: number) => new Date(Date.UTC(1899, 11, 30) + n * 86400000).toISOString().slice(0, 10);

export default function Page() {
  const { session, profile } = useSession();
  const [month, setMonth] = useState(() => new URLSearchParams(location.search).get('month') || thisMonth());
  const [rows, setRows] = useState<MobileReceipt[] | null>(null);

  useEffect(() => {
    if (!session || !/^\d{4}-\d{2}$/.test(month)) return;
    const [from, to] = monthRange(month);
    supabase.from('mobile_receipts').select('*').eq('owner_id', session.user.id).gte('used_at', from).lt('used_at', to)
      .order('used_at').order('used_time')
      .then(({ data }) => setRows((data ?? []) as MobileReceipt[]));
  }, [session, month]);

  const out = (rows ?? []).map((r) => exportRow(r, profile?.name ?? ''));
  const total = (rows ?? []).reduce((a, r) => a + r.amount, 0), vat = (rows ?? []).reduce((a, r) => a + (r.vat ?? 0), 0);
  const expense = (rows ?? []).reduce((a, r) => a + r.expense_amount, 0);
  const file = `모바일앱입력목록_${month}.xlsx`;

  function download() {
    const ws = XLSX.utils.aoa_to_sheet([[...EXPORT_HEADER], ...out]);
    for (let i = 0; i < out.length; i++) { const c = ws[XLSX.utils.encode_cell({ r: i + 1, c: 0 })]; if (c) c.z = 'yyyy-mm-dd'; }
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '모바일앱입력목록');
    XLSX.writeFile(wb, file);
  }

  return (
    <WebShell nav={EMPLOYEE_NAV}>
      <div style={{ padding: 32, display: 'flex', flexDirection: 'column', gap: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
          <h1 className="ttl" style={{ margin: 0, fontSize: 24, lineHeight: '32px' }}>엑셀 내보내기</h1>
          <button type="button" className="btn pri" disabled={!out.length} onClick={download} style={out.length ? undefined : { opacity: 0.4, cursor: 'default' }}><Download {...ic} />내보내기</button>
        </div>

        <section className="panel" style={{ padding: 24, display: 'grid', gridTemplateColumns: '200px minmax(0, 1fr)', gap: 24, alignItems: 'end' }}>
          <div>
            <label className="lbl" htmlFor="ex-month" style={{ fontSize: 14, lineHeight: '20px' }}>결제 월</label>
            <input id="ex-month" type="month" className="inp" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} style={{ marginTop: 6 }} />
          </div>
          <div>
            <span className="lbl" style={{ fontSize: 14, lineHeight: '20px' }}>파일 이름</span>
            <div className="inp ro mono" style={{ marginTop: 6 }}>{file}</div>
          </div>
        </section>

        <section className="panel" aria-label="요약" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 24, padding: '20px 24px' }}>
          <dl style={{ display: 'flex', margin: 0 }}>
            {([['건수', `${out.length}건`], ['총 결제금액', `${won(total)}원`], ['부가세', `${won(vat)}원`], ['비용처리', `${won(expense)}원`]] as const).map(([k, v], i) => (
              <div key={k} style={i ? { padding: '0 24px', borderLeft: '1px solid var(--line08)' } : { paddingRight: 24 }}>
                <dt className="muted" style={{ fontSize: 13, lineHeight: '20px' }}>{k}</dt>
                <dd style={{ margin: '2px 0 0', fontSize: 20, lineHeight: '28px', fontWeight: 600, color: 'var(--ink)' }}>{v}</dd>
              </div>
            ))}
          </dl>
          <Calc text={`${won(total)} − ${won(vat)} = ${won(expense)}`} ok={total - vat === expense} />
        </section>

        <section className="panel" aria-labelledby="pv-h" style={{ overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 16, padding: '18px 24px' }}>
            <h2 id="pv-h" className="ttl" style={{ margin: 0, fontSize: 16, lineHeight: '24px' }}>미리보기</h2>
            <span className="muted" style={{ fontSize: 13, lineHeight: '20px' }}>모바일앱입력목록 양식 {EXPORT_HEADER.length}열</span>
          </div>
          <div style={{ overflowX: 'auto', borderTop: '1px solid var(--line08)' }}>
            <table className="tbl" style={{ fontSize: 14 }}>
              <thead><tr>
                {EXPORT_HEADER.map((h, i) => <th key={h} scope="col" className={NUM_COLS.has(h) ? 'num' : undefined}><span className="muted mono" style={{ marginRight: 6, fontSize: 12, fontWeight: 400 }}>{String(i + 1).padStart(2, '0')}</span>{h}</th>)}
              </tr></thead>
              <tbody>
                {rows && out.length === 0 && <tr><td colSpan={EXPORT_HEADER.length} className="muted" style={{ padding: 40 }}>{Number(month.slice(5))}월에 올린 영수증이 없습니다</td></tr>}
                {out.map((row, ri) => (
                  <tr key={rows![ri].id}>
                    {row.map((v, ci) => {
                      const h = EXPORT_HEADER[ci];
                      return <td key={ci} className={NUM_COLS.has(h) ? 'num' : h === '가맹점 사업자번호' || h === '승인번호' ? 'mono' : undefined}>{ci === 0 ? serialToDate(v as number) : typeof v === 'number' ? won(v) : v}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </WebShell>
  );
}
