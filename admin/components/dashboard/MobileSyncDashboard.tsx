'use client';

import React, { useEffect, useState, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Calendar, Scissors, ChevronRight, LogOut, Settings,
  TrendingUp, DollarSign, Clock, BarChart2, CalendarClock,
  BellRing, CheckCircle2, Phone, Check, X, RefreshCw, Users, Bell, Smartphone,
} from 'lucide-react';
import { createSupabaseClient } from '../../lib/supabase/client';
import { useNotificationContext } from '../layout/NotificationProvider';

export interface DashboardAppointmentItem {
  id: string;
  start_at: string;
  end_at: string;
  status: string;
  customer_name: string;
  customer_phone: string;
  service_name: string;
  service_price: number;
}

interface Props {
  initialPendingCount: number;
  initialPendingAppts: DashboardAppointmentItem[];
  initialRangeAppts: DashboardAppointmentItem[];
}

export default function MobileSyncDashboard({
  initialPendingCount,
  initialPendingAppts,
  initialRangeAppts,
}: Props) {
  const router = useRouter();
  const supabase = useMemo(() => createSupabaseClient(), []);
  const { pushStatus, enablePushNotifications } = useNotificationContext();
  const [enablingPush, setEnablingPush] = useState(false);

  const [pendingCount, setPendingCount] = useState(initialPendingCount);
  const [pendingAppts, setPendingAppts] = useState<DashboardAppointmentItem[]>(initialPendingAppts);
  const [rangeAppts, setRangeAppts] = useState<DashboardAppointmentItem[]>(initialRangeAppts);
  const [activeDayTab, setActiveDayTab] = useState<'today' | 'tomorrow' | 'week'>('today');
  const [onlyUpcomingConfirmed, setOnlyUpcomingConfirmed] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [refreshing, setRefreshing] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const extractCustomerInfo = (row: any): { name: string; phone: string } => {
    const notes = typeof row.notes === 'string' ? row.notes : '';
    if (notes.startsWith('[WEB]')) {
      const parts = notes.split('|').map((s: string) => s.trim());
      return {
        name: parts[1] || row.customer?.full_name || 'Misafir',
        phone: parts[2] || row.customer?.phone || '',
      };
    }
    return {
      name: row.customer?.full_name || 'Misafir',
      phone: row.customer?.phone || '',
    };
  };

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

  const fetchAll = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);

    const now = new Date();
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);

    const fetchStart = new Date(todayStart);
    fetchStart.setDate(fetchStart.getDate() - 7); // Bu haftanın başı dahil ciro için
    const fetchEnd = new Date(todayStart);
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

    const mappedPending = mapAppts(pendingRes.data ?? []);
    setPendingCount(pendingRes.count ?? mappedPending.length);
    setPendingAppts(mappedPending);
    setRangeAppts(mapAppts(apptsRes.data ?? []));
    setNowMs(Date.now());
    setRefreshing(false);
  }, [supabase]);

  useEffect(() => {
    const channel = supabase
      .channel('web-admin-dash-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'appointments' }, () => {
        fetchAll(false);
      })
      .subscribe();

    const timer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => {
      supabase.removeChannel(channel);
      clearInterval(timer);
    };
  }, [supabase, fetchAll]);

  const quickUpdateStatus = async (id: string, status: 'confirmed' | 'cancelled') => {
    setUpdatingId(id);
    const { error } = await supabase.from('appointments').update({ status }).eq('id', id);
    setUpdatingId(null);
    if (error) {
      alert('Randevu durumu güncellenemedi: ' + error.message);
      return;
    }
    fetchAll(false);
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.replace('/login');
  };

  const cleanPhone = (phone?: string) => String(phone || '').replace(/[^\d+]/g, '');

  const formatTime = (iso: string) => {
    const d = new Date(iso);
    return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
  };

  const formatDayShort = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleDateString('tr-TR', { weekday: 'short', day: 'numeric', month: 'short' });
  };

  const getRemainingLabel = (startIso: string) => {
    const diffMin = Math.round((new Date(startIso).getTime() - nowMs) / 60000);
    if (diffMin <= 0) return 'Başladı';
    if (diffMin < 60) return `${diffMin} dk kaldı`;
    const h = Math.floor(diffMin / 60);
    const m = diffMin % 60;
    if (h < 24) return m > 0 ? `${h} sa ${m} dk` : `${h} saat`;
    const days = Math.floor(h / 24);
    return `${days} gün`;
  };

  const computed = useMemo(() => {
    const now = new Date(nowMs);
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date(now);
    todayEnd.setHours(23, 59, 59, 999);

    const tomorrowStart = new Date(todayStart);
    tomorrowStart.setDate(tomorrowStart.getDate() + 1);
    const tomorrowEnd = new Date(todayEnd);
    tomorrowEnd.setDate(tomorrowEnd.getDate() + 1);

    const weekStart = new Date(todayStart);
    const dayOfWeek = weekStart.getDay();
    const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    weekStart.setDate(weekStart.getDate() + diffToMon);
    weekStart.setHours(0, 0, 0, 0);
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekEnd.getDate() + 6);
    weekEnd.setHours(23, 59, 59, 999);

    // Önümüzdeki 7 gün sonu (takvim haftası ile +7 gün hangisi daha ilerideyse onu kapsar)
    const rolling7End = new Date(todayStart);
    rolling7End.setDate(rolling7End.getDate() + 7);
    rolling7End.setHours(23, 59, 59, 999);
    const upcomingRangeEnd = rolling7End > weekEnd ? rolling7End : weekEnd;

    const inRange = (a: DashboardAppointmentItem, start: Date, end: Date) => {
      const t = new Date(a.start_at).getTime();
      return t >= start.getTime() && t <= end.getTime();
    };
    const isUpcomingConfirmed = (a: DashboardAppointmentItem) =>
      a.status === 'confirmed' && new Date(a.start_at).getTime() > nowMs;

    const todayAll = rangeAppts.filter((a) => inRange(a, todayStart, todayEnd) && a.status !== 'cancelled');
    const tomorrowAll = rangeAppts.filter((a) => inRange(a, tomorrowStart, tomorrowEnd) && a.status !== 'cancelled');
    const weekAll = rangeAppts.filter((a) => inRange(a, todayStart, upcomingRangeEnd) && a.status !== 'cancelled');
    const revenueWeekAll = rangeAppts.filter((a) => inRange(a, weekStart, weekEnd) && a.status !== 'cancelled');

    const todayConfirmedUpcoming = todayAll.filter(isUpcomingConfirmed);
    const tomorrowConfirmedUpcoming = tomorrowAll.filter(isUpcomingConfirmed);
    const weekConfirmedUpcoming = weekAll.filter(isUpcomingConfirmed);

    const soonLimit = nowMs + 120 * 60 * 1000;
    const soonAlerts = rangeAppts.filter((a) => {
      const t = new Date(a.start_at).getTime();
      return a.status === 'confirmed' && t > nowMs && t <= soonLimit;
    });

    const todayRevenue = todayAll
      .filter((a) => a.status === 'completed')
      .reduce((s, a) => s + a.service_price, 0);
    const weekRevenue = revenueWeekAll
      .filter((a) => a.status === 'completed')
      .reduce((s, a) => s + a.service_price, 0);

    return {
      todayAll,
      tomorrowAll,
      weekAll,
      todayConfirmedUpcoming,
      tomorrowConfirmedUpcoming,
      weekConfirmedUpcoming,
      todayConfirmedTotal: todayAll.filter((a) => a.status === 'confirmed').length,
      soonAlerts,
      todayRevenue,
      weekRevenue,
    };
  }, [rangeAppts, nowMs]);

  const statusMap: Record<string, { label: string; color: string; bg: string; bar: string }> = {
    pending:   { label: 'Bekliyor',   color: 'text-[#f59e0b]', bg: 'bg-[#f59e0b]/15', bar: 'bg-[#f59e0b]' },
    confirmed: { label: 'Onaylı',     color: 'text-[#22c55e]', bg: 'bg-[#22c55e]/15', bar: 'bg-[#22c55e]' },
    completed: { label: 'Tamamlandı', color: 'text-[#38bdf8]', bg: 'bg-[#38bdf8]/15', bar: 'bg-[#38bdf8]' },
    cancelled: { label: 'İptal',      color: 'text-[#e74c3c]', bg: 'bg-[#e74c3c]/15', bar: 'bg-[#e74c3c]' },
    no_show:   { label: 'Gelmedi',    color: 'text-[#a1a1aa]', bg: 'bg-[#a1a1aa]/15', bar: 'bg-[#a1a1aa]' },
  };

  const displayedAppts = useMemo(() => {
    if (onlyUpcomingConfirmed) {
      if (activeDayTab === 'today') return computed.todayConfirmedUpcoming;
      if (activeDayTab === 'tomorrow') return computed.tomorrowConfirmedUpcoming;
      return computed.weekConfirmedUpcoming;
    }
    if (activeDayTab === 'today') return computed.todayAll;
    if (activeDayTab === 'tomorrow') return computed.tomorrowAll;
    return computed.weekAll;
  }, [activeDayTab, onlyUpcomingConfirmed, computed]);

  const primarySoon = computed.soonAlerts[0];

  return (
    <div className="max-w-2xl mx-auto space-y-6 pb-6">
      {/* Karşılama Header — Mobil index.tsx ile %100 aynı */}
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-gradient-to-b from-[#1c0d0d] to-[#111115] px-4 py-4 border border-white/[0.07]">
        <div className="min-w-0 flex-1">
          <p className="text-[#e74c3c] text-xs font-bold capitalize mb-1">
            {new Date(nowMs).toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' })}
          </p>
          <h1 className="text-[#f8fafc] text-[22px] font-extrabold tracking-tight leading-tight">
            Hoş Geldin, Tuğrul Usta
          </h1>
          <p className="text-[#a1a1aa] text-[12.5px] font-semibold mt-1">
            Bugün {computed.todayConfirmedUpcoming.length} • Yarın {computed.tomorrowConfirmedUpcoming.length} • Hafta {computed.weekConfirmedUpcoming.length} onaylı bekliyor
          </p>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            onClick={() => fetchAll(true)}
            aria-label="Yenile"
            className="w-11 h-11 rounded-[14px] bg-white/[0.07] border border-white/[0.09] flex items-center justify-center text-[#f8fafc] active:scale-95 transition"
          >
            <RefreshCw size={18} className={refreshing ? 'animate-spin text-[#e74c3c]' : ''} />
          </button>
          <Link
            href="/staff"
            aria-label="Ekip ve Ayarlar"
            className="w-11 h-11 rounded-[14px] bg-white/[0.07] border border-white/[0.09] flex items-center justify-center text-[#f8fafc] active:scale-95 transition"
          >
            <Settings size={19} />
          </Link>
        </div>
      </div>

      {/* Anlık Bildirim Aktivasyonu (iOS PWA / Tarayıcı) */}
      {pushStatus === 'prompt' && (
        <button
          type="button"
          disabled={enablingPush}
          onClick={async () => {
            setEnablingPush(true);
            await enablePushNotifications();
            setEnablingPush(false);
          }}
          className="w-full text-left rounded-2xl bg-gradient-to-r from-[#2c1212] to-[#1a1418] border border-[#e74c3c]/45 p-3.5 flex items-center gap-3 active:scale-[0.99] transition"
        >
          <div className="w-10 h-10 rounded-xl bg-[#c0392b] flex items-center justify-center flex-shrink-0">
            <Bell size={18} className="text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[#f8fafc] text-sm font-extrabold">Anlık Randevu Bildirimlerini Aç</p>
            <p className="text-[#fca5a5] text-xs mt-0.5">Yeni randevu geldiğinde telefonuna anında bildirim düşsün</p>
          </div>
          <span className="bg-[#e74c3c] text-white text-xs font-extrabold px-3 py-1.5 rounded-xl flex-shrink-0">
            {enablingPush ? '...' : 'Aç'}
          </span>
        </button>
      )}

      {pushStatus === 'needs-ios-install' && (
        <div className="rounded-2xl bg-[#141418] border border-[#38bdf8]/35 p-3.5 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#38bdf8]/15 flex items-center justify-center flex-shrink-0">
            <Smartphone size={18} className="text-[#38bdf8]" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[#f8fafc] text-[13.5px] font-extrabold">iPhone Kilit Ekranı Bildirimleri İçin</p>
            <p className="text-[#a1a1aa] text-xs mt-0.5">
              Safari alt menüden <strong className="text-[#f8fafc]">Paylaş → Ana Ekrana Ekle</strong> yap, ardından uygulamadan bildirimleri aç.
            </p>
          </div>
        </div>
      )}

      {/* Yaklaşan Randevu Hatırlatıcısı (Önümüzdeki 2 Saat) */}
      {primarySoon && (
        <Link
          href="/appointments"
          className="block rounded-[18px] bg-gradient-to-b from-[#0f291e] to-[#0a1913] border-[1.5px] border-[#22c55e]/45 p-4 transition active:scale-[0.99]"
        >
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-1.5 min-w-0">
              <BellRing size={14} className="text-[#22c55e] flex-shrink-0" />
              <span className="text-[#22c55e] text-[10.5px] font-extrabold tracking-wider uppercase truncate">
                YAKLAŞAN RANDEVU HATIRLATICISI
              </span>
            </div>
            <span className="bg-[#22c55e]/20 border border-[#22c55e]/45 text-[#bbf7d0] text-xs font-extrabold px-2.5 py-1 rounded-full flex-shrink-0">
              {getRemainingLabel(primarySoon.start_at)}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <div className="bg-[#22c55e]/15 border border-[#22c55e]/30 rounded-xl px-3 py-2 text-center flex-shrink-0">
              <p className="text-[#f8fafc] text-[15px] font-extrabold leading-tight">
                {formatTime(primarySoon.start_at)}
              </p>
              <p className="text-[#86efac] text-[11px] mt-0.5">
                {formatTime(primarySoon.end_at)}
              </p>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[#f8fafc] text-base font-extrabold truncate">{primarySoon.customer_name}</p>
              <p className="text-[#cbd5e1] text-[13px] mt-0.5 truncate">{primarySoon.service_name}</p>
            </div>
            {primarySoon.service_price > 0 && (
              <p className="text-[#22c55e] text-base font-black flex-shrink-0">₺{primarySoon.service_price}</p>
            )}
          </div>

          {computed.soonAlerts.length > 1 && (
            <div className="mt-2.5 pt-2.5 border-t border-[#22c55e]/20">
              <p className="text-[#86efac] text-xs font-semibold truncate">
                Sonraki: {computed.soonAlerts.slice(1, 3).map((a) => `${formatTime(a.start_at)} ${a.customer_name}`).join('  •  ')}
              </p>
            </div>
          )}
        </Link>
      )}

      {/* Onay Bekleyen Talepler — Doğrudan GSM Arama + Onay/Red */}
      {pendingCount > 0 && (
        <section>
          <div className="flex items-center justify-between mb-3 px-0.5">
            <h2 className="text-[#f59e0b] text-xs font-extrabold tracking-wider uppercase">
              ONAY BEKLEYEN TALEPLER ({pendingCount})
            </h2>
            <Link href="/appointments" className="text-[#e74c3c] text-[13px] font-bold">
              Tümü →
            </Link>
          </div>
          <div className="space-y-2.5">
            {pendingAppts.slice(0, 3).map((appt) => {
              const phone = cleanPhone(appt.customer_phone);
              const isBusy = updatingId === appt.id;
              return (
                <div
                  key={appt.id}
                  className="rounded-2xl bg-gradient-to-b from-[#2a1212] to-[#170c0c] border border-[#f59e0b]/40 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2.5 mb-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-[#f8fafc] text-[15.5px] font-extrabold truncate">{appt.customer_name}</p>
                      <p className="text-[#fde68a] text-[12.5px] font-semibold mt-0.5 truncate">
                        {formatDayShort(appt.start_at)} • {formatTime(appt.start_at)} • {appt.service_name}
                      </p>
                    </div>
                    {appt.service_price > 0 && (
                      <p className="text-[#f59e0b] text-[15px] font-black flex-shrink-0">₺{appt.service_price}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {phone && (
                      <a
                        href={`tel:${phone}`}
                        className="flex items-center justify-center gap-1.5 bg-[#0284c7] hover:bg-[#0369a1] text-white rounded-[10px] py-2 px-3.5 text-[12.5px] font-extrabold active:scale-95 transition"
                      >
                        <Phone size={15} />
                        Ara
                      </a>
                    )}
                    <button
                      disabled={isBusy}
                      onClick={() => quickUpdateStatus(appt.id, 'cancelled')}
                      className="flex-1 flex items-center justify-center gap-1.5 bg-[#e74c3c]/15 border border-[#e74c3c]/45 text-[#e74c3c] rounded-[10px] py-2 text-[12.5px] font-extrabold disabled:opacity-50 active:scale-95 transition"
                    >
                      <X size={15} />
                      Reddet
                    </button>
                    <button
                      disabled={isBusy}
                      onClick={() => quickUpdateStatus(appt.id, 'confirmed')}
                      className="flex-1 flex items-center justify-center gap-1.5 bg-[#22c55e]/15 border border-[#22c55e]/45 text-[#22c55e] rounded-[10px] py-2 text-[12.5px] font-extrabold disabled:opacity-50 active:scale-95 transition"
                    >
                      <Check size={15} />
                      Onayla
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Onaylı & Saati Bekleyen Sayılar — 3'lü Günlük / Yarın / Haftalık */}
      <section>
        <h2 className="text-[#a1a1aa] text-xs font-extrabold tracking-wider uppercase mb-3 px-0.5">
          ONAYLI &amp; SAATİ BEKLEYENLER
        </h2>
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setActiveDayTab('today')}
            className={`rounded-2xl p-3.5 border text-center flex flex-col items-center transition active:scale-[0.98] ${
              activeDayTab === 'today'
                ? 'bg-[#1b1214] border-[#e74c3c]/65'
                : 'bg-[#141418] border-white/[0.09]'
            }`}
          >
            <div className="w-[34px] h-[34px] rounded-[10px] bg-[#e74c3c]/18 flex items-center justify-center mb-2">
              <Calendar size={18} className="text-[#e74c3c]" />
            </div>
            <p className="text-[#f8fafc] text-[26px] font-black leading-7">
              {computed.todayConfirmedUpcoming.length}
            </p>
            <p className="text-[#f8fafc] text-[13px] font-extrabold mt-1">Bugün</p>
            <p className="text-[#22c55e] text-[11px] font-semibold mt-0.5">
              {computed.todayConfirmedTotal} toplam
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveDayTab('tomorrow')}
            className={`rounded-2xl p-3.5 border text-center flex flex-col items-center transition active:scale-[0.98] ${
              activeDayTab === 'tomorrow'
                ? 'bg-[#111922] border-[#38bdf8]/65'
                : 'bg-[#141418] border-white/[0.09]'
            }`}
          >
            <div className="w-[34px] h-[34px] rounded-[10px] bg-[#38bdf8]/18 flex items-center justify-center mb-2">
              <CalendarClock size={18} className="text-[#38bdf8]" />
            </div>
            <p className="text-[#38bdf8] text-[26px] font-black leading-7">
              {computed.tomorrowConfirmedUpcoming.length}
            </p>
            <p className="text-[#f8fafc] text-[13px] font-extrabold mt-1">Yarın</p>
            <p className="text-[#a1a1aa] text-[11px] font-semibold mt-0.5">ertesi gün</p>
          </button>

          <button
            type="button"
            onClick={() => setActiveDayTab('week')}
            className={`rounded-2xl p-3.5 border text-center flex flex-col items-center transition active:scale-[0.98] ${
              activeDayTab === 'week'
                ? 'bg-[#101b14] border-[#22c55e]/65'
                : 'bg-[#141418] border-white/[0.09]'
            }`}
          >
            <div className="w-[34px] h-[34px] rounded-[10px] bg-[#22c55e]/18 flex items-center justify-center mb-2">
              <BarChart2 size={18} className="text-[#22c55e]" />
            </div>
            <p className="text-[#22c55e] text-[26px] font-black leading-7">
              {computed.weekConfirmedUpcoming.length}
            </p>
            <p className="text-[#f8fafc] text-[13px] font-extrabold mt-1">Haftalık</p>
            <p className="text-[#a1a1aa] text-[11px] font-semibold mt-0.5">kalan onaylı</p>
          </button>
        </div>
      </section>

      {/* Günlük / Yarın / Haftalık Randevu Listesi */}
      <section>
        <div className="flex items-center justify-between mb-3 px-0.5">
          <h2 className="text-[#a1a1aa] text-xs font-extrabold tracking-wider uppercase">
            RANDEVU LİSTESİ
          </h2>
          <button
            type="button"
            onClick={() => setOnlyUpcomingConfirmed((v) => !v)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#18181f] border border-white/[0.09] text-[11.5px] font-bold transition"
          >
            <CheckCircle2 size={13} className={onlyUpcomingConfirmed ? 'text-[#22c55e]' : 'text-[#a1a1aa]'} />
            <span className={onlyUpcomingConfirmed ? 'text-[#22c55e]' : 'text-[#a1a1aa]'}>
              {onlyUpcomingConfirmed ? 'Onaylı & Bekleyen' : 'Tümü'}
            </span>
          </button>
        </div>

        {/* 3'lü Sekme Barı */}
        <div className="grid grid-cols-3 gap-1.5 bg-[#121216] p-1.5 rounded-[14px] border border-white/[0.09] mb-3">
          <button
            type="button"
            onClick={() => setActiveDayTab('today')}
            className={`py-2.5 rounded-[10px] text-[12.5px] transition ${
              activeDayTab === 'today' ? 'bg-[#c0392b] text-white font-extrabold' : 'text-[#a1a1aa] font-bold'
            }`}
          >
            Bugün ({onlyUpcomingConfirmed ? computed.todayConfirmedUpcoming.length : computed.todayAll.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveDayTab('tomorrow')}
            className={`py-2.5 rounded-[10px] text-[12.5px] transition ${
              activeDayTab === 'tomorrow' ? 'bg-[#0284c7] text-white font-extrabold' : 'text-[#a1a1aa] font-bold'
            }`}
          >
            Yarın ({onlyUpcomingConfirmed ? computed.tomorrowConfirmedUpcoming.length : computed.tomorrowAll.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveDayTab('week')}
            className={`py-2.5 rounded-[10px] text-[12.5px] transition ${
              activeDayTab === 'week' ? 'bg-[#15803d] text-white font-extrabold' : 'text-[#a1a1aa] font-bold'
            }`}
          >
            Hafta ({onlyUpcomingConfirmed ? computed.weekConfirmedUpcoming.length : computed.weekAll.length})
          </button>
        </div>

        {displayedAppts.length === 0 ? (
          <div className="bg-[#141418] rounded-[18px] py-8 px-4 flex flex-col items-center gap-2.5 border border-white/[0.09] text-center">
            <Calendar size={34} className="text-[#71717a]" />
            <p className="text-[#a1a1aa] text-[13.5px] font-semibold">
              {onlyUpcomingConfirmed
                ? activeDayTab === 'today'
                  ? 'Bugün saati bekleyen onaylı randevu yok'
                  : activeDayTab === 'tomorrow'
                    ? 'Yarın için onaylı randevu yok'
                    : 'Bu hafta kalan onaylı randevu yok'
                : 'Bu aralıkta randevu kaydı yok'}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {displayedAppts.slice(0, 12).map((appt) => {
              const s = statusMap[appt.status] ?? statusMap.pending;
              const isFutureConfirmed =
                appt.status === 'confirmed' && new Date(appt.start_at).getTime() > nowMs;
              const phone = cleanPhone(appt.customer_phone);

              return (
                <div
                  key={appt.id}
                  className="bg-[#141418] rounded-2xl p-3.5 flex items-center gap-3 border border-white/[0.09]"
                >
                  <Link href="/appointments" className="flex items-center gap-3 flex-1 min-w-0">
                    <div className="text-center min-w-[46px]">
                      <p className="text-[#f8fafc] text-[15px] font-extrabold leading-tight">
                        {formatTime(appt.start_at)}
                      </p>
                      <p className="text-[#a1a1aa] text-[11px] mt-0.5">{formatTime(appt.end_at)}</p>
                    </div>
                    <div className={`w-[3px] h-9 rounded-full flex-shrink-0 ${s.bar}`} />
                    <div className="flex-1 min-w-0">
                      <p className="text-[#f8fafc] text-[15px] font-bold truncate">{appt.customer_name}</p>
                      <p className="text-[#a1a1aa] text-xs mt-0.5 truncate">
                        {activeDayTab === 'week' ? `${formatDayShort(appt.start_at)} • ` : ''}
                        {appt.service_name}
                      </p>
                    </div>
                  </Link>

                  <div className="flex flex-col items-end gap-1 flex-shrink-0">
                    {isFutureConfirmed ? (
                      <span className="px-2 py-0.5 rounded-lg bg-[#22c55e]/15 text-[#22c55e] text-[11px] font-extrabold">
                        {getRemainingLabel(appt.start_at)}
                      </span>
                    ) : (
                      <span className={`px-2 py-0.5 rounded-lg ${s.bg} ${s.color} text-[11px] font-extrabold`}>
                        {s.label}
                      </span>
                    )}
                    <div className="flex items-center gap-1.5">
                      {appt.service_price > 0 && (
                        <span className="text-[#f8fafc] text-[13px] font-extrabold">₺{appt.service_price}</span>
                      )}
                      {phone && (
                        <a
                          href={`tel:${phone}`}
                          aria-label="Müşteriyi Ara"
                          className="w-[26px] h-[26px] rounded-lg bg-[#38bdf8]/15 border border-[#38bdf8]/35 flex items-center justify-center text-[#38bdf8] active:scale-95 transition"
                        >
                          <Phone size={13} />
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Gelir Raporu — 2'li Kart */}
      <section>
        <h2 className="text-[#a1a1aa] text-xs font-extrabold tracking-wider uppercase mb-3 px-0.5">
          GELİR RAPORU
        </h2>
        <div className="grid grid-cols-2 gap-2.5">
          <div className="bg-[#141418] rounded-[18px] p-4 border border-white/[0.09]">
            <div className="flex items-center gap-2 mb-3">
              <div className="w-[34px] h-[34px] rounded-[10px] bg-[#22c55e]/15 flex items-center justify-center">
                <DollarSign size={18} className="text-[#22c55e]" />
              </div>
              <span className="text-[#a1a1aa] text-[11px] font-extrabold tracking-wider">BUGÜN</span>
            </div>
            <p className="text-[#22c55e] text-[22px] font-black">
              ₺{computed.todayRevenue.toLocaleString('tr-TR')}
            </p>
            <p className="text-[#71717a] text-xs font-medium mt-1">Tamamlanan işlemler</p>
          </div>

          <div className="bg-[#141418] rounded-[18px] p-4 border border-white/[0.09]">
            <div className="flex items-center gap-2 mb-3">
              <div className="w-[34px] h-[34px] rounded-[10px] bg-[#38bdf8]/15 flex items-center justify-center">
                <TrendingUp size={18} className="text-[#38bdf8]" />
              </div>
              <span className="text-[#a1a1aa] text-[11px] font-extrabold tracking-wider">BU HAFTA</span>
            </div>
            <p className="text-[#38bdf8] text-[22px] font-black">
              ₺{computed.weekRevenue.toLocaleString('tr-TR')}
            </p>
            <p className="text-[#71717a] text-xs font-medium mt-1">Haftalık toplam ciro</p>
          </div>
        </div>
      </section>

      {/* Hızlı İşlemler — 2×2 Grid */}
      <section>
        <h2 className="text-[#a1a1aa] text-xs font-extrabold tracking-wider uppercase mb-3 px-0.5">
          HIZLI İŞLEMLER
        </h2>
        <div className="grid grid-cols-2 gap-2.5">
          <Link
            href="/appointments"
            className="bg-[#141418] rounded-[18px] p-4 min-h-[118px] border border-white/[0.09] relative block active:scale-[0.98] transition"
          >
            <div className="w-[46px] h-[46px] rounded-[14px] bg-[#e74c3c]/16 flex items-center justify-center mb-3">
              <Calendar size={24} className="text-[#e74c3c]" />
            </div>
            <p className="text-[#f8fafc] text-[15px] font-extrabold mb-0.5">Randevular</p>
            <p className="text-[#a1a1aa] text-xs pr-4">Onayla, iptal et, düzenle</p>
            {pendingCount > 0 && (
              <span className="absolute top-3 right-3 bg-[#c0392b] text-white text-[11px] font-black rounded-[10px] min-w-[22px] h-[22px] flex items-center justify-center px-1.5">
                {pendingCount}
              </span>
            )}
            <ChevronRight size={16} className="text-[#71717a] absolute bottom-3.5 right-3.5" />
          </Link>

          <Link
            href="/appointments"
            className="bg-[#141418] rounded-[18px] p-4 min-h-[118px] border border-white/[0.09] relative block active:scale-[0.98] transition"
          >
            <div className="w-[46px] h-[46px] rounded-[14px] bg-[#38bdf8]/15 flex items-center justify-center mb-3">
              <Clock size={24} className="text-[#38bdf8]" />
            </div>
            <p className="text-[#f8fafc] text-[15px] font-extrabold mb-0.5">Takvim</p>
            <p className="text-[#a1a1aa] text-xs pr-4">Gün &amp; hafta planı</p>
            <ChevronRight size={16} className="text-[#71717a] absolute bottom-3.5 right-3.5" />
          </Link>

          <Link
            href="/services"
            className="bg-[#141418] rounded-[18px] p-4 min-h-[118px] border border-white/[0.09] relative block active:scale-[0.98] transition"
          >
            <div className="w-[46px] h-[46px] rounded-[14px] bg-[#22c55e]/15 flex items-center justify-center mb-3">
              <Scissors size={24} className="text-[#22c55e]" />
            </div>
            <p className="text-[#f8fafc] text-[15px] font-extrabold mb-0.5">Hizmetler</p>
            <p className="text-[#a1a1aa] text-xs pr-4">Fiyat &amp; süre güncelle</p>
            <ChevronRight size={16} className="text-[#71717a] absolute bottom-3.5 right-3.5" />
          </Link>

          <Link
            href="/customers"
            className="bg-[#141418] rounded-[18px] p-4 min-h-[118px] border border-white/[0.09] relative block active:scale-[0.98] transition"
          >
            <div className="w-[46px] h-[46px] rounded-[14px] bg-white/[0.08] flex items-center justify-center mb-3">
              <Users size={24} className="text-[#f8fafc]" />
            </div>
            <p className="text-[#f8fafc] text-[15px] font-extrabold mb-0.5">Müşteriler</p>
            <p className="text-[#a1a1aa] text-xs pr-4">Kayıt &amp; ekip yönetimi</p>
            <ChevronRight size={16} className="text-[#71717a] absolute bottom-3.5 right-3.5" />
          </Link>
        </div>
      </section>

      {/* Çıkış Yap */}
      <button
        type="button"
        onClick={handleLogout}
        className="w-full flex items-center justify-center gap-2.5 py-3.5 rounded-[14px] bg-[#e74c3c]/10 border border-[#e74c3c]/30 text-[#e74c3c] text-[15px] font-extrabold active:scale-[0.99] transition"
      >
        <LogOut size={19} />
        Çıkış Yap
      </button>
    </div>
  );
}
