/* Sequoia Bridge conversion tracking — review candidate, not deployed. */
(function () {
  'use strict';
  const cfg = window.SEQUOIA_SITE || {};
  const $ = (id) => document.getElementById(id);
  function track(name, params = {}) {
    try { if (typeof window.gtag === 'function') window.gtag('event', name, params); }
    catch (_) { /* Analytics must not interrupt booking or contact. */ }
  }
  function lead(type) { track('generate_lead', { lead_type: type, measurement_version: 'v2' }); }
  function locationOf(el) {
    if (el.closest('nav')) return 'header';
    if (el.closest('#hero')) return 'hero';
    if (el.closest('#book') || el.closest('.cta-section')) return 'closing_band';
    if (el.closest('footer')) return 'footer';
    return 'body';
  }
  document.addEventListener('click', (e) => {
    const a = e.target?.closest?.('a');
    if (!a) return;
    const href = a.getAttribute('href') || '';
    if (a.classList.contains('js-book')) track('cta_click', { location: locationOf(a) });
    if (href.startsWith('mailto:')) { track('email_click'); return; }
    let u;
    try { u = new URL(a.href, window.location.href); } catch (_) { return; }
    if (!['https:', 'http:'].includes(u.protocol)) return;
    const domain = u.hostname.replace(/^www\./, '');
    if (domain !== 'sequoiabridge.us' && domain !== window.location.hostname) {
      // Fixed category, not raw URL or arbitrary hostname (may contain user data).
      const category = domain === 'calendly.com' ? 'calendly' : domain === 'linkedin.com' ? 'linkedin' : 'other';
      track('outbound_click', { destination: category });
      if (category === 'calendly' && a.id === 'booking-fallback') track('booking_external_click');
    }
  });
  function bindContactForm() {
    const form = $('contact-form');
    if (!form) return;
    const status = $('contact-status');
    const button = form.querySelector('[type="submit"]');
    const endpoint = String(cfg.formEndpoint || '').trim();
    const email = String(cfg.bookingEmail || 'hello@sequoiabridge.us');
    let sending = false, started = false, completed = false;
    const say = (message) => { if (status) status.textContent = message; };
    const lock = (locked) => { sending = locked; if (button) button.disabled = locked; };
    // This provider adapter is intentionally limited to Formspree public form IDs.
    const validEndpoint = /^https:\/\/formspree\.io\/f\/[A-Za-z0-9]+$/.test(endpoint);
    if (!endpoint && button) button.textContent = 'Open email app / 打开邮件应用';
    if (!endpoint) say('You will need to send the email yourself. / 需在邮件应用中自行发送。');
    if (endpoint && !validEndpoint) say('Contact service unavailable. Please use the email link.');
    form.addEventListener('input', () => {
      if (!started) { started = true; track('contact_start'); }
      if (completed) { completed = false; if (button) button.disabled = false; }
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (sending || completed || !form.reportValidity()) return;
      const data = Object.fromEntries(['name', 'email', 'message'].map((k) => [k, String(form.elements[k].value || '').trim()]));
      if (!data.name || !data.email || !data.message) return;
      track('contact_attempt', { method: endpoint ? 'form' : 'mailto' });
      if (!endpoint) {
        track('contact_mailto_open');
        say('Opening email app; send the message there. / 请在邮件应用中确认发送。');
        const body = `Name: ${data.name}\nEmail: ${data.email}\n\n${data.message}`;
        window.location.assign(`mailto:${encodeURI(email)}?subject=${encodeURIComponent('Sequoia Bridge')}&body=${encodeURIComponent(body)}`);
        return;
      }
      if (!validEndpoint) { track('contact_error', { reason: 'config' }); return; }
      lock(true);
      say('Sending… / 正在提交…');
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      let reason = 'network_or_unknown';
      try {
        const r = await fetch(endpoint, {
          method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(data), signal: controller.signal, redirect: 'error', credentials: 'omit'
        });
        if (!r.ok) { reason = r.status === 429 ? 'rate_limit' : 'http_error'; throw new Error(reason); }
        reason = 'unconfirmed_response';
        const result = await r.json();
        // Fail closed: verify the provider's actual success contract in staging.
        if (result?.ok !== true) throw new Error(reason);
        completed = true;
        track('contact_success');
        lead('contact');
        form.reset();
        started = false;
        say('Message received. / 留言已接收。');
      } catch (_) {
        track('contact_error', { reason: controller.signal.aborted ? 'timeout_unknown' : reason });
        say('Receipt not confirmed. Please check before retrying, or use the email link. / 未确认接收，请核实后重试或使用邮件链接。');
      } finally {
        clearTimeout(timer);
        lock(false);
        if (completed && button) button.disabled = true;
      }
    });
  }
  function bindBooking() {
    const mount = $('calendly-embed');
    if (!mount) return;
    const fallback = $('booking-fallback');
    const status = $('booking-status');
    let url;
    try {
      url = new URL(cfg.bookingUrl);
      if (url.origin !== 'https://calendly.com') throw new Error('invalid booking origin');
    } catch (_) {
      if (status) status.textContent = 'Booking unavailable. Please contact us.';
      if (fallback) fallback.hidden = true;
      return;
    }
    // Site provenance for business reconciliation, not visitor PII or arbitrary query data.
    url.search = '';
    url.hash = '';
    url.searchParams.set('utm_source', 'sequoiabridge.us');
    url.searchParams.set('utm_medium', 'website');
    if (fallback) fallback.href = url.href;
    let viewed = false, selected = false;
    const seen = new Set();
    function seenBefore(id) {
      if (seen.has(id)) return true;
      seen.add(id);
      try {
        const key = 'sb.booking.v2:' + id;
        if (sessionStorage.getItem(key)) return true;
        sessionStorage.setItem(key, '1');
      } catch (_) { /* in-memory fallback */ }
      return false;
    }
    // Register before loading widget to avoid missing early messages.
    window.addEventListener('message', (e) => {
      const frame = mount.querySelector('iframe');
      if (e.origin !== 'https://calendly.com' || !frame || e.source !== frame.contentWindow) return;
      const event = e.data?.event;
      if (event === 'calendly.event_type_viewed' && !viewed) {
        viewed = true; track('booking_view');
      } else if (event === 'calendly.date_and_time_selected' && !selected) {
        selected = true; track('booking_time_selected');
      } else if (event === 'calendly.event_scheduled') {
        const uri = e.data?.payload?.invitee?.uri;
        // One invitee per booking; keep identifier local, never send to GA4.
        const id = typeof uri === 'string' && /^https:\/\/api\.calendly\.com\/scheduled_events\/[A-Za-z0-9-]+\/invitees\/[A-Za-z0-9-]+$/.test(uri) ? uri.split('/').pop() : null;
        if (!id || seenBefore(id)) return;
        track('booking_success');
        lead('booking');
        if (status) status.textContent = 'Booking confirmed. / 预约已确认。';
      }
    });
    if (window.Calendly?.initInlineWidget) {
      window.Calendly.initInlineWidget({ url: url.href, parentElement: mount });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://assets.calendly.com/assets/external/widget.js';
    script.async = true;
    script.onload = () => window.Calendly?.initInlineWidget({ url: url.href, parentElement: mount });
    script.onerror = () => { if (status) status.textContent = 'Calendar could not load. Use the direct booking link.'; };
    document.head.appendChild(script);
  }
  function init() { bindContactForm(); bindBooking(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
