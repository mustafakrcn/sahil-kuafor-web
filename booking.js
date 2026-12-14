/* ════════════════════════════════════════════════════════════
   Sahil Kuaför — Web Sitesi Randevu Formu v6
   ✅ UTC+3 timezone-aware
   ✅ Duration-aware overlap detection
   ✅ Geçmiş saat engeli
   ✅ Servis değişiminde saat yeniden hesaplama
   ✅ DB'den dinamik hizmet listesi (is_active kontrolü)
   ✅ Randevu alınmış (dolu) saatlerin otomatik gizlenmesi
   ✅ Supabase Realtime ile anlık saat güncellemesi
   ════════════════════════════════════════════════════════════ */

/* API URL'si Vercel rewrites (vercel.json) üzerinden yönlendiriliyor (CORS bypass) */
const API_BASE = '';

const SUPABASE_URL = 'https://xdbsuikweiqarwaxrmwf.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhkYnN1aWt3ZWlxYXJ3YXhybXdmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODkwNjYxMTAsImV4cCI6MjEwNDY0MjExMH0.J6-MZ-gYXxO2xAhA8GBs63t1-kEM73RjRyesCMYiotA';
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

/* Hizmet süreleri (dakika) — DB'den dinamik doldurulur, başlangıç için fallback */
let DURATION_MAP = {
  'Saç Kesim & Bakım': 45,
  'Sakal Şekillendirme': 30,
  'Saç Boyama': 90,
  'Yüz Maskesi & Bakım': 45,
  'Fön & Şekillendirme': 30,
  'Profesyonel Masaj': 30,
  'Saç + Sakal Kombo': 75,
};

/* Tüm olası saat dilimleri */
const ALL_TIME_SLOTS = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30',
  '12:00', '12:30', '13:00', '13:30', '14:00', '14:30',
  '15:00', '15:30', '16:00', '16:30', '17:00', '17:30', '18:00', '18:30'];

/* ──── Form elementleri ──── */
const form = document.getElementById('appointmentForm');
const successBox = document.getElementById('formSuccess');
const submitBtn = document.getElementById('submitBtn');
const dateInput = document.getElementById('date');
const timeSelect = document.getElementById('time');
const serviceSelect = document.getElementById('service');
const timeHint = document.getElementById('timeHint');

/* ──── Min tarih: bugün ──── */
function setMinDate() {
  const today = new Date();
  const yyyy = today.getFullYear();
  const mm = String(today.getMonth() + 1).padStart(2, '0');
  const dd = String(today.getDate()).padStart(2, '0');
  dateInput.min = `${yyyy}-${mm}-${dd}`;
}
setMinDate();

/* ──── Hizmet Kartları Yardımcıları ──── */
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getServiceIcon(name) {
  const n = (name || '').toLowerCase();
  if (n.includes('sakal')) return 'fas fa-user-check';
  if (n.includes('boya')) return 'fas fa-palette';
  if (n.includes('yüz') || n.includes('maske') || n.includes('cilt')) return 'fas fa-spa';
  if (n.includes('fön') || n.includes('şekillendirme')) return 'fas fa-wind';
  if (n.includes('masaj')) return 'fas fa-hand-sparkles';
  if (n.includes('saç') || n.includes('kesim')) return 'fas fa-cut';
  return 'fas fa-scissors';
}

function formatServiceTitle(name) {
  const raw = String(name || '').trim();
  const ampIdx = raw.indexOf('&');
  if (ampIdx > 0) {
    const first = escapeHtml(raw.slice(0, ampIdx).trim());
    const rest = escapeHtml(raw.slice(ampIdx).trim());
    return `${first}<br><span>${rest}</span>`;
  }
  const parts = raw.split(/\s+/);
  if (parts.length > 1) {
    const last = escapeHtml(parts.pop());
    return `${escapeHtml(parts.join(' '))}<br><span>${last}</span>`;
  }
  return escapeHtml(raw);
}

