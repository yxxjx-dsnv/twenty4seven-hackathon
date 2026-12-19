import { House, FileSpreadsheet, ListChecks, ScanSearch, MapPin, Receipt, Download } from 'lucide-react';
import type { NavItem } from './WebShell';

const i = { size: 18, strokeWidth: 1.5 };
export const EMPLOYEE_NAV: NavItem[] = [
  { to: '/w', label: '내 사용 내역', icon: <Receipt {...i} /> },
  { to: '/w/export', label: '엑셀 내보내기', icon: <Download {...i} /> },
];
export const ADMIN_NAV: NavItem[] = [
  { to: '/admin', label: '현황', icon: <House {...i} /> },
  { to: '/admin/receipts', label: '사원 영수증', icon: <ScanSearch {...i} /> },
  { to: '/admin/match', label: '전표 대조', icon: <ListChecks {...i} /> },
  { to: '/admin/verify', label: '전표 비교', icon: <FileSpreadsheet {...i} /> },
  { to: '/admin/region', label: '사용 지역', icon: <MapPin {...i} /> },
];
