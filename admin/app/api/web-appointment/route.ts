import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import * as webpush from 'web-push';

/* Service Role key ile bağlan — RLS'i tamamen bypass eder. */
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const anonKey    = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const isRealServiceKey = serviceKey && !serviceKey.startsWith('dummy');

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  isRealServiceKey ? serviceKey! : anonKey,
  isRealServiceKey
    ? { auth: { autoRefreshToken: false, persistSession: false } }
    : {}
);

/* CORS */
const corsHeaders = {
  'Access-Control-Allow-Origin': process.env.ALLOWED_ORIGIN || '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Max-Age': '86400',
};

export async function OPTIONS() {
  return NextResponse.json({}, { headers: corsHeaders });
}

/* ─── IP Bazlı Basit Rate Limit (15 dk içinde max 3 deneme) ─── */
const ipAttempts = new Map<string, number[]>();
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_ATTEMPTS = 3;

function checkIpRateLimit(ip: string): boolean {
  const now = Date.now();
  const list = (ipAttempts.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (list.length >= RATE_MAX_ATTEMPTS) {
    ipAttempts.set(ip, list);
    return false;
  }
  list.push(now);
  ipAttempts.set(ip, list);
  return true;
}

/* ─── Türkiye GSM Normalizasyonu & Sahte Numara Filtresi ─── */
function normalizeTrPhone(raw: string): string | null {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.startsWith('90') && digits.length === 12) {
    digits = '0' + digits.slice(2);
  } else if (digits.startsWith('5') && digits.length === 10) {
    digits = '0' + digits;
  }
  // Türkiye gerçek GSM operatör blokları: 050x, 053x, 054x, 055x, 056x
  if (!/^05[03456]\d{8}$/.test(digits)) {
    return null;
  }
  // Sahte / tekrarlayan / ardışık rakam desenlerini reddet (son 9 hane üzerinde kontrol)
  const tail = digits.slice(2);
  if (/^(\d)\1{8}$/.test(tail)) return null;         // 05555555555 gibi
  if (/(\d)\1{5,}/.test(tail)) return null;          // 6+ aynı rakam yan yana
  const seq = '01234567890123456789';
  const revSeq = '98765432109876543210';
  const sub7 = digits.slice(4); // son 7 hane
  if (seq.includes(sub7) || revSeq.includes(sub7)) return null;
  return digits;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { name, phone, date, time, service, notes, hp_field } = body;

    /* 0. Honeypot Bot Kontrolü */
    if (hp_field && String(hp_field).trim().length > 0) {
      return NextResponse.json(
        { error: 'İstek doğrulanamadı.' },
        { status: 400, headers: corsHeaders }
      );
    }

    /* 0a. IP Rate Limit */
    const clientIp =
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      req.headers.get('x-real-ip') ||
      'unknown';
    if (clientIp !== 'unknown' && !checkIpRateLimit(clientIp)) {
      return NextResponse.json(
        { error: 'Çok sık randevu denemesi yaptınız. Lütfen 15 dakika sonra tekrar deneyin.' },
        { status: 429, headers: corsHeaders }
      );
    }

    /* 1. Zorunlu alanlar & Ad Soyad kontrolü */
    const cleanName = String(name || '').trim();
    if (!cleanName || !phone || !date || !time || !service) {
      return NextResponse.json(
        { error: 'Zorunlu alanlar eksik: ad, telefon, tarih, saat ve hizmet gereklidir.' },
        { status: 400, headers: corsHeaders }
      );
    }
    if (cleanName.length < 2 || cleanName.length > 60 || !/[a-zA-ZçğıöşüÇĞİÖŞÜ]/.test(cleanName)) {
      return NextResponse.json(
        { error: 'Lütfen geçerli bir Ad Soyad girin.' },
        { status: 400, headers: corsHeaders }
      );
    }

    /* 1a. Sıkı Türkiye GSM Doğrulaması */
    const normalizedPhone = normalizeTrPhone(phone);
    if (!normalizedPhone) {
      return NextResponse.json(
        { error: 'Lütfen geçerli ve aktif bir Türkiye GSM numarası girin (05XX XXX XX XX).' },
        { status: 400, headers: corsHeaders }
      );
    }

    /* 2. TIMEZONE-AWARE tarih/saat hesabı (UTC+3) */
    const startAt = new Date(`${date}T${time}:00+03:00`);
    if (isNaN(startAt.getTime())) {
      return NextResponse.json({ error: 'Geçersiz tarih/saat formatı' }, { status: 400, headers: corsHeaders });
    }

    const nowUtc = new Date();
    if (startAt <= nowUtc) {
      return NextResponse.json(
        { error: 'Geçmiş bir tarih/saat için randevu oluşturamazsınız.' },
        { status: 400, headers: corsHeaders }
      );
    }

    const hour = parseInt(time.split(':')[0], 10);
    if (hour < 9 || hour >= 19) {
      return NextResponse.json(
        { error: 'Randevu saati 09:00–19:00 arasında olmalıdır.' },
        { status: 400, headers: corsHeaders }
      );
    }

    /* 2c. Hizmeti & süreyi DB'den çek (yoksa varsayılan map) */
    const { data: svcRow } = await supabaseAdmin
      .from('services')
      .select('id, duration_min, is_active')
      .ilike('name', service)
      .limit(1)
      .maybeSingle();

    if (svcRow && svcRow.is_active === false) {
      return NextResponse.json(
        { error: 'Seçtiğiniz hizmet şu an aktif değildir.' },
        { status: 400, headers: corsHeaders }
      );
    }

    const durationMap: Record<string, number> = {
      'Saç Kesim & Bakım':    45,
      'Sakal Şekillendirme':  30,
      'Saç Boyama':           90,
      'Yüz Maskesi & Bakım':  45,
      'Fön & Şekillendirme':  30,
      'Profesyonel Masaj':    30,
      'Saç + Sakal Kombo':    75,
    };
    const durationMin = svcRow?.duration_min ?? durationMap[service] ?? 60;
    const endAt = new Date(startAt.getTime() + durationMin * 60 * 1000);

    const closeTime = new Date(`${date}T20:00:00+03:00`);
    if (endAt > closeTime) {
      return NextResponse.json(
        { error: `Bu saatte "${service}" hizmeti (${durationMin} dk) iş saatleri dışına taşmaktadır. Lütfen daha erken bir saat seçin.` },
        { status: 400, headers: corsHeaders }
      );
    }

    /* 3. Saat çakışma (overlap) kontrolü */
    const { data: conflicting } = await supabaseAdmin
      .from('appointments')
      .select('id, start_at, end_at')
      .not('status', 'in', '("cancelled","no_show")')
      .lt('start_at', endAt.toISOString())
      .gt('end_at', startAt.toISOString())
      .limit(1);

    if (conflicting && conflicting.length > 0) {
      return NextResponse.json(
        { error: 'Bu saat dilimi zaten dolu. Lütfen farklı bir saat seçin.' },
        { status: 409, headers: corsHeaders }
      );
    }

    /* 4. Müşteri profilini bul veya oluştur (normalize edilmiş telefon ile) */
    let customerId: string | null = null;

    const { data: existingProfiles } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .eq('phone', normalizedPhone)
      .limit(1);

    if (existingProfiles && existingProfiles.length > 0) {
      customerId = existingProfiles[0].id;
      await supabaseAdmin.from('profiles').update({ full_name: cleanName }).eq('id', customerId);
    } else {
      const newId = crypto.randomUUID();
      const { data: newProfile, error: profileErr } = await supabaseAdmin
        .from('profiles')
        .insert({
          id: newId,
          full_name: cleanName,
          phone: normalizedPhone,
          role: 'customer',
        })
        .select('id')
        .single();

      if (profileErr) {
        console.error('[web-appointment] Profil hatası:', profileErr);
        return NextResponse.json({ error: 'Profil oluşturulamadı: ' + profileErr.message }, { status: 500, headers: corsHeaders });
      }
      customerId = newProfile.id;
    }

    /* 4a. Kara Liste (no_show) & Numara Başına Aktif Randevu Limiti (max 2) */
    const [noShowRes, activeApptsRes] = await Promise.all([
      supabaseAdmin
        .from('appointments')
        .select('id', { count: 'exact', head: true })
        .eq('customer_id', customerId)
        .eq('status', 'no_show'),
      supabaseAdmin
        .from('appointments')
        .select('id', { count: 'exact', head: true })
        .eq('customer_id', customerId)
        .in('status', ['pending', 'confirmed'])
        .gt('start_at', nowUtc.toISOString()),
    ]);

    if ((noShowRes.count ?? 0) > 0) {
      return NextResponse.json(
        { error: 'Önceki randevularınıza katılım sağlanamadığı için online randevu kısıtlanmıştır. Lütfen telefonla iletişime geçin: 0535 849 32 20.' },
        { status: 403, headers: corsHeaders }
      );
    }

    if ((activeApptsRes.count ?? 0) >= 2) {
      return NextResponse.json(
        { error: 'Bu telefon numarasına ait zaten 2 adet aktif randevu bulunmaktadır. Değişiklik için 0535 849 32 20 numaralı telefondan ulaşabilirsiniz.' },
        { status: 409, headers: corsHeaders }
      );
    }

    /* 5. Randevuyu kaydet + 4 haneli teyit kodu üret */
    const apptId = crypto.randomUUID();
    const confirmCode = String(Math.floor(1000 + Math.random() * 9000));
    const cleanNotes = String(notes || '').trim().slice(0, 300);

    const apptPayload: Record<string, unknown> = {
      id: apptId,
      customer_id: customerId,
      start_at: startAt.toISOString(),
      end_at: endAt.toISOString(),
      status: 'pending',
      notes: `[WEB] ${service} | ${cleanName} | ${normalizedPhone} | Kod:#${confirmCode}${cleanNotes ? ' | ' + cleanNotes : ''}`,
    };
    if (svcRow?.id) apptPayload.service_id = svcRow.id;

    const { error: apptErr } = await supabaseAdmin
      .from('appointments')
      .insert(apptPayload);

    if (apptErr) {
      console.error('[web-appointment] Randevu hatası:', apptErr);
      if (apptErr.code === '23P01' || apptErr.code === '23505') {
        return NextResponse.json(
          { error: 'Bu saat dilimi zaten dolu. Lütfen farklı bir saat seçin.' },
          { status: 409, headers: corsHeaders }
        );
      }
      return NextResponse.json({ error: apptErr.message }, { status: 500, headers: corsHeaders });
    }

    console.log('[web-appointment] ✅ Randevu oluşturuldu:', apptId, '| Kod:', confirmCode);

    /* 6. Adminlere Push Bildirimi Gönder (Expo Push API + iOS/Web Push) */
    try {
      const { data: admins } = await supabaseAdmin
        .from('profiles')
        .select('push_token')
        .in('role', ['admin', 'owner', 'staff'])
        .not('push_token', 'is', null);

      if (admins && admins.length > 0) {
        const expoTokensSet = new Set<string>();
        const webSubsMap = new Map<string, webpush.PushSubscription>();

        const collectToken = (tok: string) => {
          const t = tok.trim();
          if (!t) return;
          if (t.startsWith('[')) {
            try {
              const arr = JSON.parse(t);
              if (Array.isArray(arr)) {
                arr.forEach((item) => collectToken(typeof item === 'string' ? item : JSON.stringify(item)));
              }
            } catch { /* ignore */ }
            return;
          }
          if (t.startsWith('{')) {
            try {
              const parsed = JSON.parse(t);
              if (parsed?.endpoint) webSubsMap.set(parsed.endpoint, parsed);
            } catch { /* ignore */ }
          } else {
            expoTokensSet.add(t);
          }
        };

        for (const admin of admins) {
          if (admin.push_token) collectToken(admin.push_token);
        }

        const expoTokens = Array.from(expoTokensSet);
        const webSubs = Array.from(webSubsMap.values());

        const notifTitle = '💈 Yeni Randevu Talebi!';
        const notifBody = `${cleanName} — ${service} (${time})\n📞 ${normalizedPhone} • Kod:#${confirmCode}`;

        if (expoTokens.length > 0) {
          const messages = expoTokens.map((token) => ({
            to: token,
            sound: 'default',
            title: notifTitle,
            body: notifBody,
            data: { appointmentId: apptId },
            channelId: 'appointments',
          }));

          await fetch('https://exp.host/--/api/v2/push/send', {
            method: 'POST',
            headers: {
              'Accept': 'application/json',
              'Accept-encoding': 'gzip, deflate',
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(messages),
          });
        }

        const vapidPub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
        const vapidPriv = process.env.VAPID_PRIVATE_KEY;
        if (webSubs.length > 0 && vapidPub && vapidPriv) {
          webpush.setVapidDetails('mailto:admin@sahilkuafor.com', vapidPub, vapidPriv);
          const payload = JSON.stringify({
            title: notifTitle,
            body: notifBody,
            url: '/dashboard',
            tag: `appt-${apptId}`,
          });

          await Promise.allSettled(
            webSubs.map((sub) => webpush.sendNotification(sub, payload))
          );
        }

        console.log(`[web-appointment] ✅ Expo(${expoTokens.length}) + WebPush(${webSubs.length}) bildirimi gönderildi.`);
      }
    } catch (pushErr) {
      console.error('[web-appointment] Push bildirim hatası:', pushErr);
    }

    return NextResponse.json({
      success: true,
      confirmCode,
      appointment: {
        id: apptId,
        status: 'pending',
        start_at: startAt.toISOString(),
        phone: normalizedPhone,
      },
    }, { headers: corsHeaders });

  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Bilinmeyen hata';
    console.error('[web-appointment] Hata:', message);
    return NextResponse.json({ error: message }, { status: 500, headers: corsHeaders });
  }
}
