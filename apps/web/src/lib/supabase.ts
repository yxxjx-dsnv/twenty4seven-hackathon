import { createClient } from '@supabase/supabase-js';

// 공개돼도 되는 값(publishable 키)만 둔다. 서버 키는 Supabase Secrets에만 있다.
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'https://przpezcrabdlsgqeyvrq.supabase.co';
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_ceesOangbWW_YC6MiY5rXQ_NJdFVpGq';

export const supabase = createClient(SUPABASE_URL, KEY);

export interface Profile { id: string; emp_no: string; name: string; dept: string; role: 'admin' | 'employee' }

export interface MobileReceipt {
  id: string; owner_id: string; emp_no: string; dept: string;
  used_at: string; used_time: string | null; merchant: string; merchant_name_ko: string | null; biz_no: string | null;
  amount: number; supply: number | null; vat: number | null; exempt: number | null; other: number | null; expense_amount: number;
  foreign_amount: number | null; currency: string | null; country: string | null; items: { name: string; nameKo?: string; amount?: number }[] | null;
  approval_no: string | null; merchant_address: string | null; city: string | null; place_name: string | null; lat: number | null; lng: number | null;
  account: string | null; sub_account: string | null; purpose: string | null; project_code: string | null;
  companions: { emp_no?: string; name: string; dept?: string; company?: string; external?: boolean }[]; companion_count: number;
  image_path: string | null; ai_provider: string | null; ai_checks: string[] | null; confirmed_at: string | null;
  review_status: '대기' | '확인' | '반려'; reviewed_at: string | null; review_note: string | null; created_at: string;
}
