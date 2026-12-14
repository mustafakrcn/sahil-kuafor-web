import React, { useEffect, useState, useRef, useMemo } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ActivityIndicator,
  ScrollView, RefreshControl, Animated, Dimensions, Linking, Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  Calendar, Scissors, ChevronRight, LogOut, Settings,
  Bell, TrendingUp, DollarSign, Clock,
  BarChart2, CalendarClock, BellRing, CheckCircle2, Phone, Check, X,
} from 'lucide-react-native';
import { supabase } from '../../lib/supabase';
import { scheduleUpcomingAdminReminders } from '../../hooks/usePushNotifications';
import { LinearGradient } from 'expo-linear-gradient';

const { width } = Dimensions.get('window');

const RED       = '#e74c3c';
const RED_BASE  = '#c0392b';
const BLUE      = '#38bdf8';
const GREEN     = '#22c55e';
const AMBER     = '#f59e0b';
const TEXT_PRI  = '#f8fafc';
const TEXT_SEC  = '#a1a1aa';
const TEXT_MUT  = '#71717a';
const CARD_BG   = '#141418';
const CARD_BDR  = 'rgba(255,255,255,0.09)';

interface AppointmentItem {
  id: string;
  start_at: string;
  end_at: string;
  status: string;
  customer_name: string;
  customer_phone: string;
  service_name: string;
  service_price: number;
}