function renderServiceCards(services) {
  const flipGrid = document.querySelector('#hizmetler .flip-grid');
  if (!flipGrid || !services || services.length === 0) return;

  const count = services.length;
  const cols = count === 1 ? '1' : (count === 2 || count === 4) ? '2' : '3';
  flipGrid.setAttribute('data-count', String(count));
  flipGrid.setAttribute('data-cols', cols);

  flipGrid.innerHTML = services.map(svc => {
    const isActive = svc.is_active !== false;
    const icon = getServiceIcon(svc.name);
    const titleHtml = formatServiceTitle(svc.name);
    const desc = svc.description && svc.description.trim()
      ? escapeHtml(svc.description.trim())
      : 'Profesyonel bakım ve uzman dokunuşlarla size özel hizmet.';
    const duration = svc.duration_min ? `${svc.duration_min} dk` : '30 dk';
    const price = svc.price != null ? `₺${svc.price}` : '—';
    const safeName = escapeHtml(svc.name);

    const cardClass = isActive ? 'flip-card' : 'flip-card flip-card-inactive';
    const hintHtml = isActive
      ? '<div class="flip-hint"><i class="fas fa-sync-alt"></i> Fiyat &amp; Detay</div>'
      : '<div class="flip-hint flip-hint-inactive"><i class="fas fa-ban"></i> Şu An Hizmet Dışı</div>';
    const ctaHtml = isActive
      ? `<a href="#randevu" class="flip-cta" data-service="${safeName}">Randevu Al</a>`
      : '<span class="flip-cta-disabled">Şu An Randevu Alınamaz</span>';

    return `
      <div class="${cardClass}" data-service="${safeName}" data-active="${isActive}">
        <div class="flip-inner">
          <div class="flip-front">
            <div class="flip-front-glow"></div>
            <div class="flip-icon"><i class="${icon}"></i></div>
            <h3 class="flip-title">${titleHtml}</h3>
            ${hintHtml}
          </div>
          <div class="flip-back">
            <div class="flip-back-icon"><i class="${icon}"></i></div>
            <p class="flip-desc">${desc}</p>
            <div class="flip-meta">
              <div class="flip-meta-item">
                <i class="fas fa-clock"></i>
                <span>${duration}</span>
              </div>
              <div class="flip-meta-item">
                <i class="fas fa-tag"></i>
                <span>${price}</span>
              </div>
            </div>
            ${ctaHtml}
          </div>
        </div>
      </div>`;
  }).join('');
}

/* ──── Hizmetleri DB'den çek ve formu + kartları doldur ────
   Aktif hizmetler randevu formuna eklenir; aktif + pasif tüm
   hizmetler kartlarda (pasifler silik olarak) gösterilir. */
async function loadServicesFromDB() {
  try {
    const { data: services, error } = await supabaseClient
      .from('services')
      .select('id, name, description, price, duration_min, is_active, sort_order')
      .order('sort_order', { ascending: true });

    if (error || !services || services.length === 0) {
      console.warn('[loadServices] DB\'den hizmet yüklenemedi, varsayılan liste kullanılıyor.');
      return;
    }

    const activeServices = services.filter(svc => svc.is_active !== false);

    /* DURATION_MAP'i aktif DB verileriyle güncelle */
    activeServices.forEach(svc => {
      DURATION_MAP[svc.name] = svc.duration_min;
    });

    /* Select'i temizle ve sadece aktif hizmetlerle doldur */
    serviceSelect.innerHTML = '<option value="">Hizmet Seçin</option>';
    activeServices.forEach(svc => {
      const opt = document.createElement('option');
      opt.value = svc.name;
      opt.textContent = `${svc.name} (₺${svc.price})`;
      serviceSelect.appendChild(opt);
    });

    /* Hizmet kartlarını (aktif + pasif) DB verileriyle senkronize et */
    renderServiceCards(services);

    console.log(`[loadServices] ✅ ${activeServices.length} aktif, ${services.length - activeServices.length} pasif hizmet yüklendi.`);
  } catch (err) {
    console.warn('[loadServices] Hata:', err);
  }
}

/* Sayfa yüklenince hizmetleri DB'den çek */
loadServicesFromDB();

