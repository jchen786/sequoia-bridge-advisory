#!/usr/bin/env python3
"""Build static route pages from the homepage.

Reads the services section, the process section, the firm description,
and the Alisa Chen card from index.html. Does not edit the homepage.
"""

from html.parser import HTMLParser
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INDEX = ROOT / "index.html"
SITE = "https://sequoiabridge.us"
FAVICONS = """<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">"""
GA = """<!-- Google tag (gtag.js) -->
<script async src="https://www.googletagmanager.com/gtag/js?id=G-9ZK3WSMS3L"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
  gtag('config', 'G-9ZK3WSMS3L');
</script>"""
PAGE_SCRIPT = """<script src="/site.config.js"></script>
<script>
function bookingHref() {
  var cfg = window.SEQUOIA_SITE || {};
  var url = String(cfg.bookingUrl || "").replace(/^\\s+|\\s+$/g, "");
  if (url) return "/book/";
  var email = String(cfg.bookingEmail || "").replace(/^\\s+|\\s+$/g, "");
  if (!email) return "";
  var subject = cfg.bookingSubject || "Book a 30-min call";
  return "mailto:" + email + "?subject=" + encodeURIComponent(subject);
}
function applyBookingLinks() {
  var url = bookingHref();
  if (!url) return;
  var external = /^(https?:)?\\/\\//i.test(url);
  var nodes = document.querySelectorAll(".js-book");
  for (var i = 0; i < nodes.length; i++) {
    nodes[i].setAttribute("href", url);
    if (external) {
      nodes[i].setAttribute("target", "_blank");
      nodes[i].setAttribute("rel", "noopener noreferrer");
    } else {
      nodes[i].removeAttribute("target");
      nodes[i].removeAttribute("rel");
    }
  }
}
function toggleMobileNav() {
  var nav = document.getElementById("nav-links");
  if (nav) nav.classList.toggle("show");
}
function closeMobileNav() {
  var nav = document.getElementById("nav-links");
  if (nav) nav.classList.remove("show");
}
applyBookingLinks();
</script>
<script src="/analytics.js"></script>"""
EXTRA_CSS = """
.about-one{grid-template-columns:minmax(220px,280px)}
.contact-form{max-width:640px}
.form-status{min-height:1.4em;font-size:13px;color:var(--text-2);margin-top:12px}
"""


class SectionParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.sections = []
        self.footer = ""
        self._section = None
        self._footer = None

    def handle_starttag(self, tag, attrs):
        raw = self.get_starttag_text()
        attrs_d = dict(attrs)
        if tag == "section" and self._section is None and self._footer is None:
            self._section = {"id": attrs_d.get("id", ""), "depth": 1, "parts": [raw]}
            return
        if tag == "footer" and self._footer is None and self._section is None:
            self._footer = {"depth": 1, "parts": [raw]}
            return
        if self._section is not None:
            if tag == "section":
                self._section["depth"] += 1
            self._section["parts"].append(raw)
        elif self._footer is not None:
            if tag == "footer":
                self._footer["depth"] += 1
            self._footer["parts"].append(raw)

    def handle_endtag(self, tag):
        chunk = f"</{tag}>"
        if self._section is not None:
            self._section["parts"].append(chunk)
            if tag == "section":
                self._section["depth"] -= 1
                if self._section["depth"] == 0:
                    self.sections.append((self._section["id"], "".join(self._section["parts"])))
                    self._section = None
        elif self._footer is not None:
            self._footer["parts"].append(chunk)
            if tag == "footer":
                self._footer["depth"] -= 1
                if self._footer["depth"] == 0:
                    self.footer = "".join(self._footer["parts"])
                    self._footer = None

    def handle_data(self, data):
        self._write(data)

    def handle_entityref(self, name):
        self._write(f"&{name};")

    def handle_charref(self, name):
        self._write(f"&#{name};")

    def _write(self, data):
        if self._section is not None:
            self._section["parts"].append(data)
        elif self._footer is not None:
            self._footer["parts"].append(data)


