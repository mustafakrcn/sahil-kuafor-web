'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard, Calendar, Users, Scissors,
  UserCog, LogOut, Bell,
} from 'lucide-react';
import { createSupabaseClient } from '../../lib/supabase/client';
import { useNotificationContext } from './NotificationProvider';

const navItems = [
  { href: '/dashboard',    icon: LayoutDashboard, label: 'Ana Sayfa',   mobileLabel: 'Ana Sayfa' },
  { href: '/appointments', icon: Calendar,        label: 'Randevular',  mobileLabel: 'Randevular' },
  { href: '/services',     icon: Scissors,        label: 'Hizmetler',   mobileLabel: 'Hizmetler' },
  { href: '/staff',        icon: UserCog,         label: 'Personel',    mobileLabel: 'Ekip' },
  { href: '/customers',    icon: Users,           label: 'Müşteriler',  mobileLabel: 'Müşteriler' },
];

export default function Sidebar() {
  const pathname = usePathname();
  const router   = useRouter();
  const supabase = createSupabaseClient();
  const { pendingCount } = useNotificationContext();

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.replace('/login');
  };

  return (
    <>
      {/* Masaüstü Sidebar (lg+) */}
      <aside className="hidden lg:flex fixed top-0 left-0 h-full w-64 bg-[#0e0e12] border-r border-white/[0.08] flex-col z-40">
        {/* Logo */}
        <div className="px-6 py-6 border-b border-white/[0.08]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="text-2xl">💈</span>
              <div>
                <p className="text-[#f8fafc] font-bold text-sm">Sahil Kuaför</p>
                <p className="text-[#a1a1aa] text-xs">Yönetici Paneli</p>
              </div>
            </div>
            {/* Bildirim zili */}
            <div className="relative">
              <Bell size={18} className={pendingCount > 0 ? 'text-[#e74c3c]' : 'text-[#71717a]'} />
              {pendingCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] bg-[#c0392b] text-white text-[9px] font-bold rounded-full flex items-center justify-center px-0.5 shadow-lg shadow-red-600/40 animate-bounce">
                  {pendingCount > 99 ? '99+' : pendingCount}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Pending randevu uyarı bandı */}
        {pendingCount > 0 && (
          <Link
            href="/appointments?filter=pending"
            className="mx-3 mt-3 flex items-center gap-2.5 px-3 py-2.5 bg-[#e74c3c]/12 border border-[#e74c3c]/30 rounded-xl text-[#fca5a5] hover:bg-[#e74c3c]/20 transition-all group"
          >
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#e74c3c] opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#e74c3c]" />
            </span>
            <span className="text-xs font-bold flex-1">
              {pendingCount} randevu onay bekliyor
            </span>
            <span className="text-xs text-[#e74c3c] group-hover:translate-x-0.5 transition-transform">→</span>
          </Link>
        )}

        {/* Nav */}
        <nav className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto">
          {navItems.map(({ href, icon: Icon, label }) => {
            const active = pathname === href || pathname.startsWith(href + '/');
            const isAppointments = href === '/appointments';
            return (
              <Link
                key={href}
                href={href}
                className={`
                  flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold
                  transition-all duration-150 relative
                  ${active
                    ? 'bg-[#c0392b]/20 text-[#e74c3c] border border-[#e74c3c]/35'
                    : 'text-[#a1a1aa] hover:text-[#f8fafc] hover:bg-white/[0.05]'
                  }
                `}
              >
                <Icon size={18} />
                {label}
                {isAppointments && pendingCount > 0 && (
                  <span className="ml-auto min-w-[20px] h-5 bg-[#c0392b] text-white text-[10px] font-bold rounded-full flex items-center justify-center px-1.5">
                    {pendingCount > 99 ? '99+' : pendingCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Logout */}
        <div className="p-3 border-t border-white/[0.08]">
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold
                       text-[#e74c3c] bg-[#e74c3c]/10 border border-[#e74c3c]/25 hover:bg-[#e74c3c]/20 transition-all"
          >
            <LogOut size={18} />
            Çıkış Yap
          </button>
        </div>
      </aside>

      {/* Mobil / iPhone PWA Alt Navigasyon Barı (< lg) */}
      <nav
        aria-label="Mobil Menü"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0e0e12]/95 backdrop-blur-xl border-t border-white/[0.09] px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
        <div className="flex items-center justify-around max-w-lg mx-auto">
          {navItems.map(({ href, icon: Icon, mobileLabel }) => {
            const active = pathname === href || pathname.startsWith(href + '/');
            const isAppointments = href === '/appointments';
            return (
              <Link
                key={href}
                href={href}
                className={`relative flex flex-col items-center justify-center py-1 px-2.5 rounded-xl min-w-[58px] transition-colors ${
                  active ? 'text-[#e74c3c]' : 'text-[#a1a1aa] active:text-[#f8fafc]'
                }`}
              >
                <div className={`p-1.5 rounded-xl transition-colors ${active ? 'bg-[#e74c3c]/15' : ''}`}>
                  <Icon size={20} />
                </div>
                <span className={`text-[10.5px] mt-0.5 ${active ? 'font-extrabold' : 'font-semibold'}`}>
                  {mobileLabel}
                </span>
                {isAppointments && pendingCount > 0 && (
                  <span className="absolute top-0.5 right-2 min-w-[16px] h-4 bg-[#c0392b] text-white text-[9.5px] font-black rounded-full flex items-center justify-center px-1">
                    {pendingCount > 99 ? '99+' : pendingCount}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
