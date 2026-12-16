/* Sequoia Bridge — the only place the booking link is set.
   bookingUrl is used by the header, hero, and closing buttons.
   Clear bookingUrl to fall back to bookingEmail. */
window.SEQUOIA_SITE = {
  bookingUrl: "https://calendly.com/jobchen786/30min",
  bookingEmail: "hello@sequoiabridge.us",
  bookingSubject: "Book a 30-min call / 预约 30 分钟",
  // Set a verified https://formspree.io/f/FORM_ID after provider acceptance tests. Empty = email draft only.
  formEndpoint: ""
};
