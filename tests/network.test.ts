import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const files = walk(join(__dirname, '..', 'src')).filter((f) => f.endsWith('.ts'));
const source = (suffix: string) => readFileSync(files.find((f) => f.replace(/\\/g, '/').endsWith(suffix))!, 'utf8');

describe('network scope (acceptance criterion 13)', () => {
  it('only the postcode module (and the same-origin service worker) makes requests', () => {
    const callers = files.filter((f) => /\bfetch\s*\(|XMLHttpRequest|sendBeacon|new WebSocket|EventSource/.test(readFileSync(f, 'utf8')));
    // sw-template.ts is the offline service worker: it only re-fetches this site's own files.
    const allowed = ['lib/postcode.ts', 'app/app.ts', 'lib/sw-template.ts'];
    for (const f of callers) expect(allowed.some((a) => f.replace(/\\/g, '/').endsWith(a)), f).toBe(true);
    // app.ts only wraps window.fetch to pass it into the postcode module.
    expect(source('app/app.ts').match(/\bfetch\s*\(/g) ?? []).toHaveLength(1);
  });

  it('no API hosts are hard-coded in the source (the postcodes.io endpoint comes from the data)', () => {
    const hosts = new Set<string>();
    for (const f of files) {
      for (const m of readFileSync(f, 'utf8').matchAll(/https:\/\/(api\.[a-z0-9.-]+)/g)) hosts.add(m[1]!);
    }
    expect([...hosts]).toEqual([]);
    // The postcodes.io endpoint comes from the reference data.
    expect(readFileSync(join(__dirname, '..', 'data', 'prs-reference.json'), 'utf8')).toContain('https://api.postcodes.io/postcodes/{postcode}');
  });

  it('contains no payment or licensing code', () => {
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).not.toMatch(/lemon\s?squeezy|licence key|license_key|PRICE_GBP|DEMO_UNLOCK|Register-Ready Plus/i);
    }
  });

  it('the service worker ignores cross-origin and non-GET requests', () => {
    const sw = source('lib/sw-template.ts');
    expect(sw).toContain("if (req.method !== 'GET') return;");
    expect(sw).toContain('if (url.origin !== self.location.origin');
  });
});