def slice_element(html, start):
    match = re.match(r"<(\w+)", html[start:])
    if not match:
        raise SystemExit(f"No element at {start}")
    tag = match.group(1)
    depth = 0
    i = start
    token_open = re.compile(rf"<{tag}(?:\s|>|/)")
    token_close = f"</{tag}>"
    while i < len(html):
        next_open = token_open.search(html, i)
        next_close = html.find(token_close, i)
        if next_open and (next_close < 0 or next_open.start() < next_close):
            depth += 1
            i = html.find(">", next_open.start()) + 1
            continue
        if next_close >= 0:
            depth -= 1
            i = next_close + len(token_close)
            if depth == 0:
                return html[start:i]
            continue
        break
    raise SystemExit(f"Unbalanced <{tag}>")


def root_hashes(html):
    return re.sub(r'href="#([^"]*)"', r'href="/#\1"', html)


def absolutize_assets(html):
    html = html.replace('src="alisa-avatar.jpg"', 'src="/alisa-avatar.jpg"')
    html = html.replace("src='alisa-avatar.jpg'", "src='/alisa-avatar.jpg'")
    return html


def header():
    return """<nav>
<div class="nav-inner">
<a class="nav-logo" href="/">SEQUOIA <span>BRIDGE</span></a>
<div class="nav-links" id="nav-links">
<a href="/resume.html">Resume</a>
<a href="/services/">Services</a>
<a href="/#about">Team</a>
<a href="/#join">Join</a>
<a href="/contact/">Contact</a>
</div>
<a class="nav-cta js-book" href="/book/">预约 30 分钟 /<br class="cta-break"> Book a 30-min call</a>
<button class="nav-toggle" type="button" aria-label="Menu" onclick="toggleMobileNav()">&#9776;</button>
</div>
</nav>"""


def meta_block(title, description, path, robots="index, follow"):
    url = SITE + path
    lines = [
        f"<title>{title}</title>",
        FAVICONS,
        f'<meta name="description" content="{description}">',
        f'<meta name="robots" content="{robots}">',
    ]
    if "noindex" not in robots:
        lines.append(f'<link rel="canonical" href="{url}">')
        lines.extend([
            f'<meta property="og:title" content="{title}">',
            f'<meta property="og:description" content="{description}">',
            '<meta property="og:type" content="website">',
            f'<meta property="og:url" content="{url}">',
            f'<meta property="og:image" content="{SITE}/og-image.png">',
            '<meta property="og:image:type" content="image/png">',
            '<meta property="og:image:width" content="1200">',
            '<meta property="og:image:height" content="630">',
            '<meta property="og:image:alt" content="Sequoia Bridge — AI Native Cross-Border Advisory">',
            '<meta name="twitter:card" content="summary_large_image">',
            f'<meta name="twitter:title" content="{title}">',
            f'<meta name="twitter:description" content="{description}">',
            f'<meta name="twitter:image" content="{SITE}/og-image.png">',
            '<meta name="twitter:image:alt" content="Sequoia Bridge — AI Native Cross-Border Advisory">',
        ])
    return "\n".join(lines)


def page(title, description, path, body, robots="index, follow", style=""):
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<!-- Generated by scripts/build_pages.py. Do not edit by hand. -->
{meta_block(title, description, path, robots)}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:opsz,wght@14..32,300;14..32,400;14..32,500;14..32,600;14..32,700&display=swap" rel="stylesheet">
<style>
{style}
{EXTRA_CSS}
</style>
</head>
<body>
{GA}
{header()}
{body}
{PAGE_SCRIPT}
</body>
</html>
"""


def main():
    source = INDEX.read_text(encoding="utf-8")
    style_match = re.search(r"<style>(.*?)</style>", source, re.S)
    if not style_match:
        raise SystemExit("Homepage style block not found")
    style = style_match.group(1).strip()

    parser = SectionParser()
    parser.feed(source)
    sections = {sid: html for sid, html in parser.sections if sid}
    untitled = [html for sid, html in parser.sections if not sid]
    services = sections.get("services")
    about = sections.get("about")
    process = next((html for html in untitled if "How it works" in html), "")
    if not services or not process or not about or not parser.footer:
        raise SystemExit("Could not read services, process, about, or footer from index.html")

    services = absolutize_assets(services)
    process = absolutize_assets(process)
    footer = root_hashes(parser.footer)

    subtitle = re.search(r'<p class="subtitle">(.*?)</p>', about, re.S)
    if not subtitle:
        raise SystemExit("Firm description not found")
    description = re.sub(r"\s+", " ", subtitle.group(1)).strip()
    card_at = about.find('<div class="advisor-card"')
    if card_at < 0:
        raise SystemExit("Alisa Chen card not found")
    card = absolutize_assets(slice_element(about, card_at))
    if "Alisa Chen" not in card:
        raise SystemExit("First advisor card is not Alisa Chen")
    for name in ("James Liu", "Sarah Wang", "David Park", "Mia Zhang", "Eric Chen"):
        if name in card:
            raise SystemExit(f"About card unexpectedly includes {name}")

    services_page = page(
        "Services — Sequoia Bridge",
        "Whether you are preparing for IPO, entering the US market, or scaling your cross-border operations.",
        "/services/",
        f'<section class="page-title"><div class="container"><h1>Services</h1></div></section>\n{services}\n{process}',
        style=style,
    )
    about_page = page(
        "About — Sequoia Bridge",
        description,
        "/about/",
        f"""<section class="page-title"><div class="container"><h1>About</h1></div></section>
