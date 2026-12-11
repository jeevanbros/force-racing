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
  function initSupraCountdown() {
    var callout = document.querySelector(".footer-callout");
    if (!callout || callout.querySelector(".supra-countdown")) return;
    var cta = callout.querySelector("a.btn");
    if (!cta) return;

    var wrap = document.createElement("div");
    wrap.className = "footer-callout-actions";

    var box = document.createElement("div");
    box.className = "supra-countdown";
    box.setAttribute("role", "timer");
    box.setAttribute("aria-label", "Countdown to Supra 2027 event");
    box.innerHTML =
      '<span class="supra-countdown-label">Supra 2027 event.</span>' +
      '<div class="supra-countdown-grid">' +
        '<div class="supra-cd-cell"><span class="supra-cd-val" data-cd="d">--</span><span class="supra-cd-unit">Days</span></div>' +
        '<div class="supra-cd-cell"><span class="supra-cd-val" data-cd="h">--</span><span class="supra-cd-unit">Hrs</span></div>' +
        '<div class="supra-cd-cell"><span class="supra-cd-val" data-cd="m">--</span><span class="supra-cd-unit">Min</span></div>' +
        '<div class="supra-cd-cell"><span class="supra-cd-val" data-cd="s">--</span><span class="supra-cd-unit">Sec</span></div>' +
      '</div>';

    callout.insertBefore(wrap, cta);
    wrap.appendChild(box);
    wrap.appendChild(cta);

    var target = Date.parse("2027-07-15T09:00:00+05:30");
    var dEl = box.querySelector('[data-cd="d"]');
    var hEl = box.querySelector('[data-cd="h"]');
    var mEl = box.querySelector('[data-cd="m"]');
    var sEl = box.querySelector('[data-cd="s"]');

    function pad(v) { return v < 10 ? "0" + v : String(v); }
    function tick() {
      var diff = Math.max(0, target - Date.now());
      var totalSec = Math.floor(diff / 1000);
      var days = Math.floor(totalSec / 86400);
      var hrs = Math.floor((totalSec % 86400) / 3600);
      var mins = Math.floor((totalSec % 3600) / 60);
      var secs = totalSec % 60;
      dEl.textContent = String(days);
      hEl.textContent = pad(hrs);
      mEl.textContent = pad(mins);
      sEl.textContent = pad(secs);
    }
    tick();
    setInterval(tick, 1000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initSupraCountdown);
  } else {
    initSupraCountdown();
  }
})();
