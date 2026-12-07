const ALLOWED_TAGS = new Set([
  "a",
  "b",
  "br",
  "div",
  "em",
  "h1",
  "h2",
  "h3",
  "i",
  "img",
  "li",
  "ol",
  "p",
  "span",
  "strong",
  "table",
  "tbody",
  "td",
  "th",
  "thead",
  "tr",
  "u",
  "ul",
  "body",
  "html",
  "head",
  "meta",
  "title",
]);

const ALLOWED_ATTR = new Set([
  "align",
  "alt",
  "bgcolor",
  "border",
  "cellpadding",
  "cellspacing",
  "colspan",
  "height",
  "href",
  "lang",
  "role",
  "src",
  "style",
  "target",
  "valign",
  "width",
  "charset",
  "content",
  "name",
]);

const SAFE_HREF = /^(https?:\/\/|mailto:|tel:|cid:)/i;
const BLOCKED_STYLE =
  /(expression\s*\(|javascript:|@import|behavior:|<\/style|<script)/i;

function stripDangerousUrls(attrs: string): string {
  return attrs.replace(
    /\s(href|src)\s*=\s*("([^"]*)"|'([^']*)'|[^\s>]+)/gi,
    (match, attr, _q, dbl, sgl) => {
      const value = (dbl ?? sgl ?? "").trim();
      if (attr.toLowerCase() === "href") {
        if (!value || !SAFE_HREF.test(value)) {
          return match.includes("<a") ? "" : "";
        }
        return ` href="${value.replace(/"/g, "&quot;")}"`;
      }
      if (attr.toLowerCase() === "src") {
        if (!value.startsWith("cid:")) return "";
        return ` src="${value.replace(/"/g, "&quot;")}"`;
      }
      return match;
    }
  );
}

function sanitizeStyleAttr(style: string): string {
  const trimmed = style.trim();
  if (!trimmed || BLOCKED_STYLE.test(trimmed)) return "";
  return trimmed.replace(/"/g, "'");
}

/** Lightweight allowlist sanitizer for partner HTML emails (no script/stylesheet). */
export function sanitizePartnerEmailHtml(html: string): string {
  if (!html.includes("<")) return html;

  let normalized = html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "");

  return normalized.replace(/<\/?([a-zA-Z][\w:-]*)([^>]*)>/g, (full, tagName, rawAttrs) => {
    const tag = String(tagName).toLowerCase();
    if (tag === "script" || tag === "style" || tag === "iframe" || tag === "object") {
      return "";
    }
    if (!ALLOWED_TAGS.has(tag)) return "";

  const isClose = full.startsWith("</");
    if (isClose) return `</${tag}>`;

    const attrs = String(rawAttrs ?? "")
      .replace(/\s(on\w+)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
      .replace(/\sstyle\s*=\s*("([^"]*)"|'([^']*)')/gi, (_m, _q, dbl, sgl) => {
        const cleaned = sanitizeStyleAttr(dbl ?? sgl ?? "");
        return cleaned ? ` style="${cleaned}"` : "";
      });

    const cleanedAttrs = stripDangerousUrls(
      attrs
        .replace(/\s([a-zA-Z_:][\w:.-]*)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/g, (match, name) => {
          const key = String(name).toLowerCase();
          return ALLOWED_ATTR.has(key) ? match : "";
        })
        .trim()
    );

    if (tag === "a" && !/href\s*=/.test(cleanedAttrs)) {
      return "";
    }
    return cleanedAttrs ? `<${tag} ${cleanedAttrs}>` : `<${tag}>`;
  }).replace(/javascript:/gi, "");
}

const EMAIL_SPLIT = /\r?\n/;

export function parseRecipientEmailList(input: string): string[] {
  const emails = input
    .split(/[,;]/)
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const email of emails) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error(`Invalid recipient email: ${email}`);
    }
    if (email.includes("\n") || email.includes("\r")) {
      throw new Error("Recipient email must not contain line breaks.");
    }
    if (seen.has(email)) continue;
    seen.add(email);
    unique.push(email);
  }
  if (unique.length === 0) {
    throw new Error("Enter at least one recipient email address.");
  }
  return unique;
}

export function normalizeEmailSubject(subject: string): string {
  const cleaned = subject.replace(EMAIL_SPLIT, " ").trim();
  if (!cleaned) throw new Error("Subject is required.");
  if (cleaned.length > 240) throw new Error("Subject is too long.");
  return cleaned;
}