/* ──── Slot listesini yeniden oluştur ────
   Dolu, geçmiş veya geçersiz saatler otomatik gizlenir,
   kullanıcılar bu saatleri hiçbir şekilde göremez ve seçemez. */
function rebuildTimeSelect(slots) {
  /* Mevcut seçili değeri koru */
  const prevVal = timeSelect.value;

  /* Sadece müsait olan saatleri filtrele (dolu, geçmiş veya uygun olmayan saatler kullanıcıya hiç gösterilmez) */
  const availableSlots = (slots || []).filter(s => s.available);

  if (availableSlots.length === 0) {
    timeSelect.innerHTML = '<option value="" disabled selected>Bu gün için müsait saat kalmadı</option>';
    return;
  }

  /* Tüm seçenekleri temizle ve varsayılan placeholder ekle */
  timeSelect.innerHTML = '<option value="">Saat Seçin</option>';

  availableSlots.forEach(({ slot }) => {
    const opt = document.createElement('option');
    opt.value = slot;
    opt.textContent = slot;
    timeSelect.appendChild(opt);
  });

  /* Önceki seçim hâlâ müsaitse geri yükle, aksi halde sıfırla */
  if (prevVal && availableSlots.some(s => s.slot === prevVal)) {
    timeSelect.value = prevVal;
  } else {
    timeSelect.value = '';
  }
}

/* ──── Ana slot hesaplama fonksiyonu ────
   UTC+3 awareness: Supabase UTC depoluyor.
   "2024-09-17T11:00:00Z" = Türkiye saati 14:00
   Sorguyu +03:00 offset ile yapıyoruz. */
async function loadAvailableSlots() {
  const selectedDate = dateInput.value;
  const selectedService = serviceSelect.value;

  if (!selectedDate || !selectedService) {
    timeSelect.innerHTML = '<option value="">Önce tarih ve hizmet seçin</option>';
    if (timeHint) timeHint.style.display = 'none';
    return;
  }

  if (timeHint) timeHint.style.display = 'block';

  /* Loading state */
  timeSelect.innerHTML = '<option value="">Saatler yükleniyor...</option>';
  timeSelect.disabled = true;

  const duration = DURATION_MAP[selectedService] || 60;

  try {
    /* UTC+3 ile o güne ait randevuları çek */
    const dayStart = `${selectedDate}T00:00:00+03:00`;
    const dayEnd = `${selectedDate}T23:59:59+03:00`;

    const { data: appts, error } = await supabaseClient
      .from('appointments')
      .select('start_at, end_at, status')
      .gte('start_at', new Date(dayStart).toISOString())
      .lte('start_at', new Date(dayEnd).toISOString())
      .not('status', 'in', '("cancelled","no_show")');

    if (error) {
      console.error('[Slot yükleme hatası]', error);
    }

    const bookedRanges = (appts || []).map(a => ({
      start: new Date(a.start_at),
      end: new Date(a.end_at),
    }));

    /* Şimdiki zaman */
    const now = new Date();

    /* Her slot için müsaitlik kontrol et */
    const slots = ALL_TIME_SLOTS.map(slot => {
      /* Slot başlangıç/bitiş zamanı (UTC+3 offset ile) */
      const slotStart = new Date(`${selectedDate}T${slot}:00+03:00`);
      const slotEnd = new Date(slotStart.getTime() + duration * 60000);

      /* Kapanış saati (19:00 Türkiye = işin bitiş saati, son randevu bitiş 20:00) */
      const closeTime = new Date(`${selectedDate}T20:00:00+03:00`);

      /* Geçmiş saat mi? */
      if (slotStart <= now) {
        return { slot, available: false, reason: 'Geçti' };
      }

      /* Hizmet kapanış saatini aşıyor mu? */
      if (slotEnd > closeTime) {
        return { slot, available: false, reason: 'Yetersiz süre' };
      }

      /* Mevcut randevularla çakışma var mı? */
      const hasConflict = bookedRanges.some(({ start, end }) =>
        slotStart < end && slotEnd > start
      );

      if (hasConflict) {
        return { slot, available: false, reason: 'Dolu' };
      }

      return { slot, available: true, reason: '' };
    });

    rebuildTimeSelect(slots);
  } catch (err) {
    console.error('[Slot yükleme hatası]', err);
    timeSelect.innerHTML = '<option value="">Saatler yüklenemedi</option>';
  } finally {
    timeSelect.disabled = false;
  }
}

