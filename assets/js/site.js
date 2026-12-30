/* /assets/js/site.js
   BusinessBuyingAndSelling.com
   Final global analytics, navigation, form, FAQ, and interaction tracking
   Version: 2026-05-14 Final QA
*/
(function () {
  "use strict";

  /* Keep the legacy property collecting while the replacement property builds
     history under the controlled owner account. Load gtag.js once, then
     configure each destination exactly once. */
  var GA4_IDS = ["G-EH99SDCSFD", "G-EZNS547QYN"];
  var sellerPath = "/seller-financing-calculator/";
  var isSeller = window.location.pathname.replace(/\/?$/, "/") === sellerPath;
  var sellerQA = isSeller && new URLSearchParams(window.location.search).get("bbas_qa") === "seller";
  var tagState = "pending";

  function sellerOptOut() {
    return window.__BBAS_ANALYTICS_DISABLED__ === true || navigator.globalPrivacyControl === true || navigator.doNotTrack === "1";
  }

  var SCROLL_DEPTHS = [25, 50, 75, 90, 100];
  var sentScrollDepths = {};
  var formStarted = {};

  function ready(fn) {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", fn);
    } else {
      fn();
    }
  }

  function closest(el, selector) {
    return el && el.closest ? el.closest(selector) : null;
  }

  function getPageType() {
    return document.body ? (document.body.getAttribute("data-page-type") || "unknown") : "unknown";
  }

  function getPrimaryGoal() {
    return document.body ? (document.body.getAttribute("data-primary-goal") || "unknown") : "unknown";
  }

  function getCanonical() {
    var canonical = document.querySelector('link[rel="canonical"]');
    return canonical && canonical.href ? canonical.href : window.location.href;
  }

  function getPath(url) {
    try {
      return new URL(url, window.location.origin).pathname;
    } catch (e) {
      return String(url || "");
    }
  }

  function calculatorLocation() {
    var url = new URL(sellerPath, window.location.origin);
    if (!sellerQA) {
      var source = new URLSearchParams(window.location.search);
      ["utm_source", "utm_medium", "utm_campaign"].forEach(function (field) {
        var value = source.get(field);
        if (value && /^[a-zA-Z0-9 _.-]{1,100}$/.test(value)) url.searchParams.set(field, value);
      });
    }
    return url.href;
  }

  function getPagePayload() {
    return {
      page_title: document.title || "",
      page_location: isSeller ? calculatorLocation() : window.location.href,
      page_path: isSeller ? sellerPath : window.location.pathname + window.location.search,
      canonical_url: isSeller ? window.location.origin + sellerPath : getCanonical(),
      page_type: getPageType(),
      primary_goal: getPrimaryGoal(),
      content_group: getPageType()
    };
  }

  function ensureAnalytics() {
    if (window.__BBAS_ANALYTICS_DISABLED__ === true) return;

    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };

    var existing = document.querySelector('script[src*="googletagmanager.com/gtag/js"]');
    if (!existing) {
      var script = document.createElement("script");
      script.async = true;
      if (isSeller) {
        script.onload = function () { tagState = "loaded"; };
        script.onerror = function () { tagState = "unavailable"; };
      }
      script.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(GA4_IDS[0]);
      document.head.appendChild(script);
    }

    if (!window.__BBAS_GA4_CONFIGURED__) {
      window.gtag("js", new Date());

      /* Send the standard GA4 page_view with page title/location/path so
         Realtime and Pages reports show page names correctly. */
      (sellerQA ? GA4_IDS.slice(0, 1) : GA4_IDS).forEach(function (id) {
        window.gtag("config", id, Object.assign({
          send_page_view: !sellerQA
        }, getPagePayload()));
      });

      window.__BBAS_GA4_CONFIGURED__ = true;
    }
  }

  // One random receipt per completed calculation. Never serialize form fields.
  function recordSeller() {
    var receipt = window.crypto.randomUUID ? window.crypto.randomUUID() :
      Array.from(window.crypto.getRandomValues(new Uint8Array(16)), function (b) { return b.toString(16).padStart(2, "0"); }).join("");
    var name = sellerQA ? (window.innerWidth < 768 ? "qa_seller_mobile" : "qa_seller_desktop") : "calculator_submit";
    var payload = Object.assign({}, getPagePayload(), {
      event_id: receipt, calculator_id: "seller_financing",
      event_label: "Calculate seller financing", event_category: "interaction",
      event_location: "seller_financing", event_section: "calculator", event_goal: getPrimaryGoal(),
      qa_test: sellerQA ? 1 : 0, tag_state: tagState,
      send_to: sellerQA ? GA4_IDS[0] : GA4_IDS.slice()
    });
    // Either collection channel may be blocked or unavailable on its own.
    try {
      ensureAnalytics();
      if (typeof window.gtag === "function") window.gtag("event", name, payload);
    } catch (_) {}
    trackFirstParty(name, payload);
  }

  function track(eventName, params) {
    if (isSeller) {
      if (sellerOptOut()) return;
      if (eventName === "calculator_submit" && params && params.calculator_id === "seller_financing") return recordSeller();
      if (sellerQA) return;
    }
    ensureAnalytics();
    var payload = Object.assign({}, getPagePayload(), params || {});
    if (typeof window.gtag === "function") window.gtag("event", eventName, payload);
    trackFirstParty(eventName, payload);
  }

  function trackingSessionId() {
    try {
      var existing = window.sessionStorage.getItem("bbas_tracking_session");
      if (existing) return existing;
      var value = window.crypto && window.crypto.randomUUID ? window.crypto.randomUUID() : String(Date.now()) + "-" + Math.random().toString(36).slice(2);
      window.sessionStorage.setItem("bbas_tracking_session", value);
      return value;
    } catch (e) {
      return "";
    }
  }

  function trackFirstParty(eventName, payload) {
    /* Successful leads are written by the server after the inquiry is saved.
       Keeping them out of this browser-side allowlist prevents duplicate CRM
       events while still sending the GA4 conversion event below. */
    var allowed = ["page_view_enhanced", "listing_click", "listing_inquiry", "listing_filter", "form_start", "calculator_submit", "email_click", "phone_click", "private_access_requested"];
    var receipt = isSeller && payload.calculator_id === "seller_financing" && payload.event_id;
    if (!receipt && allowed.indexOf(eventName) === -1) return;
    var params = new URLSearchParams(window.location.search);
    var listingId = (document.body && document.body.getAttribute("data-listing-id")) || payload.listing_id || "";
    var event = {
      event_name: eventName,
      listing_id: listingId,
      page_path: window.location.pathname,
      session_id: sellerQA ? "" : trackingSessionId(),
      source: params.get("utm_source") || "",
      medium: params.get("utm_medium") || "",
      campaign: params.get("utm_campaign") || "",
      metadata: {
        page_type: getPageType(),
        event_label: payload.event_label || "",
        event_section: payload.event_section || "",
        lead_type: payload.lead_type || ""
      }
    };
    if (receipt) {
      event.page_path = sellerPath;
      event.metadata.event_id = receipt;
      event.metadata.calculator_id = payload.calculator_id;
      event.metadata.event_section = "calculator";
      event.metadata.tag_state = payload.tag_state;
      event.metadata.qa_test = payload.qa_test;
      var campaign = new URL(payload.page_location).searchParams;
      event.source = campaign.get("utm_source") || "";
      event.medium = campaign.get("utm_medium") || "";
      event.campaign = campaign.get("utm_campaign") || "";
      if (sellerQA) event.session_id = "";
      return sendCalculation(JSON.stringify(event));
    }
    var data = JSON.stringify(event);
    try {
      if (navigator.sendBeacon) {
        navigator.sendBeacon("/api/events", new Blob([data], { type: "application/json" }));
      } else {
        fetch("/api/events", { method: "POST", headers: { "content-type": "application/json" }, body: data, keepalive: true }).catch(function(){});
      }
    } catch (e) {}
  }

  function sendCalculation(data) {
    // Retry a refused or lost write with the same ID, without resending GA4.
    function post() {
      return fetch("/api/events", {
        method: "POST", headers: { "content-type": "application/json" },
        body: data, keepalive: true
      });
    }
    function fallback() {
      try { navigator.sendBeacon("/api/events", new Blob([data], { type: "application/json" })); } catch (_) {}
    }
    try {
      post().then(function (response) {
        if (response.status >= 500) fallback();
      }, fallback);
    } catch (_) { fallback(); }
  }

  window.BBAS = window.BBAS || {};
  window.BBAS.track = track;
  window.BBAS.pagePayload = getPagePayload;

  function initMobileNav() {
    var root = document.querySelector("[data-bbas-header]");
    var toggle = document.querySelector("[data-bbas-nav-toggle]");
    var mobile = document.querySelector("[data-bbas-mobile-nav]");
    var resourceMenu = root && root.querySelector(".bbas-nav__menu");

    if (!root || !toggle || !mobile) return false;
    if (toggle.dataset.bbasNavBound === "true") return true;

    toggle.dataset.bbasNavBound = "true";

    function closeMenu() {
      mobile.hidden = true;
      toggle.setAttribute("aria-expanded", "false");
      toggle.setAttribute("aria-label", "Open menu");
      document.documentElement.classList.remove("bbas-menu-open");
    }

    function openMenu() {
      mobile.hidden = false;
      toggle.setAttribute("aria-expanded", "true");
      toggle.setAttribute("aria-label", "Close menu");
      document.documentElement.classList.add("bbas-menu-open");
      track("mobile_menu_open", { event_category: "navigation" });
    }

    toggle.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();

      var expanded = toggle.getAttribute("aria-expanded") === "true";
      if (expanded) closeMenu();
      else openMenu();
    });

    document.addEventListener("click", function (e) {
      if (resourceMenu && resourceMenu.open && !resourceMenu.contains(e.target)) {
        resourceMenu.removeAttribute("open");
      }

      var closeHit = closest(e.target, "[data-bbas-nav-close]");
      if (closeHit) {
        closeMenu();
        return;
      }

      if (mobile.hidden) return;

      var insideHeader = closest(e.target, "[data-bbas-header]");
      if (!insideHeader) closeMenu();
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        closeMenu();
        if (resourceMenu) resourceMenu.removeAttribute("open");
      }
    });

    window.addEventListener("resize", function () {
      if (window.innerWidth >= 901) closeMenu();
      else if (resourceMenu) resourceMenu.removeAttribute("open");
    });

    closeMenu();
    return true;
  }

  function initMobileNavBoot() {
    if (initMobileNav()) return;

    var observer = new MutationObserver(function () {
      if (initMobileNav()) observer.disconnect();
    });

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true
    });

    window.setTimeout(function () {
      observer.disconnect();
      initMobileNav();
    }, 4000);
  }

  function initEnhancedPageView() {
    track("page_view_enhanced", {
      event_category: "page",
      referrer: document.referrer || ""
    });
  }

  function initScrollDepth() {
    function onScroll() {
      var doc = document.documentElement;
      var body = document.body;
      var scrollTop = window.pageYOffset || doc.scrollTop || body.scrollTop || 0;
      var height = Math.max(
        body.scrollHeight,
        doc.scrollHeight,
        body.offsetHeight,
        doc.offsetHeight,
        body.clientHeight,
        doc.clientHeight
      ) - window.innerHeight;

      if (height <= 0) return;

      var percent = Math.min(100, Math.round((scrollTop / height) * 100));
      SCROLL_DEPTHS.forEach(function (depth) {
        if (percent >= depth && !sentScrollDepths[depth]) {
          sentScrollDepths[depth] = true;
          track("scroll_depth", {
            event_category: "engagement",
            scroll_percent: depth
          });
        }
      });
    }

    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  function initClickTracking() {
    document.addEventListener("click", function (e) {
      var link = closest(e.target, "a[href]");
      var explicit = closest(e.target, "[data-analytics-event]");
      var explicitTracked = false;

      // An older cached button must not also count the click.
      if (isSeller && explicit && explicit.getAttribute("data-analytics-event") === "calculator_submit") return;
      if (explicit) {
        explicitTracked = true;
        track(explicit.getAttribute("data-analytics-event") || "cta_click", {
          event_category: "interaction",
          event_label: explicit.getAttribute("data-analytics-label") || explicit.textContent.trim().slice(0, 120),
          event_location: explicit.getAttribute("data-analytics-location") || "unknown",
          event_section: explicit.getAttribute("data-analytics-section") || "unknown",
          event_goal: explicit.getAttribute("data-analytics-goal") || getPrimaryGoal(),
          listing_id: explicit.getAttribute("data-listing-id") || (closest(explicit, "[data-listing-id]") && closest(explicit, "[data-listing-id]").getAttribute("data-listing-id")) || "",
          destination_url: explicit.getAttribute("href") || ""
        });
      }

      if (!link) return;

      var href = link.getAttribute("href") || "";
      var text = (link.textContent || "").trim().replace(/\s+/g, " ").slice(0, 120);
      var url;

      try {
        url = new URL(href, window.location.origin);
      } catch (err) {
        return;
      }

      if (href.indexOf("mailto:") === 0) {
        track("email_click", { event_category: "lead", event_label: text || href, destination_url: href });
        return;
      }

      if (href.indexOf("tel:") === 0) {
        track("phone_click", { event_category: "lead", event_label: text || href, destination_url: href });
        return;
      }

      /* Avoid double-counting a CTA/listing/blog link when it already has
         an explicit data-analytics-event attribute. */
      if (explicitTracked) return;

      if (url.origin === window.location.origin) {
        var eventName = "internal_link_click";
        if (link.matches(".btn, .hero-btn, .listing-btn, .contact-btn, .home-text-link")) eventName = "cta_click";
        if (getPath(url.href).indexOf("/listings/") === 0) eventName = "listing_click";
        if (getPath(url.href).indexOf("/blog/") === 0) eventName = "blog_link_click";

        track(eventName, {
          event_category: "navigation",
          event_label: link.getAttribute("data-analytics-label") || text || getPath(url.href),
          destination_url: url.href,
          destination_path: getPath(url.href),
          event_section: link.getAttribute("data-analytics-section") || "inferred"
        });
      } else {
        track("outbound_link_click", {
          event_category: "navigation",
          event_label: text || url.hostname,
          destination_url: url.href,
          destination_domain: url.hostname
        });
      }
    });
  }

  function initFormTracking() {
    document.addEventListener("input", function (e) {
      var form = closest(e.target, "form");
      if (!form || !form.hasAttribute("data-analytics-form")) return;

      var key = form.getAttribute("id") || form.getAttribute("name") || form.getAttribute("data-analytics-form") || "form";
      if (formStarted[key]) return;
      formStarted[key] = true;

      track("form_start", {
        event_category: "form",
        form_id: key,
        form_name: form.getAttribute("data-analytics-form") || key,
        event_goal: form.getAttribute("data-analytics-goal") || getPrimaryGoal()
      });
    }, true);

    document.addEventListener("submit", function (e) {
      var form = e.target;
      if (!form || !form.matches || !form.matches("form[data-analytics-form]")) return;

      var key = form.getAttribute("id") || form.getAttribute("name") || form.getAttribute("data-analytics-form") || "form";
      track("form_submit_attempt", {
        event_category: "form",
        form_id: key,
        form_name: form.getAttribute("data-analytics-form") || key,
        event_goal: form.getAttribute("data-analytics-goal") || getPrimaryGoal()
      });
    }, true);

    document.addEventListener("bbas:form-success", function (e) {
      var details = e.detail || {};
      var payload = {
        event_category: "form",
        form_id: details.form_id || "form",
        form_name: details.form_name || "form",
        event_goal: details.goal || getPrimaryGoal(),
        lead_type: details.lead_type || details.goal || "website_inquiry",
        listing_id: details.listing_id || "",
        inquiry_id: details.inquiry_id || "",
        notification_sent: details.notification_sent === true
      };
      track("form_submit_success", payload);
      /* GA4's recommended lead event is emitted only after the server confirms
         that the inquiry was saved. */
      track("generate_lead", payload);
    });

    document.addEventListener("bbas:form-error", function (e) {
      track("form_submit_error", {
        event_category: "form",
        form_id: e.detail && e.detail.form_id ? e.detail.form_id : "form",
        form_name: e.detail && e.detail.form_name ? e.detail.form_name : "form",
        error_message: e.detail && e.detail.message ? e.detail.message : "unknown"
      });
    });
  }

  function initFaqTracking() {
    document.addEventListener("toggle", function (e) {
      var details = e.target;
      if (!details || details.tagName !== "DETAILS" || !details.open) return;

      var summary = details.querySelector("summary");
      track("faq_expand", {
        event_category: "engagement",
        event_label: summary ? summary.textContent.trim().slice(0, 120) : "FAQ",
        event_section: details.getAttribute("data-analytics-section") || "faq"
      });
    }, true);
  }

  function initFormHelpers() {
    window.BBAS = window.BBAS || {};

    window.BBAS.formSuccess = window.BBAS.formSuccess || function (form, goal, params) {
      params = params || {};
      var formId = params.form_id || (form && (form.getAttribute("id") || form.getAttribute("name") || form.getAttribute("data-analytics-form"))) || "form";
      document.dispatchEvent(new CustomEvent("bbas:form-success", {
        detail: {
          form_id: formId,
          form_name: params.form_name || (form && form.getAttribute("data-analytics-form")) || formId,
          goal: goal || getPrimaryGoal(),
          lead_type: params.lead_type || goal || getPrimaryGoal(),
          listing_id: params.listing_id || "",
          inquiry_id: params.inquiry_id || "",
          notification_sent: params.notification_sent === true
        }
      }));
    };

    window.BBAS.formError = window.BBAS.formError || function (form, message) {
      var formId = form && (form.getAttribute("id") || form.getAttribute("name") || form.getAttribute("data-analytics-form")) || "form";
      document.dispatchEvent(new CustomEvent("bbas:form-error", {
        detail: {
          form_id: formId,
          form_name: form && form.getAttribute("data-analytics-form") || formId,
          message: message || "unknown"
        }
      }));
    };
  }

  function boot() {
    if (isSeller && (sellerOptOut() || sellerQA)) {
      initMobileNavBoot();
      return;
    }
    ensureAnalytics();
    initFormHelpers();
    initMobileNavBoot();
    initEnhancedPageView();
    initScrollDepth();
    initClickTracking();
    initFormTracking();
    initFaqTracking();
  }

  ready(boot);
})();