export default function AdminDashboard() {
  const router = useRouter();
  const [pendingCount, setPendingCount] = useState(0);
  const [pendingAppts, setPendingAppts] = useState<AppointmentItem[]>([]);
  const [rangeAppts, setRangeAppts] = useState<AppointmentItem[]>([]);
  const [activeDayTab, setActiveDayTab] = useState<'today' | 'tomorrow' | 'week'>('today');
  const [onlyUpcomingConfirmed, setOnlyUpcomingConfirmed] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fadeAnim  = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(16)).current;

  useEffect(() => {
    fetchAll();

    const channel = supabase
      .channel('admin-dash-v5')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'appointments' }, () => fetchAll())
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'appointments' }, () => fetchAll())
      .subscribe();

    const timer = setInterval(() => setNowMs(Date.now()), 30000);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(timer);
    };
  }, []);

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

  const mapAppts = (rows: any[]): AppointmentItem[] =>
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

  const callCustomer = (phone?: string) => {
    const cleaned = String(phone || '').replace(/[^\d+]/g, '');
    if (!cleaned) {
      Alert.alert('Telefon Bulunamadı', 'Bu randevu için kayıtlı telefon numarası yok.');
      return;
    }
    Linking.openURL(`tel:${cleaned}`).catch(() => {
      Alert.alert('Hata', 'Arama ekranı açılamadı.');
    });
  };

  const quickUpdateStatus = async (id: string, status: 'confirmed' | 'cancelled') => {
    const { error } = await supabase.from('appointments').update({ status }).eq('id', id);
    if (error) {
      Alert.alert('Hata', 'Randevu durumu güncellenemedi.');
      return;
    }
    fetchAll();
  };

  const fetchAll = async () => {
    const now = new Date();
    const todayStart = new Date(now); todayStart.setHours(0, 0, 0, 0);

    const fetchStart = new Date(todayStart);
    fetchStart.setDate(fetchStart.getDate() - 7);
    const fetchEnd = new Date(todayStart);
    fetchEnd.setDate(fetchEnd.getDate() + 8);
    fetchEnd.setHours(23, 59, 59, 999);

    const [pendingRes, apptsRes] = await Promise.all([
      supabase
        .from('appointments')
        .select('id, start_at, end_at, status, notes, service:services(name, price), customer:profiles!appointments_customer_id_fkey(full_name, phone)', { count: 'exact' })
        .eq('status', 'pending')
        .order('start_at')
        .limit(20),
      supabase
        .from('appointments')
        .select('id, start_at, end_at, status, notes, service:services(name, price), customer:profiles!appointments_customer_id_fkey(full_name, phone)')
        .gte('start_at', fetchStart.toISOString())
        .lte('start_at', fetchEnd.toISOString())
        .order('start_at'),
    ]);

    const mapped = mapAppts(apptsRes.data ?? []);
    const mappedPending = mapAppts(pendingRes.data ?? []);
    setPendingCount(pendingRes.count ?? mappedPending.length);
    setPendingAppts(mappedPending);
    setRangeAppts(mapped);
    setNowMs(Date.now());
    setLoading(false);
    setRefreshing(false);

    // Onaylı ve saati henüz gelmemiş randevular için yerel hatırlatıcı bildirimlerini kur
    const currentMs = Date.now();
    const upcomingConfirmed = mapped.filter(
      (a) => a.status === 'confirmed' && new Date(a.start_at).getTime() > currentMs
    );
    scheduleUpcomingAdminReminders(upcomingConfirmed);

    Animated.parallel([
      Animated.timing(fadeAnim,  { toValue: 1, duration: 400, useNativeDriver: true }),
      Animated.spring(slideAnim, { toValue: 0, tension: 90, friction: 14, useNativeDriver: true }),
    ]).start();
  };

  const handleRefresh = () => { setRefreshing(true); fetchAll(); };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.replace('/(auth)/login');
  };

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

  /* ─── Tarih sınırları & Özet Hesaplamaları ─── */
  const computed = useMemo(() => {
    const now = new Date(nowMs);
    const todayStart = new Date(now); todayStart.setHours(0, 0, 0, 0);
    const todayEnd   = new Date(now); todayEnd.setHours(23, 59, 59, 999);

    const tomorrowStart = new Date(todayStart); tomorrowStart.setDate(tomorrowStart.getDate() + 1);
    const tomorrowEnd   = new Date(todayEnd);   tomorrowEnd.setDate(tomorrowEnd.getDate() + 1);

    const weekStart = new Date(todayStart);
    const dayOfWeek = weekStart.getDay();
    const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    weekStart.setDate(weekStart.getDate() + diffToMon);
    weekStart.setHours(0, 0, 0, 0);
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekEnd.getDate() + 6);
    weekEnd.setHours(23, 59, 59, 999);

    const rolling7End = new Date(todayStart);
    rolling7End.setDate(rolling7End.getDate() + 7);
    rolling7End.setHours(23, 59, 59, 999);
    const upcomingRangeEnd = rolling7End > weekEnd ? rolling7End : weekEnd;

    const inRange = (a: AppointmentItem, start: Date, end: Date) => {
      const t = new Date(a.start_at).getTime();
      return t >= start.getTime() && t <= end.getTime();
    };
    const isUpcomingConfirmed = (a: AppointmentItem) =>
      a.status === 'confirmed' && new Date(a.start_at).getTime() > nowMs;

    const todayAll    = rangeAppts.filter((a) => inRange(a, todayStart, todayEnd) && a.status !== 'cancelled');
    const tomorrowAll = rangeAppts.filter((a) => inRange(a, tomorrowStart, tomorrowEnd) && a.status !== 'cancelled');
    const weekAll     = rangeAppts.filter((a) => inRange(a, todayStart, upcomingRangeEnd) && a.status !== 'cancelled');
    const revenueWeekAll = rangeAppts.filter((a) => inRange(a, weekStart, weekEnd) && a.status !== 'cancelled');

    const todayConfirmedUpcoming    = todayAll.filter(isUpcomingConfirmed);
    const tomorrowConfirmedUpcoming = tomorrowAll.filter(isUpcomingConfirmed);
    const weekConfirmedUpcoming     = weekAll.filter(isUpcomingConfirmed);

    // Önümüzdeki 2 saat (120 dk) içinde başlayacak onaylı randevular (Bildirim Bandı)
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

  const statusMap: Record<string, { label: string; color: string; bg: string }> = {
    pending:   { label: 'Bekliyor',   color: AMBER,    bg: 'rgba(245,158,11,0.14)' },
    confirmed: { label: 'Onaylı',     color: GREEN,    bg: 'rgba(34,197,94,0.14)' },
    completed: { label: 'Tamamlandı', color: BLUE,     bg: 'rgba(56,189,248,0.14)' },
    cancelled: { label: 'İptal',      color: RED,      bg: 'rgba(231,76,60,0.14)' },
    no_show:   { label: 'Gelmedi',    color: TEXT_SEC, bg: 'rgba(161,161,170,0.14)' },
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

  if (loading) {
    return (
      <LinearGradient colors={['#0a0a0c', '#0e0e12']} style={styles.loadingContainer}>
        <View style={styles.loadingInner}>
          <View style={styles.loadingIcon}>
            <Scissors color={RED} size={30} />
          </View>
          <ActivityIndicator size="large" color={RED} style={{ marginTop: 20 }} />
          <Text style={styles.loadingText}>Panel hazırlanıyor...</Text>
        </View>
      </LinearGradient>
    );
  }

  const primarySoon = computed.soonAlerts[0];

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={RED} />}
      showsVerticalScrollIndicator={false}
    >
      {/* Karşılama Kartı */}
      <Animated.View style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}>
        <LinearGradient colors={['#1c0d0d', '#111115']} style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerDate}>
              {new Date(nowMs).toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' })}
            </Text>
            <Text style={styles.headerTitle}>Hoş Geldin, Tuğrul Usta</Text>
            <Text style={styles.headerSub}>
              Bugün {computed.todayConfirmedUpcoming.length} • Yarın {computed.tomorrowConfirmedUpcoming.length} • Hafta {computed.weekConfirmedUpcoming.length} onaylı bekliyor
            </Text>
          </View>
          <TouchableOpacity
            style={styles.headerBtn}
            onPress={() => router.push('/(admin)/settings')}
            accessibilityLabel="Ayarlar"
          >
            <Settings color={TEXT_PRI} size={20} />
          </TouchableOpacity>
        </LinearGradient>
      </Animated.View>

      {/* Yaklaşan Randevu Hatırlatıcısı (Bildirim Tarzı — Önümüzdeki 2 saat) */}
      {primarySoon && (
        <Animated.View style={{ opacity: fadeAnim }}>
          <TouchableOpacity
            onPress={() => router.push('/(admin)/appointments')}
            activeOpacity={0.88}
            style={styles.reminderWrap}
          >
            <LinearGradient colors={['#0f291e', '#0a1913']} style={styles.reminderCard}>
              <View style={styles.reminderTop}>
                <View style={styles.reminderBadge}>
                  <BellRing color={GREEN} size={14} />
                  <Text style={styles.reminderBadgeText}>YAKLAŞAN RANDEVU HATIRLATICISI</Text>
                </View>
                <View style={styles.reminderTimerPill}>
                  <Text style={styles.reminderTimerText}>{getRemainingLabel(primarySoon.start_at)}</Text>
                </View>
              </View>

              <View style={styles.reminderBody}>
                <View style={styles.reminderTimeBox}>
                  <Text style={styles.reminderTime}>{formatTime(primarySoon.start_at)}</Text>
                  <Text style={styles.reminderTimeEnd}>{formatTime(primarySoon.end_at)}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.reminderName}>{primarySoon.customer_name}</Text>
                  <Text style={styles.reminderService}>{primarySoon.service_name}</Text>
                </View>
                {primarySoon.service_price > 0 && (
                  <Text style={styles.reminderPrice}>₺{primarySoon.service_price}</Text>
                )}
              </View>

              {computed.soonAlerts.length > 1 && (
                <View style={styles.reminderMoreRow}>
                  <Text style={styles.reminderMoreText}>
                    Sonraki: {computed.soonAlerts.slice(1, 3).map((a) => `${formatTime(a.start_at)} ${a.customer_name}`).join('  •  ')}
                  </Text>
                </View>
              )}
            </LinearGradient>
          </TouchableOpacity>
        </Animated.View>
      )}

      {/* Onay Bekleyen Talepler — Doğrudan Arama + Onay/Red */}
      {pendingCount > 0 && (
        <Animated.View style={{ opacity: fadeAnim }}>
          <View style={styles.sectionRow}>
            <Text style={[styles.sectionLabel, { color: AMBER }]}>
              ONAY BEKLEYEN TALEPLER ({pendingCount})
            </Text>
            <TouchableOpacity onPress={() => router.push('/(admin)/appointments')}>
              <Text style={styles.seeAll}>Tümü →</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.pendingList}>
            {pendingAppts.slice(0, 3).map((appt) => (
              <LinearGradient key={appt.id} colors={['#2a1212', '#170c0c']} style={styles.pendingCard}>
                <View style={styles.pendingTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.pendingName}>{appt.customer_name}</Text>
                    <Text style={styles.pendingMeta}>
                      {formatDayShort(appt.start_at)} • {formatTime(appt.start_at)} • {appt.service_name}
                    </Text>
                  </View>
                  {appt.service_price > 0 && (
                    <Text style={styles.pendingPrice}>₺{appt.service_price}</Text>
                  )}
                </View>

                <View style={styles.pendingActions}>
                  {appt.customer_phone ? (
                    <TouchableOpacity
                      style={styles.callActionBtn}
                      onPress={() => callCustomer(appt.customer_phone)}
                      activeOpacity={0.85}
                    >
                      <Phone color="#fff" size={15} />
                      <Text style={styles.callActionText}>Ara</Text>
                    </TouchableOpacity>
                  ) : null}
                  <TouchableOpacity
                    style={styles.rejectActionBtn}
                    onPress={() => quickUpdateStatus(appt.id, 'cancelled')}
                    activeOpacity={0.85}
                  >
                    <X color={RED} size={15} />
                    <Text style={[styles.quickActionText, { color: RED }]}>Reddet</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.approveActionBtn}
                    onPress={() => quickUpdateStatus(appt.id, 'confirmed')}
                    activeOpacity={0.85}
                  >
                    <Check color={GREEN} size={15} />
                    <Text style={[styles.quickActionText, { color: GREEN }]}>Onayla</Text>
                  </TouchableOpacity>
                </View>
              </LinearGradient>
            ))}
          </View>
        </Animated.View>
      )}

      {/* Onaylı & Saati Bekleyen Sayılar (Günlük / Yarın / Haftalık) */}
      <Animated.View style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}>
        <Text style={styles.sectionLabel}>ONAYLI &amp; SAATİ BEKLEYENLER</Text>
        <View style={styles.confirmedRow3}>

          <TouchableOpacity style={styles.confirmedColWrap} onPress={() => setActiveDayTab('today')} activeOpacity={0.82}>
            <View style={[styles.confirmedColCard, activeDayTab === 'today' && styles.statCardActiveRed]}>
              <View style={[styles.statIconSm, { backgroundColor: 'rgba(231,76,60,0.18)' }]}>
                <Calendar color={RED} size={18} />
              </View>
              <Text style={styles.confirmedColVal}>{computed.todayConfirmedUpcoming.length}</Text>
              <Text style={styles.confirmedColLabel}>Bugün</Text>
              <Text style={[styles.confirmedColSub, { color: GREEN }]}>
                {computed.todayConfirmedTotal} toplam
              </Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity style={styles.confirmedColWrap} onPress={() => setActiveDayTab('tomorrow')} activeOpacity={0.82}>
            <View style={[styles.confirmedColCard, activeDayTab === 'tomorrow' && styles.statCardActiveBlue]}>
              <View style={[styles.statIconSm, { backgroundColor: 'rgba(56,189,248,0.18)' }]}>
                <CalendarClock color={BLUE} size={18} />
              </View>
              <Text style={[styles.confirmedColVal, { color: BLUE }]}>{computed.tomorrowConfirmedUpcoming.length}</Text>
              <Text style={styles.confirmedColLabel}>Yarın</Text>
              <Text style={styles.confirmedColSub}>ertesi gün</Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity style={styles.confirmedColWrap} onPress={() => setActiveDayTab('week')} activeOpacity={0.82}>
            <View style={[styles.confirmedColCard, activeDayTab === 'week' && styles.statCardActiveGreen]}>
              <View style={[styles.statIconSm, { backgroundColor: 'rgba(34,197,94,0.18)' }]}>
                <BarChart2 color={GREEN} size={18} />
              </View>
              <Text style={[styles.confirmedColVal, { color: GREEN }]}>{computed.weekConfirmedUpcoming.length}</Text>
              <Text style={styles.confirmedColLabel}>Haftalık</Text>
              <Text style={styles.confirmedColSub}>kalan onaylı</Text>
            </View>
          </TouchableOpacity>

        </View>
      </Animated.View>

      {/* Günlük / Yarın / Haftalık Randevu Akışı */}
      <Animated.View style={{ opacity: fadeAnim }}>
        <View style={styles.sectionRow}>
          <Text style={styles.sectionLabel}>RANDEVU LİSTESİ</Text>
          <TouchableOpacity
            style={styles.filterToggleBtn}
            onPress={() => setOnlyUpcomingConfirmed((v) => !v)}
            activeOpacity={0.8}
          >
            <CheckCircle2 color={onlyUpcomingConfirmed ? GREEN : TEXT_SEC} size={13} />
            <Text style={[styles.filterToggleText, onlyUpcomingConfirmed && { color: GREEN }]}>
              {onlyUpcomingConfirmed ? 'Onaylı & Bekleyen' : 'Tümü'}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.dayTabBar}>
          <TouchableOpacity
            style={[styles.dayTab, activeDayTab === 'today' && styles.dayTabActive]}
            onPress={() => setActiveDayTab('today')}
            activeOpacity={0.85}
          >
            <Text style={[styles.dayTabText, activeDayTab === 'today' && styles.dayTabTextActive]}>
              Bugün ({onlyUpcomingConfirmed ? computed.todayConfirmedUpcoming.length : computed.todayAll.length})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.dayTab, activeDayTab === 'tomorrow' && styles.dayTabActiveBlue]}
            onPress={() => setActiveDayTab('tomorrow')}
            activeOpacity={0.85}
          >
            <Text style={[styles.dayTabText, activeDayTab === 'tomorrow' && styles.dayTabTextActive]}>
              Yarın ({onlyUpcomingConfirmed ? computed.tomorrowConfirmedUpcoming.length : computed.tomorrowAll.length})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.dayTab, activeDayTab === 'week' && styles.dayTabActiveGreen]}
            onPress={() => setActiveDayTab('week')}
            activeOpacity={0.85}
          >
            <Text style={[styles.dayTabText, activeDayTab === 'week' && styles.dayTabTextActive]}>
              Hafta ({onlyUpcomingConfirmed ? computed.weekConfirmedUpcoming.length : computed.weekAll.length})
            </Text>
          </TouchableOpacity>
        </View>

        {displayedAppts.length === 0 ? (
          <View style={styles.emptyCard}>
            <Calendar color={TEXT_MUT} size={34} />
            <Text style={styles.emptyText}>
              {onlyUpcomingConfirmed
                ? activeDayTab === 'today'
                  ? 'Bugün saati bekleyen onaylı randevu yok'
                  : activeDayTab === 'tomorrow'
                    ? 'Yarın için onaylı randevu yok'
                    : 'Bu hafta kalan onaylı randevu yok'
                : 'Bu aralıkta randevu kaydı yok'}
            </Text>
          </View>
        ) : (
          <View style={styles.apptList}>
            {displayedAppts.slice(0, 12).map((appt) => {
              const s = statusMap[appt.status] ?? statusMap.pending;
              const isFutureConfirmed =
                appt.status === 'confirmed' && new Date(appt.start_at).getTime() > nowMs;
              return (
                <TouchableOpacity
                  key={appt.id}
                  style={styles.apptCard}
                  onPress={() => router.push('/(admin)/appointments')}
                  activeOpacity={0.82}
                >
                  <View style={styles.apptTime}>
                    <Text style={styles.apptTimeMain}>{formatTime(appt.start_at)}</Text>
                    <Text style={styles.apptTimeEnd}>{formatTime(appt.end_at)}</Text>
                  </View>
                  <View style={[styles.apptBar, { backgroundColor: s.color }]} />
                  <View style={styles.apptContent}>
                    <Text style={styles.apptName} numberOfLines={1}>{appt.customer_name}</Text>
                    <Text style={styles.apptService} numberOfLines={1}>
                      {activeDayTab === 'week' ? `${formatDayShort(appt.start_at)} • ` : ''}
                      {appt.service_name}
                    </Text>
                  </View>
                  <View style={styles.apptRight}>
                    {isFutureConfirmed ? (
                      <View style={[styles.statusPill, { backgroundColor: 'rgba(34,197,94,0.16)' }]}>
                        <Text style={[styles.apptStatus, { color: GREEN }]}>
                          {getRemainingLabel(appt.start_at)}
                        </Text>
                      </View>
                    ) : (
                      <View style={[styles.statusPill, { backgroundColor: s.bg }]}>
                        <Text style={[styles.apptStatus, { color: s.color }]}>{s.label}</Text>
                      </View>
                    )}
                    <View style={styles.apptPriceCallRow}>
                      {appt.service_price > 0 && (
                        <Text style={styles.apptPrice}>₺{appt.service_price}</Text>
                      )}
                      {appt.customer_phone ? (
                        <TouchableOpacity
                          style={styles.miniCallBtn}
                          onPress={() => callCustomer(appt.customer_phone)}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <Phone color={BLUE} size={13} />
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </Animated.View>

      {/* Gelir Raporu */}
      <Animated.View style={{ opacity: fadeAnim }}>
        <Text style={styles.sectionLabel}>GELİR RAPORU</Text>
        <View style={styles.revenueRow}>
          <View style={styles.revenueCard}>
            <View style={styles.revenueHeader}>
              <View style={[styles.revenueIconWrap, { backgroundColor: 'rgba(34,197,94,0.15)' }]}>
                <DollarSign color={GREEN} size={18} />
              </View>
              <Text style={styles.revenueTitle}>BUGÜN</Text>
            </View>
            <Text style={[styles.revenueAmount, { color: GREEN }]}>
              ₺{computed.todayRevenue.toLocaleString('tr-TR')}
            </Text>
            <Text style={styles.revenueNote}>Tamamlanan işlemler</Text>
          </View>

          <View style={styles.revenueCard}>
            <View style={styles.revenueHeader}>
              <View style={[styles.revenueIconWrap, { backgroundColor: 'rgba(56,189,248,0.15)' }]}>
                <TrendingUp color={BLUE} size={18} />
              </View>
              <Text style={styles.revenueTitle}>BU HAFTA</Text>
            </View>
            <Text style={[styles.revenueAmount, { color: BLUE }]}>
              ₺{computed.weekRevenue.toLocaleString('tr-TR')}
            </Text>
            <Text style={styles.revenueNote}>Haftalık toplam ciro</Text>
          </View>
        </View>
      </Animated.View>

      {/* Hızlı İşlemler */}
      <Animated.View style={{ opacity: fadeAnim }}>
        <Text style={styles.sectionLabel}>HIZLI İŞLEMLER</Text>
        <View style={styles.menuGrid}>

          <TouchableOpacity style={styles.menuCard} onPress={() => router.push('/(admin)/appointments')} activeOpacity={0.85}>
            <View style={styles.menuInner}>
              <View style={[styles.menuIcon, { backgroundColor: 'rgba(231,76,60,0.16)' }]}>
                <Calendar color={RED} size={24} />
              </View>
              <Text style={styles.menuTitle}>Randevular</Text>
              <Text style={styles.menuSub}>Onayla, iptal et, düzenle</Text>
              {pendingCount > 0 && (
                <View style={styles.menuBadge}>
                  <Text style={styles.menuBadgeText}>{pendingCount}</Text>
                </View>
              )}
              <ChevronRight color={TEXT_MUT} size={16} style={styles.menuArrow} />
            </View>
          </TouchableOpacity>

          <TouchableOpacity style={styles.menuCard} onPress={() => router.push('/(admin)/calendar')} activeOpacity={0.85}>
            <View style={styles.menuInner}>
              <View style={[styles.menuIcon, { backgroundColor: 'rgba(56,189,248,0.15)' }]}>
                <Clock color={BLUE} size={24} />
              </View>
              <Text style={styles.menuTitle}>Takvim</Text>
              <Text style={styles.menuSub}>Gün &amp; hafta planı</Text>
              <ChevronRight color={TEXT_MUT} size={16} style={styles.menuArrow} />
            </View>
          </TouchableOpacity>

          <TouchableOpacity style={styles.menuCard} onPress={() => router.push('/(admin)/services')} activeOpacity={0.85}>
            <View style={styles.menuInner}>
              <View style={[styles.menuIcon, { backgroundColor: 'rgba(34,197,94,0.15)' }]}>
                <Scissors color={GREEN} size={24} />
              </View>
              <Text style={styles.menuTitle}>Hizmetler</Text>
              <Text style={styles.menuSub}>Fiyat &amp; süre güncelle</Text>
              <ChevronRight color={TEXT_MUT} size={16} style={styles.menuArrow} />
            </View>
          </TouchableOpacity>

          <TouchableOpacity style={styles.menuCard} onPress={() => router.push('/(admin)/settings')} activeOpacity={0.85}>
            <View style={styles.menuInner}>
              <View style={[styles.menuIcon, { backgroundColor: 'rgba(255,255,255,0.08)' }]}>
                <Settings color={TEXT_PRI} size={24} />
              </View>
              <Text style={styles.menuTitle}>Ayarlar</Text>
              <Text style={styles.menuSub}>Çalışma saatleri &amp; hesap</Text>
              <ChevronRight color={TEXT_MUT} size={16} style={styles.menuArrow} />
            </View>
          </TouchableOpacity>

        </View>
      </Animated.View>

      {/* Çıkış */}
      <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout} activeOpacity={0.8}>
        <LogOut color={RED} size={19} />
        <Text style={styles.logoutText}>Çıkış Yap</Text>
      </TouchableOpacity>

      <View style={{ height: 36 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0a0a0c' },
  content: { paddingBottom: 48 },

  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingInner: { alignItems: 'center' },
  loadingIcon: {
    width: 68, height: 68, borderRadius: 34,
    backgroundColor: 'rgba(231,76,60,0.14)', borderWidth: 1,
    borderColor: 'rgba(231,76,60,0.35)', justifyContent: 'center', alignItems: 'center',
  },
  loadingText: { color: TEXT_SEC, marginTop: 14, fontSize: 14, fontWeight: '600' },

  // Header
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 18, paddingTop: 18, paddingBottom: 20,
    borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.07)',
  },
  headerDate:  { color: RED, fontSize: 12, fontWeight: '700', textTransform: 'capitalize', marginBottom: 4 },
  headerTitle: { color: TEXT_PRI, fontSize: 22, fontWeight: '800', letterSpacing: -0.3 },
  headerSub:   { color: TEXT_SEC, fontSize: 12.5, marginTop: 4, fontWeight: '600' },
  headerBtn: {
    width: 44, height: 44, borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.07)', borderWidth: 1,
    borderColor: CARD_BDR, justifyContent: 'center', alignItems: 'center', marginLeft: 12,
  },

  // Reminder Banner (Upcoming soon)
  reminderWrap: { marginHorizontal: 16, marginTop: 16, borderRadius: 18, overflow: 'hidden' },
  reminderCard: {
    padding: 16, borderRadius: 18,
    borderWidth: 1.5, borderColor: 'rgba(34,197,94,0.45)',
  },
  reminderTop: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12,
  },
  reminderBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  reminderBadgeText: { color: GREEN, fontSize: 10.5, fontWeight: '800', letterSpacing: 0.7 },
  reminderTimerPill: {
    backgroundColor: 'rgba(34,197,94,0.2)', borderWidth: 1, borderColor: 'rgba(34,197,94,0.45)',
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999,
  },
  reminderTimerText: { color: '#bbf7d0', fontSize: 12, fontWeight: '800' },
  reminderBody: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  reminderTimeBox: {
    backgroundColor: 'rgba(34,197,94,0.14)', borderRadius: 12,
    paddingHorizontal: 12, paddingVertical: 8, alignItems: 'center',
    borderWidth: 1, borderColor: 'rgba(34,197,94,0.32)',
  },
  reminderTime:    { color: TEXT_PRI, fontSize: 15, fontWeight: '800' },
  reminderTimeEnd: { color: '#86efac', fontSize: 11, marginTop: 1 },
  reminderName:    { color: TEXT_PRI, fontSize: 16, fontWeight: '800' },
  reminderService: { color: '#cbd5e1', fontSize: 13, marginTop: 2 },
  reminderPrice:   { color: GREEN, fontSize: 16, fontWeight: '900' },
  reminderMoreRow: {
    marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: 'rgba(34,197,94,0.2)',
  },
  reminderMoreText: { color: '#86efac', fontSize: 12, fontWeight: '600' },

  // Pending request cards (call + approve/reject)
  pendingList: { paddingHorizontal: 16, gap: 10 },
  pendingCard: {
    borderRadius: 16, padding: 14,
    borderWidth: 1, borderColor: 'rgba(245,158,11,0.4)',
  },
  pendingTop: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  pendingName: { color: TEXT_PRI, fontSize: 15.5, fontWeight: '800' },
  pendingMeta: { color: '#fde68a', fontSize: 12.5, marginTop: 2, fontWeight: '600' },
  pendingPrice: { color: AMBER, fontSize: 15, fontWeight: '900' },
  pendingActions: { flexDirection: 'row', gap: 8 },
  callActionBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
    backgroundColor: '#0284c7', borderRadius: 10, paddingVertical: 9, paddingHorizontal: 14,
  },
  callActionText: { color: '#fff', fontSize: 12.5, fontWeight: '800' },
  rejectActionBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
    backgroundColor: 'rgba(231,76,60,0.14)', borderWidth: 1, borderColor: 'rgba(231,76,60,0.45)',
    borderRadius: 10, paddingVertical: 9,
  },
  approveActionBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
    backgroundColor: 'rgba(34,197,94,0.16)', borderWidth: 1, borderColor: 'rgba(34,197,94,0.45)',
    borderRadius: 10, paddingVertical: 9,
  },
  quickActionText: { fontSize: 12.5, fontWeight: '800' },

  // Sections
  sectionLabel: {
    color: TEXT_SEC, fontSize: 12, fontWeight: '800',
    letterSpacing: 0.9, textTransform: 'uppercase',
    marginHorizontal: 18, marginTop: 24, marginBottom: 12,
  },
  sectionRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginRight: 16,
  },
  seeAll: { color: RED, fontSize: 13, fontWeight: '700', marginTop: 12 },
  filterToggleBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    marginTop: 12, paddingHorizontal: 10, paddingVertical: 5,
    borderRadius: 999, backgroundColor: '#18181f',
    borderWidth: 1, borderColor: CARD_BDR,
  },
  filterToggleText: { color: TEXT_SEC, fontSize: 11.5, fontWeight: '700' },

  // 3-column confirmed summary (Bugün / Yarın / Haftalık)
  confirmedRow3: { flexDirection: 'row', gap: 8, paddingHorizontal: 16 },
  confirmedColWrap: { flex: 1 },
  confirmedColCard: {
    backgroundColor: CARD_BG, borderRadius: 16, padding: 13,
    borderWidth: 1, borderColor: CARD_BDR, alignItems: 'center',
  },
  statIconSm: { width: 34, height: 34, borderRadius: 10, justifyContent: 'center', alignItems: 'center', marginBottom: 8 },
  confirmedColVal: { color: TEXT_PRI, fontSize: 26, fontWeight: '900', lineHeight: 30 },
  confirmedColLabel: { color: TEXT_PRI, fontSize: 13, fontWeight: '800', marginTop: 4 },
  confirmedColSub: { color: TEXT_SEC, fontSize: 11, fontWeight: '600', marginTop: 2 },
  statCardActiveRed:   { borderColor: 'rgba(231,76,60,0.65)', backgroundColor: '#1b1214' },
  statCardActiveBlue:  { borderColor: 'rgba(56,189,248,0.65)', backgroundColor: '#111922' },
  statCardActiveGreen: { borderColor: 'rgba(34,197,94,0.65)', backgroundColor: '#101b14' },

  // Day Tabs
  dayTabBar: {
    flexDirection: 'row', gap: 6, marginHorizontal: 16, marginBottom: 12,
    backgroundColor: '#121216', padding: 5, borderRadius: 14,
    borderWidth: 1, borderColor: CARD_BDR,
  },
  dayTab: {
    flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center',
  },
  dayTabActive:      { backgroundColor: RED_BASE },
  dayTabActiveBlue:  { backgroundColor: '#0284c7' },
  dayTabActiveGreen: { backgroundColor: '#15803d' },
  dayTabText: { color: TEXT_SEC, fontSize: 12.5, fontWeight: '700' },
  dayTabTextActive: { color: '#fff', fontWeight: '800' },

  // Appointments
  emptyCard: {
    marginHorizontal: 16, backgroundColor: CARD_BG, borderRadius: 18,
    paddingVertical: 30, paddingHorizontal: 16, alignItems: 'center', gap: 10,
    borderWidth: 1, borderColor: CARD_BDR,
  },
  emptyText: { color: TEXT_SEC, fontSize: 13.5, fontWeight: '600', textAlign: 'center' },
  apptList: { paddingHorizontal: 16, gap: 9 },
  apptCard: {
    backgroundColor: CARD_BG, borderRadius: 16, padding: 14,
    flexDirection: 'row', alignItems: 'center', gap: 12,
    borderWidth: 1, borderColor: CARD_BDR,
  },
  apptTime:     { alignItems: 'center', minWidth: 46 },
  apptTimeMain: { color: TEXT_PRI, fontSize: 15, fontWeight: '800' },
  apptTimeEnd:  { color: TEXT_SEC, fontSize: 11, marginTop: 2 },
  apptBar:      { width: 3, height: 38, borderRadius: 2 },
  apptContent:  { flex: 1 },
  apptName:     { color: TEXT_PRI, fontSize: 15, fontWeight: '700' },
  apptService:  { color: TEXT_SEC, fontSize: 12, marginTop: 3 },
  apptRight:    { alignItems: 'flex-end', gap: 4 },
  statusPill:   { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  apptStatus:   { fontSize: 11, fontWeight: '800' },
  apptPriceCallRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  apptPrice:    { color: TEXT_PRI, fontSize: 13, fontWeight: '800' },
  miniCallBtn: {
    width: 26, height: 26, borderRadius: 8,
    backgroundColor: 'rgba(56,189,248,0.14)', borderWidth: 1, borderColor: 'rgba(56,189,248,0.35)',
    justifyContent: 'center', alignItems: 'center',
  },

  // Revenue
  revenueRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16 },
  revenueCard: {
    flex: 1, backgroundColor: CARD_BG, borderRadius: 18, padding: 16,
    borderWidth: 1, borderColor: CARD_BDR,
  },
  revenueHeader:   { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  revenueIconWrap: { width: 34, height: 34, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  revenueTitle:    { color: TEXT_SEC, fontSize: 11, fontWeight: '800', letterSpacing: 0.7 },
  revenueAmount:   { fontSize: 22, fontWeight: '900' },
  revenueNote:     { color: TEXT_MUT, fontSize: 12, marginTop: 4, fontWeight: '500' },

  // Menu grid
  menuGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 16 },
  menuCard: { width: (width - 42) / 2 },
  menuInner: {
    backgroundColor: CARD_BG, borderRadius: 18, padding: 16, minHeight: 118,
    borderWidth: 1, borderColor: CARD_BDR, position: 'relative',
  },
  menuIcon:  { width: 46, height: 46, borderRadius: 14, justifyContent: 'center', alignItems: 'center', marginBottom: 12 },
  menuTitle: { color: TEXT_PRI, fontSize: 15, fontWeight: '800', marginBottom: 3 },
  menuSub:   { color: TEXT_SEC, fontSize: 12, paddingRight: 16 },
  menuBadge: {
    position: 'absolute', top: 12, right: 12,
    backgroundColor: RED_BASE, borderRadius: 10, minWidth: 22, height: 22,
    justifyContent: 'center', alignItems: 'center', paddingHorizontal: 6,
  },
  menuBadgeText: { color: '#fff', fontSize: 11, fontWeight: '900' },
  menuArrow: { position: 'absolute', bottom: 14, right: 14 },

  // Logout
  logoutBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
    marginHorizontal: 16, marginTop: 26, paddingVertical: 15, borderRadius: 14,
    backgroundColor: 'rgba(231,76,60,0.1)', borderWidth: 1, borderColor: 'rgba(231,76,60,0.3)',
  },
  logoutText: { color: RED, fontSize: 15, fontWeight: '800' },
});
