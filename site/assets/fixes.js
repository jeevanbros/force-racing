(() => {
  try {
    var navEntry = performance.getEntriesByType("navigation")[0];
    if (navEntry && navEntry.type === "reload" && location.pathname !== "/" && location.pathname !== "/index.html") {
      location.replace("/");
      return;
    }
  } catch (e) {}

  var reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var hasIO = "IntersectionObserver" in window;
  if (!reducedMotion && hasIO) {
    document.documentElement.classList.add("fx");
  }

  document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll(".eyebrow").forEach((el) => {
      if (el.textContent.trim().length > 28) {
        el.style.textTransform = "none";
      }
    });

    if (reducedMotion || !hasIO) return;

    var seen = new Set();
    var delayMap = new WeakMap();
    var items = [];

    var cardTargets = document.querySelectorAll(".car-row, .tier-card, .builder-card");
    var cardCounts = new Map();
    cardTargets.forEach((el) => {
      if (el.closest(".home-hero, .site-header") || seen.has(el)) return;
      seen.add(el);
      var parent = el.parentElement || document.body;
      var idx = cardCounts.get(parent) || 0;
      cardCounts.set(parent, idx + 1);
      var delay = Math.min(idx, 8) * 60;
      delayMap.set(el, delay);
      items.push(el);
    });

    var textTargets = document.querySelectorAll(".eyebrow, h2, h3, .lead, p, .stat, .support-line");
    var parentCounts = new Map();
    textTargets.forEach((el) => {
      if (el.closest(".home-hero, .site-header, .car-row, .tier-card, .builder-card") || seen.has(el)) return;
      seen.add(el);
      var parent = el.parentElement || document.body;
      var idx = parentCounts.get(parent) || 0;
      parentCounts.set(parent, idx + 1);
      var delay = Math.min(idx, 5) * 80;
      delayMap.set(el, delay);
      items.push(el);
    });

    if (!items.length) return;

    items.forEach((el) => el.classList.add("fx-reveal"));

    var revealEl = (el, delay) => {
      el.style.transitionDelay = delay + "ms";
      el.classList.add("fx-in");
      setTimeout(() => {
        el.classList.remove("fx-reveal", "fx-in");
        el.style.transitionDelay = "";
      }, 900 + delay);
    };

    var io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          var delay = delayMap.get(entry.target) || 0;
          io.unobserve(entry.target);
          revealEl(entry.target, delay);
        }
      });
    }, { threshold: 0.08, rootMargin: "0px 0px -24px 0px" });

    items.forEach((el) => io.observe(el));

    setTimeout(() => {
      items.forEach((el) => {
        if (el.classList.contains("fx-reveal") && !el.classList.contains("fx-in")) {
          io.unobserve(el);
          revealEl(el, 0);
        }
      });
    }, 1500);
  });
})();

(function () {
  function initHeroCountdown() {
    var hero = document.querySelector(".home-hero");
    if (!hero || document.querySelector(".hero-countdown-strip")) return;

    var strip = document.createElement("section");
    strip.className = "hero-countdown-strip";
    strip.setAttribute("aria-label", "Supra 2027 event countdown");
    strip.innerHTML =
      '<div class="wrap hero-countdown-inner">' +
        '<div class="hero-countdown-copy">' +
          '<span class="eyebrow" style="margin-bottom:0">Next milestone</span>' +
          '<div class="hero-countdown-title-row">' +
            '<p class="hero-countdown-title">Supra 2027 event.</p>' +
            '<a class="hero-fuel-link" href="/support"><span class="hero-fuel-dot" aria-hidden="true"></span><span>Fuel Up</span><span class="hero-fuel-arrow" aria-hidden="true">→</span></a>' +
          '</div>' +
        '</div>' +
        '<div class="hero-countdown-grid" role="timer" aria-label="Time remaining until Supra 2027 event">' +
          '<div class="hero-cd-cell"><span class="hero-cd-val" data-hcd="d">--</span><span class="hero-cd-unit">Days</span></div>' +
          '<div class="hero-cd-cell"><span class="hero-cd-val" data-hcd="h">--</span><span class="hero-cd-unit">Hrs</span></div>' +
          '<div class="hero-cd-cell"><span class="hero-cd-val" data-hcd="m">--</span><span class="hero-cd-unit">Min</span></div>' +
          '<div class="hero-cd-cell"><span class="hero-cd-val" data-hcd="s">--</span><span class="hero-cd-unit">Sec</span></div>' +
        '</div>' +
      '</div>';

    hero.insertAdjacentElement("afterend", strip);

    var target = Date.parse("2027-07-15T09:00:00+05:30");
    var dEl = strip.querySelector('[data-hcd="d"]');
    var hEl = strip.querySelector('[data-hcd="h"]');
    var mEl = strip.querySelector('[data-hcd="m"]');
    var sEl = strip.querySelector('[data-hcd="s"]');
    function pad(v) { return v < 10 ? "0" + v : String(v); }
    function tick() {
      var diff = Math.max(0, target - Date.now());
      var totalSec = Math.floor(diff / 1000);
      dEl.textContent = String(Math.floor(totalSec / 86400));
      hEl.textContent = pad(Math.floor((totalSec % 86400) / 3600));
      mEl.textContent = pad(Math.floor((totalSec % 3600) / 60));
      sEl.textContent = pad(totalSec % 60);
    }
    tick();
    setInterval(tick, 1000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initHeroCountdown);
  } else {
    initHeroCountdown();
  }
})();

(function () {
  function initTeamCursorZoom() {
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var cards = document.querySelectorAll(".builder-card, .leader-card");
    if (!cards.length) return;
    cards.forEach(function (card) {
      var raf = 0;
      card.addEventListener("pointerenter", function () {
        card.style.transitionDelay = "0s";
      });
      card.addEventListener("pointermove", function (e) {
        if (raf) cancelAnimationFrame(raf);
        raf = requestAnimationFrame(function () {
          var rect = card.getBoundingClientRect();
          var px = (e.clientX - rect.left) / rect.width;
          var py = (e.clientY - rect.top) / rect.height;
          var dx = px - 0.5;
          var dy = py - 0.5;
          card.classList.add("is-cursor-active");
          card.style.setProperty("--mx", (px * 100).toFixed(1) + "%");
          card.style.setProperty("--my", (py * 100).toFixed(1) + "%");
          card.style.setProperty("--rx", (-dy * 7).toFixed(2) + "deg");
          card.style.setProperty("--ry", (dx * 7).toFixed(2) + "deg");
          card.style.setProperty("--tx", (dx * 6).toFixed(1) + "px");
          card.style.setProperty("--ty", (dy * 6).toFixed(1) + "px");
        });
      });
      card.addEventListener("pointerleave", function () {
        if (raf) cancelAnimationFrame(raf);
        card.classList.remove("is-cursor-active");
        card.style.removeProperty("--rx");
        card.style.removeProperty("--ry");
        card.style.removeProperty("--tx");
        card.style.removeProperty("--ty");
      });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initTeamCursorZoom);
  } else {
    initTeamCursorZoom();
  }
})();
