/* ==========================================
   Sahil Erkek Kuaförü — script.js
   ========================================== */

document.addEventListener('DOMContentLoaded', () => {

  // ──────────────────────────────────────────
  // 1. Navbar: Scroll'da arka plan değişimi
  // ──────────────────────────────────────────
  const navbar = document.getElementById('navbar');

  function handleNavbarScroll() {
    if (window.scrollY > 60) {
      navbar.classList.add('scrolled');
    } else {
      navbar.classList.remove('scrolled');
    }
  }

  window.addEventListener('scroll', handleNavbarScroll, { passive: true });
  handleNavbarScroll(); // İlk yükleme için çalıştır


  // ──────────────────────────────────────────
  // 2. Hamburger Menü (Mobil)
  // ──────────────────────────────────────────
  const hamburgerBtn = document.getElementById('hamburgerBtn');
  const navLinks     = document.getElementById('navLinks');

  function closeMobileMenu() {
    navLinks.classList.remove('open');
    hamburgerBtn.classList.remove('active');
    hamburgerBtn.setAttribute('aria-expanded', 'false');
  }

  hamburgerBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = navLinks.classList.toggle('open');
    hamburgerBtn.classList.toggle('active', isOpen);
    hamburgerBtn.setAttribute('aria-expanded', isOpen);
  });

  // Nav link'e tıklayınca mobil menüyü kapat
  navLinks.querySelectorAll('.nav-link').forEach(link => {
    link.addEventListener('click', closeMobileMenu);
  });

  // Dışarıya tıklayınca veya Escape'e basınca mobil menüyü kapat
  document.addEventListener('click', (e) => {
    if (navLinks.classList.contains('open') && !navbar.contains(e.target)) {
      closeMobileMenu();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && navLinks.classList.contains('open')) {
      closeMobileMenu();
    }
  });


  // ──────────────────────────────────────────
  // 3. Smooth Scroll (tüm # linkler)
  // ──────────────────────────────────────────
  document.querySelectorAll('a[href^="#"]').forEach(anchor => {
    anchor.addEventListener('click', function (e) {
      const targetId = this.getAttribute('href');
      if (targetId === '#') return;
      const target = document.querySelector(targetId);
      if (!target) return;
      e.preventDefault();

      const navHeight = navbar.offsetHeight;
      const targetTop = target.getBoundingClientRect().top + window.scrollY - navHeight - 16;

      window.scrollTo({ top: targetTop, behavior: 'smooth' });
    });
  });


  // ──────────────────────────────────────────
  // 4. Scroll-to-Top Butonu
  // ──────────────────────────────────────────
  const scrollTopBtn = document.getElementById('scrollTopBtn');

  window.addEventListener('scroll', () => {
    if (window.scrollY > 400) {
      scrollTopBtn.classList.add('visible');
    } else {
      scrollTopBtn.classList.remove('visible');
    }
  }, { passive: true });

  scrollTopBtn.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });


  // ──────────────────────────────────────────
  // 5. Scroll Reveal Animasyonu
  // ──────────────────────────────────────────
  const revealElements = document.querySelectorAll(
    '.service-card, .team-card, .testimonial-card, .contact-item, .section-header'
  );

  revealElements.forEach(el => el.classList.add('reveal'));

  const revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          revealObserver.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.15, rootMargin: '0px 0px -50px 0px' }
  );

  revealElements.forEach(el => revealObserver.observe(el));


  // ──────────────────────────────────────────
  // 6. Randevu Formu — Validasyon & Gönderim
  // ──────────────────────────────────────────
  const appointmentForm = document.getElementById('appointmentForm');
  const formSuccess      = document.getElementById('formSuccess');

  // Minimum tarihi bugün olarak ayarla
  const dateInput = document.getElementById('date');
  if (dateInput) {
    const today = new Date().toISOString().split('T')[0];
    dateInput.setAttribute('min', today);
  }

  // Form gönderimi Supabase entegrasyonu index.html'deki inline script tarafından yönetiliyor
  // (script.js'deki eski handler kaldırıldı)


  // ──────────────────────────────────────────
  // 7. Aktif Nav Link Vurgusu (Scroll Spy)
  // ──────────────────────────────────────────
  const sections = document.querySelectorAll('section[id]');
  const navAnchors = document.querySelectorAll('.nav-link');

  const sectionObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          const id = entry.target.getAttribute('id');
          navAnchors.forEach(a => {
            a.classList.toggle(
              'active-nav',
              a.getAttribute('href') === `#${id}`
            );
          });
        }
      });
    },
    { threshold: 0.4 }
  );

  sections.forEach(section => sectionObserver.observe(section));

  // ──────────────────────────────────────────
  // 8. Copyright Yılı — Dinamik Güncelleme
  // ──────────────────────────────────────────
  const yearEl = document.getElementById('copyright-year');
  if (yearEl) {
    yearEl.textContent = new Date().getFullYear().toString();
  }

  // ──────────────────────────────────────────
  // 9. Hizmet Kartları — Dinamik Delegation (Açık Kalma + Hizmet Seçimi)
  // ──────────────────────────────────────────
  const flipGrid = document.querySelector('#hizmetler .flip-grid');
  if (flipGrid) {
    const hoverOpenTimes = new WeakMap();

    flipGrid.addEventListener('pointerover', (e) => {
      if (e.pointerType !== 'mouse') return;
      const card = e.target.closest('.flip-card');
      if (!card || card.contains(e.relatedTarget)) return;
      if (!card.classList.contains('flipped')) {
        card.classList.add('flipped');
        hoverOpenTimes.set(card, Date.now());
      }
    });

    flipGrid.addEventListener('click', (e) => {
      const cta = e.target.closest('.flip-cta');
      if (cta) {
        const svcName = cta.getAttribute('data-service');
        const serviceEl = document.getElementById('service');
        if (svcName && serviceEl) {
          serviceEl.value = svcName;
          serviceEl.dispatchEvent(new Event('change'));
        }
        return;
      }

      const card = e.target.closest('.flip-card');
      if (!card) return;
      const openedAt = hoverOpenTimes.get(card) || 0;
      if (Date.now() - openedAt < 350) return;
      card.classList.toggle('flipped');
    });
  }

  // ──────────────────────────────────────────
  // 10. Gerçek Google Yorumları (Places API — İlk 3 Olumlu Yorum)
  // ──────────────────────────────────────────
  const testimonialsGrid = document.querySelector('#yorumlar .testimonials-grid');
  if (testimonialsGrid) {
    const esc = (str) => String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

    fetch('/api/google-reviews')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || !data.ok || !Array.isArray(data.reviews) || data.reviews.length === 0) {
          return;
        }

        const header = document.querySelector('#yorumlar .section-header');
        if (header && data.rating) {
          let metaEl = header.querySelector('.google-rating-meta');
          if (!metaEl) {
            metaEl = document.createElement('p');
            metaEl.className = 'section-subtitle google-rating-meta';
            header.appendChild(metaEl);
          }
          metaEl.textContent = `Google Haritalar · ${Number(data.rating).toFixed(1)}★ (${data.totalReviews} Değerlendirme)`;
        }

        testimonialsGrid.innerHTML = data.reviews.slice(0, 3).map((rev, idx) => {
          const starsCount = Math.max(1, Math.min(5, Math.round(rev.rating || 5)));
          const stars = '★'.repeat(starsCount) + '☆'.repeat(5 - starsCount);
          const avatarHtml = rev.authorPhoto
            ? `<img src="${esc(rev.authorPhoto)}" alt="${esc(rev.authorName)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;" referrerpolicy="no-referrer">`
            : '<i class="fas fa-user"></i>';
          const textContent = rev.text
            ? `"${esc(rev.text)}"`
            : '"Müşteri puanlaması ile değerlendirildi."';

          return `
            <div class="testimonial-card" id="testimonial-${idx + 1}">
              <div class="stars">${stars}</div>
              <p class="testimonial-text">${textContent}</p>
              <div class="testimonial-author">
                <div class="author-avatar">${avatarHtml}</div>
                <div>
                  <strong>${esc(rev.authorName)}</strong>
                  <span>${esc(rev.relativeTime)} · ${starsCount}★</span>
                </div>
              </div>
            </div>`;
        }).join('');
      })
      .catch(() => {
        // API hazır değilse mevcut varsayılan kartlar korunur
      });
  }

});
