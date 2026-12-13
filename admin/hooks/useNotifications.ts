'use client';

import { useState, useCallback } from 'react';

export type NotificationToastData = {
  id: string;
  appointmentId: string;
  customerName: string;
  serviceName: string;
  staffName: string;
  startAt: string;
  endAt: string;
  notes?: string;
  createdAt: number;
};

export function useNotifications() {
  const [pendingCount, setPendingCount] = useState(0);
  const [toasts, setToasts] = useState<NotificationToastData[]>([]);

  const setPending = useCallback((count: number) => {
    setPendingCount(count);
  }, []);

  const incrementPending = useCallback(() => {
    setPendingCount((prev) => prev + 1);
  }, []);

  const addToast = useCallback((toast: NotificationToastData) => {
    setToasts((prev) => [toast, ...prev].slice(0, 5));
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const playNotificationSound = useCallback(() => {
    if (typeof window === 'undefined') return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;

      [880, 1174.66].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.14);
        gain.gain.setValueAtTime(0.001, now + idx * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.14 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.25);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.14);
        osc.stop(now + idx * 0.14 + 0.26);
      });
    } catch {
      // Kullanıcı etkileşimi olmadan ses çalamazsa sessiz geç
    }
  }, []);

  const requestBrowserPermission = useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined' || !('Notification' in window)) return false;
    if (Notification.permission === 'granted') return true;
    if (Notification.permission === 'denied') return false;
    try {
      const result = await Notification.requestPermission();
      return result === 'granted';
    } catch {
      return false;
    }
  }, []);

  const sendBrowserNotification = useCallback(
    async (title: string, body: string, tag?: string) => {
      if (typeof window === 'undefined' || !('Notification' in window)) return;
      if (Notification.permission !== 'granted') return;

      const options: NotificationOptions = {
        body,
        icon: '/icon-192.png',
        badge: '/icon-192.png',
        tag: tag ?? 'appointment',
      };

      try {
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.ready;
          if (reg && reg.showNotification) {
            await reg.showNotification(title, options);
            return;
          }
        }
        new Notification(title, options);
      } catch {
        // iOS'ta SW yoksa güvenli yoksay
      }
    },
    []
  );

  return {
    pendingCount,
    setPending,
    incrementPending,
    toasts,
    addToast,
    removeToast,
    playNotificationSound,
    requestBrowserPermission,
    sendBrowserNotification,
  };
}