/* Tarih veya servis değişince saatleri yeniden hesapla */
if (dateInput) {
  dateInput.addEventListener('change', loadAvailableSlots);
}
if (serviceSelect) {
  serviceSelect.addEventListener('change', () => {
    if (dateInput.value) loadAvailableSlots();
  });
}

/* ──── Gerçek Zamanlı (Realtime) Güncelleme ────
   Yeni bir randevu alındığında veya durum değiştiğinde,
   seçili günün müsait saatleri anında yeniden hesaplanır ve
   dolu saat kullanıcıya hissettirilmeden otomatik olarak listeden kaldırılır. */
try {
  supabaseClient
    .channel('public:appointments')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'appointments' }, () => {
      if (dateInput && dateInput.value && serviceSelect && serviceSelect.value) {
        console.log('[Realtime] Randevu tablosu güncellendi, saatler anında yenileniyor...');
        loadAvailableSlots();
      }
    })
    .subscribe();
} catch (rtErr) {
  console.warn('[Realtime] Abonelik başlatılamadı:', rtErr);
}

/* ──── TR GSM Doğrulama & Otomatik Formatlama ──── */
function normalizeTrPhoneClient(raw) {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.startsWith('90') && digits.length === 12) {
    digits = '0' + digits.slice(2);
  } else if (digits.startsWith('5') && digits.length === 10) {
    digits = '0' + digits;
  }
  if (!/^05[03456]\d{8}$/.test(digits)) return null;
  const tail = digits.slice(2);
  if (/^(\d)\1{8}$/.test(tail)) return null;
  if (/(\d)\1{5,}/.test(tail)) return null;
  const seq = '01234567890123456789';
  const revSeq = '98765432109876543210';
  const sub7 = digits.slice(4);
  if (seq.includes(sub7) || revSeq.includes(sub7)) return null;
  return digits;
}

const phoneInputEl = document.getElementById('phone');
if (phoneInputEl) {
  phoneInputEl.addEventListener('input', () => {
    let d = phoneInputEl.value.replace(/\D/g, '');
    if (d.startsWith('90') && d.length > 10) d = '0' + d.slice(2);
    if (d.startsWith('5')) d = '0' + d;
    d = d.slice(0, 11);
    let formatted = d;
    if (d.length > 4) formatted = `${d.slice(0, 4)} ${d.slice(4, 7)}`;
    if (d.length > 7) formatted += ` ${d.slice(7, 9)}`;
    if (d.length > 9) formatted += ` ${d.slice(9, 11)}`;
    phoneInputEl.value = formatted;
  });
}

