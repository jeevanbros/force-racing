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
