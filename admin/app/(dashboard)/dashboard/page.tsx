import { createSupabaseServer } from '../../../lib/supabase/server';
import { redirect } from 'next/navigation';
import MobileSyncDashboard, { type DashboardAppointmentItem } from '../../../components/dashboard/MobileSyncDashboard';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const supabase = await createSupabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const now = new Date();
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const tomorrowEnd = new Date(todayStart);
  tomorrowEnd.setDate(tomorrowEnd.getDate() + 1);
  tomorrowEnd.setHours(23, 59, 59, 999);

  const weekStart = new Date(todayStart);
  const dayOfWeek = weekStart.getDay();
  const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  weekStart.setDate(weekStart.getDate() + diffToMon);
  weekStart.setHours(0, 0, 0, 0);

  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 6);
  weekEnd.setHours(23, 59, 59, 999);

  const fetchStart = weekStart < todayStart ? weekStart : todayStart;
  const fetchEnd = tomorrowEnd > weekEnd ? tomorrowEnd : weekEnd;

  const [pendingRes, apptsRes] = await Promise.all([
    supabase
      .from('appointments')
      .select(
        'id, start_at, end_at, status, customer_name, customer_phone, service:services(name, price), customer:profiles!appointments_customer_id_fkey(full_name, phone)',
        { count: 'exact' }
      )
      .eq('status', 'pending')
      .order('start_at')
      .limit(5),
    supabase
      .from('appointments')
      .select(
        'id, start_at, end_at, status, customer_name, customer_phone, service:services(name, price), customer:profiles!appointments_customer_id_fkey(full_name, phone)'
      )
      .gte('start_at', fetchStart.toISOString())
      .lte('start_at', fetchEnd.toISOString())
      .order('start_at'),
  ]);

  const mapAppts = (rows: any[]): DashboardAppointmentItem[] =>
    (rows ?? []).map((a: any) => ({
      id: a.id,
      start_at: a.start_at,
      end_at: a.end_at,
      status: a.status,
      customer_name: a.customer_name || a.customer?.full_name || 'Misafir',
      customer_phone: a.customer_phone || a.customer?.phone || '',
      service_name: a.service?.name || 'Hizmet',
      service_price: a.service?.price ?? 0,
    }));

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
