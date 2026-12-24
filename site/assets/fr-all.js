/* =====================================================================
   FORCE RACING: ALL-IN-ONE SCRIPT (fr-all.js)
   Page transitions + scroll reveal + header + day/night theme + mobile menu.
   <head> (every page, BEFORE your CSS) paste this one-liner to avoid a theme flash:
   <script>(function(){try{var t=localStorage.getItem('fr-theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');document.documentElement.setAttribute('data-theme',t)}catch(e){}})()</script>
   Then before </body>:  <script src="/fr-all.js" defer></script>
   ===================================================================== */
(() => {
  const d = document, root = d.documentElement;
  root.classList.add('fr-js');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- Page order = order of links in the main navigation ----
  const navLinks = [...d.querySelectorAll('header nav a[href], nav a[href]')]
    .filter((a, i, all) => a.origin === location.origin && all.findIndex(b => b.pathname === a.pathname) === i);
  const order = navLinks.map(a => normalize(a.pathname));
  function normalize(p) { return p.replace(/index\.html$/, '').replace(/\/+$/, '') || '/'; }
  const here = order.indexOf(normalize(location.pathname));

  // mark current page in the nav
  if (here > -1) navLinks[here].setAttribute('aria-current', 'page');

  // ---- 1. Direction-aware cross-page transition (Chrome/Edge/Safari) ----
  addEventListener('pageswap', e => {
    if (!e.viewTransition || !e.activation) return;
    const to = order.indexOf(normalize(new URL(e.activation.entry.url).pathname));
    if (here > -1 && to > -1 && to !== here) e.viewTransition.types.add(to > here ? 'forward' : 'back');
  });

  // ---- 2. Fallback wipe for browsers without cross-document view transitions ----
  const supportsVT = 'CSSViewTransitionRule' in window;
  if (!supportsVT && !reduce) {
    const wipe = d.createElement('div');
    wipe.className = 'fr-wipe fr-cover';          // starts covering the page, then reveals
    d.body.appendChild(wipe);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      wipe.classList.remove('fr-cover'); wipe.classList.add('fr-reveal');
    }));
    d.addEventListener('click', e => {
      const a = e.target.closest('a[href]');
      if (!a || a.target === '_blank' || a.origin !== location.origin || a.hash && a.pathname === location.pathname
          || e.metaKey || e.ctrlKey || e.shiftKey || a.hasAttribute('download')) return;
      e.preventDefault();
      wipe.className = 'fr-wipe';
      void wipe.offsetWidth;
      wipe.classList.add('fr-cover');
      setTimeout(() => (location.href = a.href), 420);
    });
    addEventListener('pageshow', ev => { if (ev.persisted) { wipe.className = 'fr-wipe'; } }); // back button cache
  }


  // ---- 4. Header hide/show + shadow ----
  const header = d.querySelector('header, .site-header');
  let lastY = scrollY, ticking = false;
  function onScroll() {
    const y = scrollY;
    if (header) {
      header.classList.toggle('fr-scrolled', y > 10);
      header.classList.toggle('fr-hide', y > lastY && y > 300 && !d.body.classList.contains('menu-open'));
    }
    lastY = y; ticking = false;
  }
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();

  // ---- 5. Auto reveal: tag common elements, stagger siblings ----
  const sel = 'main section h2, main section h3, main section p, main section li, main section img, ' +
              'main section [class*="card"], main section [class*="stat"], main section [class*="chip"], ' +
              'main section form, main section figure, main section table, footer > *';
  const targets = [...d.querySelectorAll(sel)].filter(el => !el.closest('[data-no-reveal]') && !el.closest('header') && !el.hasAttribute('data-reveal'));
  targets.forEach(el => {
    el.setAttribute('data-reveal', el.tagName === 'IMG' ? 'zoom' : '');
    const sibs = [...el.parentElement.children].filter(c => c.hasAttribute('data-reveal'));
    el.style.setProperty('--i', Math.min(sibs.indexOf(el), 6));
  });
  const io = new IntersectionObserver((entries) => {
    entries.forEach(en => { if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); } });
  }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });
  d.querySelectorAll('[data-reveal]').forEach(el => io.observe(el));

  // ---- 6. "Next page" strip before the footer, so the site flows page to page ----
  const footer = d.querySelector('footer');
  if (footer && here > -1 && order.length > 1) {
    const nextIdx = (here + 1) % order.length;
    if (nextIdx !== 0) {                                   // no strip on the last page
      const a = d.createElement('a');
      a.className = 'fr-next'; a.href = navLinks[nextIdx].href; a.setAttribute('data-reveal', '');
      a.innerHTML = `<span><small>Next</small><strong>${navLinks[nextIdx].textContent.trim()}</strong></span><span class="fr-arrow" aria-hidden="true">→</span>`;
      footer.before(a);
    }
  }

  // ---- 7. Countdown tick animation (adds a small pulse each second) ----
  d.querySelectorAll('[class*="countdown"] > *:last-child').forEach(box => {
    new MutationObserver(() => { box.animate([{ transform: 'scale(1.06)' }, { transform: 'scale(1)' }], { duration: 300, easing: 'ease-out' }); })
      .observe(box, { childList: true, subtree: true, characterData: true });
  });
})();

