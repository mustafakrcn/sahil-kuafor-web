import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createSupabaseServer } from '../../../lib/supabase/server';

const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const isRealServiceKey = serviceKey && !serviceKey.startsWith('dummy');

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  isRealServiceKey ? serviceKey! : anonKey,
  isRealServiceKey ? { auth: { autoRefreshToken: false, persistSession: false } } : {}
);

function parseExistingTokens(raw: string | null | undefined): string[] {
  if (!raw || typeof raw !== 'string') return [];
  const trimmed = raw.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('[')) {
    try {
      const arr = JSON.parse(trimmed);
      if (Array.isArray(arr)) {
        return arr
          .map((item) => (typeof item === 'string' ? item : JSON.stringify(item)))
          .filter(Boolean);
      }
    } catch { /* fallback */ }
  }
  return [trimmed];
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createSupabaseServer();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Yetkisiz' }, { status: 401 });
    }

    const body = await req.json();
    const { subscription } = body;
    if (!subscription || !subscription.endpoint) {
      return NextResponse.json({ error: 'Geçersiz abonelik' }, { status: 400 });
    }

    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('push_token')
      .eq('id', user.id)
      .single();

    const existing = parseExistingTokens(profile?.push_token);
    const filtered = existing.filter((tok) => {
      if (!tok.startsWith('{')) return true;
      try {
        const parsed = JSON.parse(tok);
        return parsed?.endpoint !== subscription.endpoint;
      } catch {
        return true;
      }
    });

    filtered.push(JSON.stringify(subscription));
    const merged = filtered.slice(-12);

    const { error } = await supabaseAdmin
      .from('profiles')
      .update({ push_token: JSON.stringify(merged) })
      .eq('id', user.id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, deviceCount: merged.length });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Bilinmeyen hata';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
