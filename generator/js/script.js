// localStorage može biti blokiran (privatni način, postavke preglednika) -> nikad ne baca.
const store = {
  get(key) { try { return window.localStorage.getItem(key); } catch (e) { return null; } },
  set(key, value) { try { window.localStorage.setItem(key, value); } catch (e) { /* ignore */ } },
};

// Pokreni dio stranice; greška u jednom (npr. CDN skripta se nije učitala) ne smije srušiti ostale.
function safe(name, fn) {
  try { fn(); } catch (e) { console.error(`[${name}]`, e); }
}

function carouselInit() {
  document.querySelectorAll('.carousel')
    .forEach(el => new bootstrap.Carousel(el));
}

// Jezične verzije su zasebne stranice (/ i /en/); odabir se pamti da se povratnik vrati na svoj jezik.
function languageInit() {
  const current = document.documentElement.lang === 'en' ? 'en' : 'hr';
  document.querySelectorAll('.nav-link-language').forEach((a) => {
    a.addEventListener('click', () => store.set('i18nextLng', a.id));
  });
  const stored = store.get('i18nextLng');
  // Samo s početne stranice, i samo ako je izričito odabran drugi jezik.
  if (stored && stored !== current && /^\/(index\.html)?$/.test(location.pathname) && current === 'hr' && stored === 'en') {
    location.replace('en/' + location.search + location.hash);
  }
}

function galleryInit() {
  GLightbox({
    selector: '.glightbox',
    touchNavigation: true,
    loop: false,
    zoomable: false,
    autoplayVideos: false,
    openEffect: 'none',
    closeEffect: 'none',
    slideEffect: 'none',
    preload: false
  });
}

function navbarInit() {
  const navbarCollapse = document.getElementById('navbarCollapse');
  const collapse = bootstrap.Collapse.getOrCreateInstance(navbarCollapse, { toggle: false });

  document.querySelectorAll('.nav-link, .dropdown-item, .navbar-brand')
    .forEach(el => {
      el.addEventListener('click', () => {
        if (el.classList.contains('dropdown-toggle')) {
          return;
        }
        collapse.hide();
      });
    });
}

function cookiesInit() {
  const banner = document.getElementById('cookie-banner');
  if (!banner) return;
  if (!store.get('cookiesAccepted')) banner.style.display = 'block';
  document.getElementById('cookie-accept')?.addEventListener('click', function () {
    store.set('cookiesAccepted', 'true');
    banner.style.display = 'none';
  });
}

document.addEventListener('DOMContentLoaded', () => {
  // Kolačići prvi: banner mora raditi i ako se neka vanjska skripta nije učitala.
  safe('cookies', cookiesInit);
  safe('language', languageInit);
  safe('carousel', carouselInit);
  safe('gallery', galleryInit);
  safe('navbar', navbarInit);
});
