/** Minimal HTML templating helpers. Every dynamic value goes through esc(). */

export function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** External link that opens in the same tab, with rel attributes safe for third-party sites. */
export function extLink(url: string, text: string, cls = 'link'): string {
  return `<a class="${cls}" href="${esc(url)}" rel="noopener noreferrer">${esc(text)}</a>`;
}

/** JSON for <script type="application/ld+json">, safe against "</script>" breakouts. */
export function jsonLd(obj: unknown): string {
  return `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;
}
