import { createSupabaseServer } from '../../../lib/supabase/server';
import { redirect } from 'next/navigation';
import MobileSyncDashboard, { type DashboardAppointmentItem } from '../../../components/dashboard/MobileSyncDashboard';

export const dynamic = 'force-dynamic';

function extractCustomerInfo(row: any): { name: string; phone: string } {
  const notes = typeof row.notes === 'string' ? row.notes : '';
  if (notes.startsWith('[WEB]')) {
    const parts = notes.split('|').map((s: string) => s.trim());
    const webName = parts[1] || '';
    const webPhone = parts[2] || '';
    return {
      name: webName || row.customer?.full_name || 'Misafir',
      phone: webPhone || row.customer?.phone || '',
    };
  }
  return {
    name: row.customer?.full_name || 'Misafir',
    phone: row.customer?.phone || '',
  };
}

export default async function DashboardPage() {
  const supabase = await createSupabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  // Türkiye saatine (UTC+3) göre bugünün başlangıcı ve önümüzdeki 14 gün / hafta sonu aralığı
  const nowTrMs = Date.now() + 3 * 60 * 60 * 1000;
  const nowTr = new Date(nowTrMs);
  const yyyy = nowTr.getUTCFullYear();
  const mm = String(nowTr.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(nowTr.getUTCDate()).padStart(2, '0');
  const todayStartTr = new Date(`${yyyy}-${mm}-${dd}T00:00:00+03:00`);

  const fetchStart = new Date(todayStartTr);
  fetchStart.setDate(fetchStart.getDate() - 7); // Bu haftanın başından itibaren ciro için
  const fetchEnd = new Date(todayStartTr);
  fetchEnd.setDate(fetchEnd.getDate() + 8);
  fetchEnd.setHours(23, 59, 59, 999);

  const [pendingRes, apptsRes] = await Promise.all([
    supabase
      .from('appointments')
      .select(
        'id, start_at, end_at, status, notes, service:services(name, price), customer:profiles!appointments_customer_id_fkey(full_name, phone)',
        { count: 'exact' }
      )
      .eq('status', 'pending')
      .order('start_at')
      .limit(20),
    supabase
      .from('appointments')
      .select(
        'id, start_at, end_at, status, notes, service:services(name, price), customer:profiles!appointments_customer_id_fkey(full_name, phone)'
      )
      .gte('start_at', fetchStart.toISOString())
      .lte('start_at', fetchEnd.toISOString())
      .order('start_at'),
  ]);

  const mapAppts = (rows: any[]): DashboardAppointmentItem[] =>
    (rows ?? []).map((a: any) => {
      const info = extractCustomerInfo(a);
      return {
        id: a.id,
        start_at: a.start_at,
        end_at: a.end_at,
        status: a.status,
        customer_name: info.name,
        customer_phone: info.phone,
        service_name: a.service?.name || 'Hizmet',
        service_price: a.service?.price ?? 0,
      };
    });

  const initialPendingAppts = mapAppts(pendingRes.data ?? []);
  const initialRangeAppts = mapAppts(apptsRes.data ?? []);

  return (
    <MobileSyncDashboard
      initialPendingCount={pendingRes.count ?? initialPendingAppts.length}
      initialPendingAppts={initialPendingAppts}
      initialRangeAppts={initialRangeAppts}
    />
  );
}
