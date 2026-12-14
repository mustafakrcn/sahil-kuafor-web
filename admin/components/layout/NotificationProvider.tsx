'use client';

import React, { createContext, useContext, useEffect, useCallback, useState } from 'react';
import { createPortal } from 'react-dom';
import { createSupabaseClient } from '../../lib/supabase/client';
import { useNotifications, type NotificationToastData } from '../../hooks/useNotifications';
import NotificationToast from '../ui/NotificationToast';

export type PushStatus = 'loading' | 'granted' | 'prompt' | 'denied' | 'needs-ios-install' | 'unsupported';

type NotificationContextValue = {
  pendingCount: number;
  pushStatus: PushStatus;
  enablePushNotifications: () => Promise<boolean>;
};

const NotificationContext = createContext<NotificationContextValue>({
  pendingCount: 0,
  pushStatus: 'loading',
  enablePushNotifications: async () => false,
});

export function useNotificationContext() {
  return useContext(NotificationContext);
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export default function NotificationProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = createSupabaseClient();
  const [isMounted, setIsMounted] = useState(false);
  const [pushStatus, setPushStatus] = useState<PushStatus>('loading');

  const {
    pendingCount,
    setPending,
    incrementPending,
    toasts,
    addToast,
    removeToast,
    playNotificationSound,
    requestBrowserPermission,
    sendBrowserNotification,
  } = useNotifications();

  const subscribeToWebPush = useCallback(async () => {
    try {
      if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
        return false;
      }
      const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!vapidKey) return false;

      const reg = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;

      let subscription = await reg.pushManager.getSubscription();
      if (!subscription) {
        subscription = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidKey),
        });
      }

      await fetch('/api/push-subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscription }),
      });

      return true;
    } catch (err) {
      console.warn('[WebPush] Abonelik oluşturulamadı:', err);
      return false;
    }
  }, []);

  const detectPushStatus = useCallback((): PushStatus => {
    if (typeof window === 'undefined') return 'loading';
    const ua = window.navigator.userAgent || '';
    const isIOS = /iPad|iPhone|iPod/.test(ua);
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;

    if (isIOS && !isStandalone) {
      return 'needs-ios-install';
    }
    if (!('Notification' in window) || !('serviceWorker' in navigator)) {
      return 'unsupported';
    }
    if (Notification.permission === 'granted') return 'granted';
    if (Notification.permission === 'denied') return 'denied';
    return 'prompt';
  }, []);

  const enablePushNotifications = useCallback(async () => {
    const granted = await requestBrowserPermission();
    if (!granted) {
      setPushStatus(detectPushStatus());
      return false;
    }
    await subscribeToWebPush();
    setPushStatus('granted');
    return true;
  }, [requestBrowserPermission, subscribeToWebPush, detectPushStatus]);

  useEffect(() => {
    setIsMounted(true);
    const status = detectPushStatus();
    setPushStatus(status);
    if (status === 'granted') {
      subscribeToWebPush();
    } else if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, [detectPushStatus, subscribeToWebPush]);

  const fetchPendingCount = useCallback(async () => {
    const { count } = await supabase
      .from('appointments')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'pending');
    setPending(count ?? 0);
  }, [supabase, setPending]);

  const buildToast = useCallback(
    async (appointmentId: string): Promise<NotificationToastData | null> => {
      const { data, error } = await supabase
        .from('appointments')
        .select(
          `id, start_at, end_at, notes, status,
           customer:profiles!appointments_customer_id_fkey(full_name),
           staff(profiles(full_name)),
           services(name)`
        )
        .eq('id', appointmentId)
        .single();

      if (error || !data) return null;

      let customerName = (data.customer as any)?.full_name || 'Misafir';
      if (typeof data.notes === 'string' && data.notes.startsWith('[WEB]')) {
        const parts = data.notes.split('|').map((s: string) => s.trim());
        if (parts[1]) customerName = parts[1];
      }

      return {
        id: crypto.randomUUID(),
        appointmentId: data.id,
        customerName,
        serviceName: (data.services as any)?.name ?? '',
        staffName: (data.staff as any)?.profiles?.full_name ?? '',
        startAt: data.start_at,
        endAt: data.end_at,
        notes: data.notes ?? '',
        createdAt: Date.now(),
      };
    },
    [supabase]
  );

  useEffect(() => {
    fetchPendingCount();

    const channel = supabase
      .channel('notification-provider-channel')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'appointments' },
        async (payload) => {
          if (payload.new?.status !== 'pending') return;

          incrementPending();
          playNotificationSound();

          const toast = await buildToast(payload.new.id);
          if (toast) {
            addToast(toast);
            sendBrowserNotification(
              '💈 Yeni Randevu!',
              `${toast.customerName} — ${toast.serviceName}`,
              toast.appointmentId
            );
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'appointments' },
        () => {
          fetchPendingCount();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [
    supabase,
    fetchPendingCount,
    buildToast,
    addToast,
    incrementPending,
    playNotificationSound,
    sendBrowserNotification,
  ]);

  return (
    <NotificationContext.Provider value={{ pendingCount, pushStatus, enablePushNotifications }}>
      {children}

      {/* Toast portal — mobilde üstte, masaüstünde sağ altta */}
      {isMounted &&
        createPortal(
          <div
            className="fixed top-4 left-3 right-3 sm:left-auto sm:top-auto sm:bottom-6 sm:right-6 z-[9999] flex flex-col gap-3 items-stretch sm:items-end pointer-events-none"
            aria-live="polite"
          >
            {toasts.map((toast) => (
              <div key={toast.id} className="pointer-events-auto">
                <NotificationToast toast={toast} onRemove={removeToast} />
              </div>
            ))}
          </div>,
          document.body
        )}
    </NotificationContext.Provider>
  );
}