/* ──── Submit handler ──── */
if (form) {
  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    e.stopImmediatePropagation();

    const name = document.getElementById('name').value.trim();
    const phone = document.getElementById('phone').value.trim();
    const date = dateInput.value;
    const time = timeSelect.value;
    const service = serviceSelect.value;
    const notes = document.getElementById('notes').value.trim();
    const hpField = document.getElementById('hpWebsite')?.value || '';

    /* İstemci tarafı validasyon */
    if (!name || !phone || !date || !time || !service) {
      showErr('Lütfen tüm zorunlu alanları doldurun.'); return;
    }
    if (name.length < 2 || !/[a-zA-ZçğıöşüÇĞİÖŞÜ]/.test(name)) {
      showErr('Lütfen geçerli bir Ad Soyad girin.'); return;
    }
    const cleanPhone = normalizeTrPhoneClient(phone);
    if (!cleanPhone) {
      showErr('Lütfen geçerli ve aktif bir Türkiye GSM numarası girin (05XX XXX XX XX).'); return;
    }

    /* Geçmiş saat client kontrolü */
    const selectedDt = new Date(`${date}T${time}:00+03:00`);
    if (selectedDt <= new Date()) {
      showErr('Geçmiş bir tarih/saat için randevu oluşturamazsınız.');
      await loadAvailableSlots();
      return;
    }

    setSubmitLoading('Kontrol ediliyor...');

    /* ── İstemci tarafı overlap kontrolü (son savunma hattı API öncesi) ── */
    try {
      const duration = DURATION_MAP[service] || 60;
      const slotEnd = new Date(selectedDt.getTime() + duration * 60000);

      const { data: conflicting } = await supabaseClient
        .from('appointments')
        .select('id')
        .not('status', 'in', '("cancelled","no_show")')
        .lt('start_at', slotEnd.toISOString())
        .gt('end_at', selectedDt.toISOString())
        .limit(1);

      if (conflicting && conflicting.length > 0) {
        showErr('Seçtiğiniz saat az önce doldu. Lütfen farklı bir saat seçin.');
        resetSubmit();
        await loadAvailableSlots();
        return;
      }
    } catch (err) {
      console.warn('[Overlap kontrol hatası]', err);
    }

    setSubmitLoading('Kaydediliyor...');

    try {
      const res = await fetch(`${API_BASE}/api/web-appointment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, phone: cleanPhone, date, time, service, notes, hp_field: hpField }),
      });

      const data = await res.json();

      if (!res.ok) {
        console.error('[Randevu API Hatası]', data);
        /* 409 = çakışma / aktif limit */
        if (res.status === 409 && !data.error?.includes('aktif randevu')) {
          showErr(data.error || 'Bu saat az önce doldu. Sayfadaki saatler güncelleniyor...');
          await loadAvailableSlots();
        } else {
          showErr(data.error || 'Sunucu hatası. Lütfen tekrar deneyin.');
        }
        resetSubmit();
        return;
      }

      console.log('[Randevu] ✅ Oluşturuldu!', data.appointment);

      /* WhatsApp Hızlı Teyit Kodu & Linki */
      const confirmCode = data.confirmCode || 'ONAY';
      const codeBadge = document.getElementById('confirmCodeBadge');
      const waBtn = document.getElementById('waConfirmBtn');
      const waBox = document.getElementById('waConfirmBox');
      if (codeBadge) codeBadge.textContent = `#${confirmCode}`;
      if (waBtn) {
        const waText = `Merhaba Tuğrul usta,\nOnline randevumu teyit etmek istiyorum.\n\n👤 Ad: ${name}\n✂️ Hizmet: ${service}\n📅 Tarih/Saat: ${date} ${time}\n🔐 Teyit Kodu: #${confirmCode}`;
        waBtn.href = `https://wa.me/905358493220?text=${encodeURIComponent(waText)}`;
      }
      if (waBox) waBox.style.display = 'flex';

      /* Başarı */
      form.style.display = 'none';
      successBox.style.display = 'block';
      successBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
      form.reset();

    } catch (err) {
      console.error('[Randevu Hatası]', err);
      showErr('Randevu alınamadı. Lütfen tekrar deneyin veya telefonla arayın.');
      resetSubmit();
    }
  });
}

/* ──── Yardımcı fonksiyonlar ──── */
function setSubmitLoading(text) {
  submitBtn.disabled = true;
  submitBtn.innerHTML = `<i class="fas fa-spinner fa-spin"></i> ${text}`;
}

function resetSubmit() {
  submitBtn.disabled = false;
  submitBtn.innerHTML = '<i class="fas fa-calendar-check"></i> Randevu Oluştur';
}

function showErr(msg) {
  const old = form.querySelector('.form-error-msg');
  if (old) old.remove();
  const el = document.createElement('p');
  el.className = 'form-error-msg';
  el.textContent = msg;
  el.style.cssText = 'color:#e74c3c;font-size:.875rem;padding:.75rem 1rem;background:rgba(231,76,60,.12);border:1px solid rgba(231,76,60,.35);border-radius:8px;text-align:center;margin-bottom:1rem;';
  submitBtn.before(el);
  setTimeout(() => el.remove(), 6000);
}

// Vercel webhook test - 20260918034414
