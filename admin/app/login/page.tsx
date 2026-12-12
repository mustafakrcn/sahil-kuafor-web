import { createSupabaseServer } from '../../lib/supabase/server';
import { redirect } from 'next/navigation';
import LoginForm from './LoginForm';

export default async function LoginPage() {
  const supabase = await createSupabaseServer();
  const { data: { user } } = await supabase.auth.getUser();

  if (user) {
    redirect('/dashboard');
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0a0a0c] text-[#f8fafc] px-4">
      <div className="bg-[#141418] p-7 sm:p-8 rounded-2xl border border-white/[0.09] w-full max-w-md shadow-2xl">
        <div className="flex flex-col items-center mb-6">
          <div className="w-16 h-16 rounded-2xl bg-[#c0392b]/15 border border-[#e74c3c]/35 flex items-center justify-center text-3xl mb-3">
            💈
          </div>
          <h1 className="text-2xl font-extrabold text-[#f8fafc] tracking-tight">Sahil Kuaför</h1>
          <p className="text-[#a1a1aa] text-sm mt-1">Yönetici Girişi</p>
        </div>
        <LoginForm />
      </div>
    </div>
  );
}
