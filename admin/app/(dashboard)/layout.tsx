import Sidebar from '../../components/layout/Sidebar';
import NotificationProvider from '../../components/layout/NotificationProvider';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <NotificationProvider>
      <div className="flex min-h-screen bg-[#0a0a0c] text-[#f8fafc] overflow-x-hidden">
        <Sidebar />
        {/* Main content — mobilde alt tab bar payı, masaüstünde sidebar payı */}
        <main className="flex-1 lg:ml-64 min-h-screen overflow-y-auto pb-24 lg:pb-10">
          <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto">
            {children}
          </div>
        </main>
      </div>
    </NotificationProvider>
  );
}
