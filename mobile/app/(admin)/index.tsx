import React, { useEffect, useState, useRef, useMemo } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ActivityIndicator,
  ScrollView, RefreshControl, Animated, Dimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  Calendar, Scissors, ChevronRight, LogOut, Settings,
  Bell, TrendingUp, DollarSign, Clock,
  AlertCircle, BarChart2, CalendarClock, Sparkles,
} from 'lucide-react-native';
import { supabase } from '../../lib/supabase';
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

interface Stats {
  pending: number;
  todayTotal: number;
  confirmedToday: number;
  tomorrowTotal: number;
  tomorrowConfirmed: number;
  weekTotal: number;
  todayRevenue: number;
  weekRevenue: number;
}

interface AppointmentItem {
  id: string;
  start_at: string;
  end_at: string;
  status: string;
  customer_name: string;
  service_name: string;
  service_price: number;
}

export default function AdminDashboard() {
  const router = useRouter();
  const [stats, setStats] = useState<Stats>({
    pending: 0,
    todayTotal: 0,
    confirmedToday: 0,
    tomorrowTotal: 0,
    tomorrowConfirmed: 0,
    weekTotal: 0,
    todayRevenue: 0,
    weekRevenue: 0,
  });
  const [todayAppts, setTodayAppts] = useState<AppointmentItem[]>([]);
  const [tomorrowAppts, setTomorrowAppts] = useState<AppointmentItem[]>([]);
  const [activeDayTab, setActiveDayTab] = useState<'today' | 'tomorrow'>('today');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fadeAnim  = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(16)).current;

  useEffect(() => {
    fetchAll();

    const channel = supabase
      .channel('admin-dash-v4')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'appointments' }, () => fetchAll())
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'appointments' }, () => fetchAll())
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, []);

  const mapAppts = (rows: any[]): AppointmentItem[] =>
    (rows ?? []).map((a: any) => ({
      id: a.id,
      start_at: a.start_at,
      end_at: a.end_at,
      status: a.status,
      customer_name: a.customer_name || 'Misafir',
      service_name: a.service?.name || 'Hizmet',
      service_price: a.service?.price ?? 0,
    }));

  const fetchAll = async () => {
    const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
    const todayEnd   = new Date(); todayEnd.setHours(23, 59, 59, 999);

    const tomorrowStart = new Date(todayStart); tomorrowStart.setDate(tomorrowStart.getDate() + 1);
    const tomorrowEnd   = new Date(todayEnd);   tomorrowEnd.setDate(tomorrowEnd.getDate() + 1);

    const weekStart  = new Date();
    const dayOfWeek  = weekStart.getDay();
    const diffToMon  = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    weekStart.setDate(weekStart.getDate() + diffToMon);
    weekStart.setHours(0, 0, 0, 0);
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekEnd.getDate() + 6);
    weekEnd.setHours(23, 59, 59, 999);

    const [
      pendingRes,
      todayApptData,
      tomorrowApptData,
      weekRes,
      weekApptData,
    ] = await Promise.all([
      supabase.from('appointments').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('appointments')
        .select('id, start_at, end_at, status, customer_name, service:services(name, price)')
        .gte('start_at', todayStart.toISOString()).lte('start_at', todayEnd.toISOString())
        .order('start_at'),
      supabase.from('appointments')
        .select('id, start_at, end_at, status, customer_name, service:services(name, price)')
        .gte('start_at', tomorrowStart.toISOString()).lte('start_at', tomorrowEnd.toISOString())
        .order('start_at'),
      supabase.from('appointments').select('*', { count: 'exact', head: true })
        .gte('start_at', weekStart.toISOString()).lte('start_at', weekEnd.toISOString())
        .neq('status', 'cancelled'),
      supabase.from('appointments')
        .select('service:services(price)').eq('status', 'completed')
        .gte('start_at', weekStart.toISOString()).lte('start_at', weekEnd.toISOString()),
    ]);

    const todayRows    = (todayApptData.data ?? []).filter((a: any) => a.status !== 'cancelled');
    const tomorrowRows = (tomorrowApptData.data ?? []).filter((a: any) => a.status !== 'cancelled');

    const todayCompleted = (todayApptData.data ?? []).filter((a: any) => a.status === 'completed');
    const todayRev = todayCompleted.reduce((s: number, a: any) => s + (a.service?.price ?? 0), 0);
    const weekRev  = (weekApptData.data ?? []).reduce((s: number, a: any) => s + (a.service?.price ?? 0), 0);

    setStats({
      pending: pendingRes.count ?? 0,
      todayTotal: todayRows.length,
      confirmedToday: todayRows.filter((a: any) => a.status === 'confirmed').length,
      tomorrowTotal: tomorrowRows.length,
      tomorrowConfirmed: tomorrowRows.filter((a: any) => a.status === 'confirmed').length,
      weekTotal: weekRes.count ?? 0,
      todayRevenue: todayRev,
      weekRevenue: weekRev,
    });

    setTodayAppts(mapAppts(todayApptData.data ?? []));
    setTomorrowAppts(mapAppts(tomorrowApptData.data ?? []));
    setLoading(false);
    setRefreshing(false);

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

  const nextUpAppt = useMemo(() => {
    const now = Date.now();
    return todayAppts.find(
      (a) =>
        (a.status === 'confirmed' || a.status === 'pending') &&
        new Date(a.end_at).getTime() > now
    );
  }, [todayAppts]);

  const getNextCountdown = (startIso: string) => {
    const diffMin = Math.round((new Date(startIso).getTime() - Date.now()) / 60000);
    if (diffMin <= 0) return 'Şu an sırada';
    if (diffMin < 60) return `${diffMin} dk sonra`;
    const h = Math.floor(diffMin / 60);
    const m = diffMin % 60;
    return m > 0 ? `${h} sa ${m} dk sonra` : `${h} saat sonra`;
  };

  const statusMap: Record<string, { label: string; color: string; bg: string }> = {
    pending:   { label: 'Bekliyor',   color: AMBER,    bg: 'rgba(245,158,11,0.14)' },
    confirmed: { label: 'Onaylı',     color: GREEN,    bg: 'rgba(34,197,94,0.14)' },
    completed: { label: 'Tamamlandı', color: BLUE,     bg: 'rgba(56,189,248,0.14)' },
    cancelled: { label: 'İptal',      color: RED,      bg: 'rgba(231,76,60,0.14)' },
    no_show:   { label: 'Gelmedi',    color: TEXT_SEC, bg: 'rgba(161,161,170,0.14)' },
  };

  const displayedAppts = activeDayTab === 'today' ? todayAppts : tomorrowAppts;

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
              {new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' })}
            </Text>
            <Text style={styles.headerTitle}>Hoş Geldin, Tuğrul Usta</Text>
            <Text style={styles.headerSub}>
              Bugün {stats.todayTotal} • Yarın {stats.tomorrowTotal} randevun var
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

      {/* Onay Bekleyen Uyarı */}
      {stats.pending > 0 && (
        <Animated.View style={{ opacity: fadeAnim }}>
          <TouchableOpacity
            onPress={() => router.push('/(admin)/appointments')}
            activeOpacity={0.85}
            style={styles.urgentWrap}
          >
            <LinearGradient colors={['#451010', '#230808']} style={styles.urgentBanner}>
              <View style={styles.urgentIconWrap}>
                <Bell color="#fff" size={16} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.urgentText}>{stats.pending} randevu onayını bekliyor</Text>
                <Text style={styles.urgentSub}>Hızlıca onaylamak için dokun</Text>
              </View>
              <ChevronRight color="#fca5a5" size={20} />
            </LinearGradient>
          </TouchableOpacity>
        </Animated.View>
      )}

      {/* Sıradaki Randevu Spotlight */}
      {nextUpAppt && (
        <Animated.View style={{ opacity: fadeAnim }}>
          <TouchableOpacity
            onPress={() => router.push('/(admin)/appointments')}
            activeOpacity={0.88}
            style={styles.nextUpWrap}
          >
            <LinearGradient colors={['#191920', '#121216']} style={styles.nextUpCard}>
              <View style={styles.nextUpTop}>
                <View style={styles.nextUpBadge}>
                  <Sparkles color={RED} size={13} />
                  <Text style={styles.nextUpBadgeText}>SIRADAKİ RANDEVU</Text>
                </View>
                <Text style={styles.nextUpCountdown}>{getNextCountdown(nextUpAppt.start_at)}</Text>
              </View>
              <View style={styles.nextUpBody}>
                <View style={styles.nextUpTimeBox}>
                  <Text style={styles.nextUpTime}>{formatTime(nextUpAppt.start_at)}</Text>
                  <Text style={styles.nextUpTimeEnd}>{formatTime(nextUpAppt.end_at)}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.nextUpName}>{nextUpAppt.customer_name}</Text>
                  <Text style={styles.nextUpService}>{nextUpAppt.service_name}</Text>
                </View>
                {nextUpAppt.service_price > 0 && (
                  <Text style={styles.nextUpPrice}>₺{nextUpAppt.service_price}</Text>
                )}
              </View>
            </LinearGradient>
          </TouchableOpacity>
        </Animated.View>
      )}

      {/* Genel Bakış — 2×2 Net Özet */}
      <Animated.View style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}>
        <Text style={styles.sectionLabel}>GÜNLÜK ÖZET</Text>
        <View style={styles.statsGrid}>

          <TouchableOpacity style={styles.statCardWrap} onPress={() => setActiveDayTab('today')} activeOpacity={0.82}>
            <View style={[styles.statCard, activeDayTab === 'today' && styles.statCardActiveRed]}>
              <View style={[styles.statIcon, { backgroundColor: 'rgba(231,76,60,0.16)' }]}>
                <Calendar color={RED} size={20} />
              </View>
              <Text style={styles.statValue}>{stats.todayTotal}</Text>
              <Text style={styles.statLabel}>Bugünkü Randevu</Text>
              <Text style={[styles.statSub, { color: GREEN }]}>{stats.confirmedToday} onaylı</Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity style={styles.statCardWrap} onPress={() => setActiveDayTab('tomorrow')} activeOpacity={0.82}>
            <View style={[styles.statCard, activeDayTab === 'tomorrow' && styles.statCardActiveBlue]}>
              <View style={[styles.statIcon, { backgroundColor: 'rgba(56,189,248,0.16)' }]}>
                <CalendarClock color={BLUE} size={20} />
              </View>
              <Text style={[styles.statValue, { color: BLUE }]}>{stats.tomorrowTotal}</Text>
              <Text style={styles.statLabel}>Yarınki Randevu</Text>
              <Text style={[styles.statSub, { color: TEXT_SEC }]}>{stats.tomorrowConfirmed} onaylı</Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity style={styles.statCardWrap} onPress={() => router.push('/(admin)/appointments')} activeOpacity={0.82}>
            <View style={[styles.statCard, stats.pending > 0 && styles.statCardWarn]}>
              <View style={[styles.statIcon, { backgroundColor: stats.pending > 0 ? 'rgba(245,158,11,0.18)' : 'rgba(255,255,255,0.06)' }]}>
                <AlertCircle color={stats.pending > 0 ? AMBER : TEXT_SEC} size={20} />
              </View>
              <Text style={[styles.statValue, stats.pending > 0 && { color: AMBER }]}>{stats.pending}</Text>
              <Text style={styles.statLabel}>Onay Bekleyen</Text>
              <Text style={[styles.statSub, { color: stats.pending > 0 ? AMBER : TEXT_MUT }]}>
                {stats.pending > 0 ? 'İşlem bekliyor' : 'Hepsi güncel'}
              </Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity style={styles.statCardWrap} onPress={() => router.push('/(admin)/calendar')} activeOpacity={0.82}>
            <View style={styles.statCard}>
              <View style={[styles.statIcon, { backgroundColor: 'rgba(34,197,94,0.15)' }]}>
                <BarChart2 color={GREEN} size={20} />
              </View>
              <Text style={[styles.statValue, { color: GREEN }]}>{stats.weekTotal}</Text>
              <Text style={styles.statLabel}>Bu Hafta Toplam</Text>
              <Text style={styles.statSub}>aktif randevu</Text>
            </View>
          </TouchableOpacity>

        </View>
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
              ₺{stats.todayRevenue.toLocaleString('tr-TR')}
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
              ₺{stats.weekRevenue.toLocaleString('tr-TR')}
            </Text>
            <Text style={styles.revenueNote}>Haftalık toplam ciro</Text>
          </View>
        </View>
      </Animated.View>

      {/* Bugün / Yarın Sekmeli Randevu Akışı */}
      <Animated.View style={{ opacity: fadeAnim }}>
        <View style={styles.sectionRow}>
          <Text style={styles.sectionLabel}>RANDEVU AKIŞI</Text>
          <TouchableOpacity onPress={() => router.push('/(admin)/appointments')}>
            <Text style={styles.seeAll}>Tümünü Yönet →</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.dayTabBar}>
          <TouchableOpacity
            style={[styles.dayTab, activeDayTab === 'today' && styles.dayTabActive]}
            onPress={() => setActiveDayTab('today')}
            activeOpacity={0.85}
          >
            <Text style={[styles.dayTabText, activeDayTab === 'today' && styles.dayTabTextActive]}>
              Bugün ({todayAppts.length})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.dayTab, activeDayTab === 'tomorrow' && styles.dayTabActiveBlue]}
            onPress={() => setActiveDayTab('tomorrow')}
            activeOpacity={0.85}
          >
            <Text style={[styles.dayTabText, activeDayTab === 'tomorrow' && styles.dayTabTextActive]}>
              Yarın ({tomorrowAppts.length})
            </Text>
          </TouchableOpacity>
        </View>

        {displayedAppts.length === 0 ? (
          <View style={styles.emptyCard}>
            <Calendar color={TEXT_MUT} size={36} />
            <Text style={styles.emptyText}>
              {activeDayTab === 'today' ? 'Bugün için kayıtlı randevu yok' : 'Yarın için henüz randevu yok'}
            </Text>
          </View>
        ) : (
          <View style={styles.apptList}>
            {displayedAppts.slice(0, 8).map((appt) => {
              const s = statusMap[appt.status] ?? statusMap.pending;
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
                    <Text style={styles.apptService} numberOfLines={1}>{appt.service_name}</Text>
                  </View>
                  <View style={styles.apptRight}>
                    <View style={[styles.statusPill, { backgroundColor: s.bg }]}>
                      <Text style={[styles.apptStatus, { color: s.color }]}>{s.label}</Text>
                    </View>
                    {appt.service_price > 0 && (
                      <Text style={styles.apptPrice}>₺{appt.service_price}</Text>
                    )}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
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
              {stats.pending > 0 && (
                <View style={styles.menuBadge}>
                  <Text style={styles.menuBadgeText}>{stats.pending}</Text>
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
              <Text style={styles.menuSub}>Gün & hafta planı</Text>
              <ChevronRight color={TEXT_MUT} size={16} style={styles.menuArrow} />
            </View>
          </TouchableOpacity>

          <TouchableOpacity style={styles.menuCard} onPress={() => router.push('/(admin)/services')} activeOpacity={0.85}>
            <View style={styles.menuInner}>
              <View style={[styles.menuIcon, { backgroundColor: 'rgba(34,197,94,0.15)' }]}>
                <Scissors color={GREEN} size={24} />
              </View>
              <Text style={styles.menuTitle}>Hizmetler</Text>
              <Text style={styles.menuSub}>Fiyat & süre güncelle</Text>
              <ChevronRight color={TEXT_MUT} size={16} style={styles.menuArrow} />
            </View>
          </TouchableOpacity>

          <TouchableOpacity style={styles.menuCard} onPress={() => router.push('/(admin)/settings')} activeOpacity={0.85}>
            <View style={styles.menuInner}>
              <View style={[styles.menuIcon, { backgroundColor: 'rgba(255,255,255,0.08)' }]}>
                <Settings color={TEXT_PRI} size={24} />
              </View>
              <Text style={styles.menuTitle}>Ayarlar</Text>
              <Text style={styles.menuSub}>Çalışma saatleri & hesap</Text>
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
  headerSub:   { color: TEXT_SEC, fontSize: 13, marginTop: 4, fontWeight: '500' },
  headerBtn: {
    width: 44, height: 44, borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.07)', borderWidth: 1,
    borderColor: CARD_BDR, justifyContent: 'center', alignItems: 'center', marginLeft: 12,
  },

  // Urgent banner
  urgentWrap: { marginHorizontal: 16, marginTop: 16, borderRadius: 16, overflow: 'hidden' },
  urgentBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 16, paddingVertical: 14,
    borderWidth: 1, borderColor: 'rgba(231,76,60,0.45)', borderRadius: 16,
  },
  urgentIconWrap: {
    width: 34, height: 34, borderRadius: 10,
    backgroundColor: RED_BASE, justifyContent: 'center', alignItems: 'center',
  },
  urgentText: { color: '#fff', fontSize: 14, fontWeight: '800' },
  urgentSub:  { color: '#fca5a5', fontSize: 12, marginTop: 1 },

  // Next Up Spotlight
  nextUpWrap: { marginHorizontal: 16, marginTop: 14, borderRadius: 18, overflow: 'hidden' },
  nextUpCard: {
    padding: 16, borderRadius: 18,
    borderWidth: 1, borderColor: 'rgba(231,76,60,0.32)',
  },
  nextUpTop: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12,
  },
  nextUpBadge: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  nextUpBadgeText: { color: RED, fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  nextUpCountdown: { color: TEXT_PRI, fontSize: 12, fontWeight: '700', backgroundColor: 'rgba(255,255,255,0.08)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  nextUpBody: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  nextUpTimeBox: {
    backgroundColor: 'rgba(231,76,60,0.14)', borderRadius: 12,
    paddingHorizontal: 12, paddingVertical: 8, alignItems: 'center',
    borderWidth: 1, borderColor: 'rgba(231,76,60,0.28)',
  },
  nextUpTime:    { color: TEXT_PRI, fontSize: 15, fontWeight: '800' },
  nextUpTimeEnd: { color: TEXT_SEC, fontSize: 11, marginTop: 1 },
  nextUpName:    { color: TEXT_PRI, fontSize: 16, fontWeight: '800' },
  nextUpService: { color: TEXT_SEC, fontSize: 13, marginTop: 2 },
  nextUpPrice:   { color: GREEN, fontSize: 16, fontWeight: '900' },

  // Sections
  sectionLabel: {
    color: TEXT_SEC, fontSize: 12, fontWeight: '800',
    letterSpacing: 0.9, textTransform: 'uppercase',
    marginHorizontal: 18, marginTop: 24, marginBottom: 12,
  },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  seeAll: { color: RED, fontSize: 13, fontWeight: '700', marginRight: 18, marginTop: 12 },

  // Stats grid
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 16 },
  statCardWrap: { width: (width - 42) / 2 },
  statCard: {
    backgroundColor: CARD_BG, borderRadius: 18, padding: 16,
    borderWidth: 1, borderColor: CARD_BDR, minHeight: 132,
  },
  statCardActiveRed:  { borderColor: 'rgba(231,76,60,0.55)', backgroundColor: '#191214' },
  statCardActiveBlue: { borderColor: 'rgba(56,189,248,0.55)', backgroundColor: '#11171e' },
  statCardWarn:       { borderColor: 'rgba(245,158,11,0.45)', backgroundColor: '#1a150e' },
  statIcon: { width: 40, height: 40, borderRadius: 12, justifyContent: 'center', alignItems: 'center', marginBottom: 12 },
  statValue: { color: TEXT_PRI, fontSize: 30, fontWeight: '900', lineHeight: 34 },
  statLabel: { color: TEXT_PRI, fontSize: 13, fontWeight: '700', marginTop: 6 },
  statSub:   { color: TEXT_SEC, fontSize: 12, fontWeight: '600', marginTop: 3 },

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

  // Day Tabs
  dayTabBar: {
    flexDirection: 'row', gap: 8, marginHorizontal: 16, marginBottom: 12,
    backgroundColor: '#121216', padding: 5, borderRadius: 14,
    borderWidth: 1, borderColor: CARD_BDR,
  },
  dayTab: {
    flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center',
  },
  dayTabActive: { backgroundColor: RED_BASE },
  dayTabActiveBlue: { backgroundColor: '#0284c7' },
  dayTabText: { color: TEXT_SEC, fontSize: 13, fontWeight: '700' },
  dayTabTextActive: { color: '#fff', fontWeight: '800' },

  // Appointments
  emptyCard: {
    marginHorizontal: 16, backgroundColor: CARD_BG, borderRadius: 18,
    paddingVertical: 32, alignItems: 'center', gap: 10,
    borderWidth: 1, borderColor: CARD_BDR,
  },
  emptyText: { color: TEXT_SEC, fontSize: 14, fontWeight: '600' },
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
  apptPrice:    { color: TEXT_PRI, fontSize: 13, fontWeight: '800' },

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