<section><div class="container">
<p class="subtitle">{description}</p>
<div class="advisor-grid about-one">
{card}
</div>
<p><a href="/#about">Team</a></p>
</div></section>""",
        style=style,
    )
    contact_page = page(
        "Contact — Sequoia Bridge",
        "Contact Sequoia Bridge.",
        "/contact/",
        """<section class="page-title"><div class="container"><h1>Contact</h1></div></section>
<section><div class="container">
<form id="contact-form" class="contact-form" action="mailto:hello@sequoiabridge.us" method="post" enctype="text/plain">
<div class="form-group"><label for="contact-name">Name</label><input id="contact-name" name="name" type="text" required autocomplete="name"></div>
<div class="form-group"><label for="contact-email">Email</label><input id="contact-email" name="email" type="email" required autocomplete="email"></div>
<div class="form-group"><label for="contact-message">Message</label><textarea id="contact-message" name="message" required></textarea></div>
<button class="btn btn-primary" type="submit">Send</button>
<p>Please do not include sensitive personal or financial information. If online submission is unavailable, send your message from your email application.</p>
<p><a href="mailto:hello@sequoiabridge.us">Email us directly / 直接发送邮件</a></p>
<p id="contact-status" class="form-status" role="status"></p>
</form>
<p style="margin-top:24px"><a class="js-book" href="/book/">预约 30 分钟 / Book a 30-min call</a></p>
</div></section>""",
        style=style,
    )
    book_page = page(
        "Book a 30-minute consultation — Sequoia Bridge",
        "Schedule an initial consultation about US market entry and cross-border advisory.",
        "/book/",
        """<section class="page-title"><div class="container"><h1>Book a 30-minute consultation / 预约咨询</h1></div></section>
<section><div class="container">
<p>Choose a time below, or use the direct booking link if the calendar does not load.</p>
<p><a id="booking-fallback" href="https://calendly.com/jobchen786/30min?utm_source=sequoiabridge.us&amp;utm_medium=website" target="_blank" rel="noopener noreferrer">Open Calendly directly</a> · <a href="/contact/">Contact us</a></p>
<p id="booking-status" role="status"></p>
<div id="calendly-embed" style="min-width:0;height:760px;overflow:auto"></div>
</div></section>""",
        robots="noindex, follow",
        style=style,
    )
    not_found = page(
        "Page not found — Sequoia Bridge",
        "This page is not on Sequoia Bridge.",
        "/404.html",
        """<section class="page-title"><div class="container"><h1>Page not found</h1>
<p><a href="/">Home</a></p>
</div></section>""",
        robots="noindex",
        style=style,
    )

    outputs = {
        ROOT / "services" / "index.html": services_page,
        ROOT / "about" / "index.html": about_page,
        ROOT / "contact" / "index.html": contact_page,
        ROOT / "book" / "index.html": book_page,
        ROOT / "404.html": not_found,
    }
    for path, html in outputs.items():
        if PAGE_SCRIPT not in html:
            raise SystemExit(f"Missing page script in {path}")
        html = html.replace(PAGE_SCRIPT, footer + "\n" + PAGE_SCRIPT, 1)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(html, encoding="utf-8")
        print(path.relative_to(ROOT))


if __name__ == "__main__":
    main()
