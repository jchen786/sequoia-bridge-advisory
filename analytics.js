/* GA4 events for the existing G-9ZK3WSMS3L tag. */
(function () {
  function track(name, params) {
    if (typeof window.gtag !== "function") return;
    if (params) window.gtag("event", name, params);
    else window.gtag("event", name);
  }

  function ctaLocation(el) {
    if (el.closest("nav")) return "header";
    if (el.closest("#hero")) return "hero";
    if (el.closest("#book") || el.closest(".cta-section")) return "closing band";
    if (el.closest("footer")) return "footer";
    return "body";
  }

  document.addEventListener("click", function (event) {
    var node = event.target;
    if (!node || !node.closest) return;
    var link = node.closest("a");
    if (!link) return;
    var href = link.getAttribute("href") || "";
    if (link.classList.contains("js-book")) {
      track("cta_click", { location: ctaLocation(link) });
    }
    if (href.indexOf("mailto:") === 0) {
      track("email_click");
      return;
    }
    var url;
    try {
      url = new URL(link.href, window.location.href);
    } catch (err) {
      return;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") return;
    var domain = url.hostname.replace(/^www\./, "");
    if (domain && domain !== "sequoiabridge.us") {
      track("outbound_click", { domain: domain, url: url.href });
    }
  });

  function formValue(form, name) {
    var field = form.elements[name];
    return field ? String(field.value || "").replace(/^\s+|\s+$/g, "") : "";
  }

  function openMailto(form, data) {
    var action = form.getAttribute("action") || "mailto:jchen822@hotmail.com";
    var to = "jchen822@hotmail.com";
    var match = /^mailto:([^?]+)/i.exec(action);
    if (match && match[1]) to = decodeURIComponent(match[1]);
    var body = "Name: " + data.name + "\nEmail: " + data.email + "\n\n" + data.message;
    window.location.assign("mailto:" + to + "?subject=" + encodeURIComponent("Sequoia Bridge") + "&body=" + encodeURIComponent(body));
  }

  function bindContactForm() {
    var form = document.getElementById("contact-form");
    if (!form) return;
    var status = document.getElementById("contact-status");
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var data = {
        name: formValue(form, "name"),
        email: formValue(form, "email"),
        message: formValue(form, "message")
      };
      if (!data.name || !data.email || !data.message) return;
      track("contact_submit");
      var endpoint = String((window.SEQUOIA_SITE || {}).formEndpoint || "").replace(/^\s+|\s+$/g, "");
      if (!endpoint) {
        if (status) status.textContent = "Opening email.";
        openMailto(form, data);
        return;
      }
      if (status) status.textContent = "Sending.";
      fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify(data)
      }).then(function (response) {
        if (!response.ok) throw new Error(String(response.status));
        if (status) status.textContent = "Sent.";
        form.reset();
      }).catch(function () {
        if (status) status.textContent = "Opening email.";
        openMailto(form, data);
      });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindContactForm);
  } else {
    bindContactForm();
  }
})();
