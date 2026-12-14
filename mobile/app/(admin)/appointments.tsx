import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Alert, RefreshControl, Linking } from 'react-native';
import { supabase } from '../../lib/supabase';
import { format, parseISO } from 'date-fns';
import { tr } from 'date-fns/locale';
import { Check, X, Phone } from 'lucide-react-native';

export default function AdminAppointments() {
  const [appointments, setAppointments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    fetchAppointments();
  }, []);

  const fetchAppointments = async () => {
    const { data } = await supabase
      .from('appointments')
      .select(`
        *,
        service:services(name),
        customer:profiles!appointments_customer_id_fkey(full_name, phone)
      `)
      .order('created_at', { ascending: false });

    setAppointments(data || []);
    setLoading(false);
    setRefreshing(false);
  };

  const handleRefresh = () => {
    setRefreshing(true);
    fetchAppointments();
  };

  const updateStatus = async (id: string, newStatus: string) => {
    const { error } = await supabase
      .from('appointments')
      .update({ status: newStatus })
      .eq('id', id);

    if (error) {
      Alert.alert('Hata', 'İşlem başarısız oldu.');
    } else {
      fetchAppointments();
    }
  };

  if (loading) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color="#c0392b" />
      </View>
    );
  }

  const pendingAppts = appointments.filter(a => a.status === 'pending');
  const otherAppts = appointments.filter(a => a.status !== 'pending');

  return (
    <ScrollView 
      style={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor="#c0392b" />}
    >
      {pendingAppts.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Onay Bekleyenler ({pendingAppts.length})</Text>
          {pendingAppts.map(appt => (
            <AdminAppointmentCard key={appt.id} appt={appt} onUpdate={updateStatus} isPending />
          ))}
        </View>
      )}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Diğer Randevular</Text>
        {otherAppts.length === 0 ? (
          <Text style={styles.emptyText}>Kayıt bulunamadı.</Text>
        ) : (
          otherAppts.map(appt => (
            <AdminAppointmentCard key={appt.id} appt={appt} onUpdate={updateStatus} />
          ))
        )}
      </View>
    </ScrollView>
  );
}

function AdminAppointmentCard({ appt, onUpdate, isPending = false }: { appt: any, onUpdate: (id: string, status: string) => void, isPending?: boolean }) {
  const start = parseISO(appt.start_at);
  let customerName = appt.customer?.full_name || 'Misafir';
  let customerPhone = appt.customer?.phone || '';
  if (typeof appt.notes === 'string' && appt.notes.startsWith('[WEB]')) {
    const parts = appt.notes.split('|').map((s: string) => s.trim());
    if (parts[1]) customerName = parts[1];
    if (parts[2]) customerPhone = parts[2];
  }

  const handleCall = () => {
    const cleaned = String(customerPhone).replace(/[^\d+]/g, '');
    if (!cleaned) {
      Alert.alert('Telefon Yok', 'Bu müşteri için kayıtlı telefon numarası bulunamadı.');
      return;
    }
    Linking.openURL(`tel:${cleaned}`).catch(() => {
      Alert.alert('Hata', 'Telefon arama ekranı açılamadı.');
    });
  };

  let statusColor = '#888';
  let statusText = 'Bilinmiyor';

  if (appt.status === 'pending') { statusColor = '#eab308'; statusText = 'Bekliyor'; }
  if (appt.status === 'confirmed') { statusColor = '#22c55e'; statusText = 'Onaylı'; }
  if (appt.status === 'completed') { statusColor = '#3b82f6'; statusText = 'Tamamlandı'; }
  if (appt.status === 'cancelled') { statusColor = '#ef4444'; statusText = 'İptal'; }

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.customerName}>{customerName}</Text>
        <Text style={[styles.statusBadge, { color: statusColor }]}>{statusText}</Text>
      </View>

      <Text style={styles.serviceName}>{appt.service?.name}</Text>
      
      <View style={styles.dateTimeRow}>
        <Text style={styles.dateTimeText}>{format(start, 'd MMM EEEE, HH:mm', { locale: tr })}</Text>
        {customerPhone ? (
          <TouchableOpacity style={styles.phoneChip} onPress={handleCall} activeOpacity={0.8}>
            <Phone color="#38bdf8" size={13} />
            <Text style={styles.phoneChipText}>{customerPhone}</Text>
          </TouchableOpacity>
        ) : (
          <Text style={styles.phoneText}>Telefon yok</Text>
        )}
      </View>

      {appt.notes && (
        <View style={styles.notesContainer}>
          <Text style={styles.notesText}>{appt.notes}</Text>
        </View>
      )}

      {isPending && (
        <View style={styles.actionRow}>
          <TouchableOpacity style={[styles.actionBtn, { backgroundColor: '#ef444420', borderColor: '#ef4444' }]} onPress={() => onUpdate(appt.id, 'cancelled')}>
            <X color="#ef4444" size={18} />
            <Text style={[styles.actionText, { color: '#ef4444' }]}>Reddet</Text>
          </TouchableOpacity>

          {customerPhone ? (
            <TouchableOpacity style={[styles.actionBtn, { backgroundColor: '#0284c725', borderColor: '#38bdf8' }]} onPress={handleCall}>
              <Phone color="#38bdf8" size={18} />
              <Text style={[styles.actionText, { color: '#38bdf8' }]}>Ara</Text>
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity style={[styles.actionBtn, { backgroundColor: '#22c55e20', borderColor: '#22c55e' }]} onPress={() => onUpdate(appt.id, 'confirmed')}>
            <Check color="#22c55e" size={18} />
            <Text style={[styles.actionText, { color: '#22c55e' }]}>Onayla</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0a0a0a',
  },
  section: {
    padding: 20,
  },
  sectionTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 16,
  },
  emptyText: {
    color: '#666',
    fontStyle: 'italic',
  },
  card: {
    backgroundColor: '#1a1a1a',
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  customerName: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  statusBadge: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  serviceName: {
    color: '#c0392b',
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 12,
  },
  dateTimeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.05)',
  },
  dateTimeText: {
    color: '#aaa',
    fontSize: 13,
  },
  phoneText: {
    color: '#aaa',
    fontSize: 13,
  },
  phoneChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(56,189,248,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(56,189,248,0.35)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  phoneChipText: {
    color: '#38bdf8',
    fontSize: 12.5,
    fontWeight: '700',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  actionText: {
    fontWeight: '600',
    fontSize: 14,
  },
  notesContainer: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.05)',
  },
  notesText: {
    color: '#ccc',
    fontSize: 13,
    fontStyle: 'italic',
    lineHeight: 18,
  }
});
