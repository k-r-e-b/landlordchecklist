/**
 * Design guard: the forest-green palette replaced the concept's terracotta accents.
 * No orange, amber or terracotta colour may appear in the sources or the built CSS/HTML.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '..');

function files(dir: string, exts: RegExp): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p, exts) : exts.test(f) ? [p] : [];
  });
}

/** Terracotta / burnt orange from concept-1.html, plus the old amber focus ring. */
const BANNED_HEX = ['#b4532a', '#f0dccf', '#8e3e1d', '#b45309', '#d97706', '#f59e0b', '#ea580c', '#c2410c', '#9a3412', '#fb923c'];
/** Tailwind utility families that read as orange or amber. */
const BANNED_UTILITIES = /\b(?:bg|text|border|ring|outline|from|to|via|accent|decoration|fill|stroke)-(?:orange|amber|yellow)-\d{2,3}\b/;
/** Tailwind v4 emits palette colours as custom properties; none of these families may end up in the CSS. */
const BANNED_VARS = /--color-(?:orange|amber|yellow)-/;

describe('no orange or terracotta anywhere', () => {
  const sources = [...files(join(root, 'src'), /\.(ts|css)$/), join(root, 'public', 'favicon.svg')];

  it('source files use no orange/amber utilities or terracotta hex values', () => {
    for (const f of sources) {
      const text = readFileSync(f, 'utf8');
      expect(text, f).not.toMatch(BANNED_UTILITIES);
      for (const hex of BANNED_HEX) expect(text.toLowerCase(), `${f} ${hex}`).not.toContain(hex);
    }
  });

  it('the forest-green accent is the focus ring and favicon colour', () => {
    const css = readFileSync(join(root, 'src/styles/main.css'), 'utf8');
    expect(css).toContain('--color-forest: #1e4d3b');
    expect(css).toMatch(/:focus-visible \{ outline: 3px solid var\(--color-forest\)/);
    expect(readFileSync(join(root, 'public/favicon.svg'), 'utf8')).toContain('#1E4D3B');
  });

  it('built CSS and HTML contain no orange/amber/terracotta colours', () => {
    const dist = join(root, 'dist');
    const built = files(dist, /\.(css|html|svg)$/);
    expect(built.length).toBeGreaterThan(0);
    for (const f of built) {
      const text = readFileSync(f, 'utf8');
      expect(text, f).not.toMatch(BANNED_VARS);
      for (const hex of BANNED_HEX) expect(text.toLowerCase(), `${f} ${hex}`).not.toContain(hex);
    }
  });

  it('pages load no external fonts', () => {
    for (const f of files(join(root, 'dist'), /\.(css|html)$/)) {
      const text = readFileSync(f, 'utf8');
      expect(text, f).not.toMatch(/fonts\.googleapis|fonts\.gstatic|@font-face[^}]*https?:/);
    }
  });
});
