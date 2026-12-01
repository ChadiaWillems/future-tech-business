/**
 * Duplicate detection for companies.
 *
 * A company is a duplicate when
 *  1. the VAT number is the same, or
 *  2. the name is "the same" within the same city.
 *
 * "The same" is broader than identical text, because the CSV deliberately contains variants such as
 * "Delta Logistiek NV" / "Delta Logistics N.V." or "Architecten Dewaele & Co" / "Dewaele en Co architecten".
 * So we normalize: lowercase, no accents or punctuation, legal forms (NV, BV, VZW…) and filler words
 * removed, known abbreviations expanded (ZH → ziekenhuis), and then compare the words regardless of
 * order, with a small tolerance for typos.
 */

/** Legal forms and Dutch filler words that do not identify a company. */
const IGNORED_WORDS = new Set([
  'nv', 'bv', 'bvba', 'vzw', 'cv', 'cvba', 'sa', 'srl', 'sprl', 'vof', 'comm', 'co', 'en', 'and', 'de', 'het', 'van', 'den',
]);

const ABBREVIATIONS: Record<string, string> = {
  zh: 'ziekenhuis',
  az: 'ziekenhuis',
};

/** "be 0554 504 766" → "BE0554.504.766" */
export function normalizeVat(vat: string | null | undefined): string | null {
  if (!vat) return null;
  const digits = vat.replace(/\D/g, '');
  if (!digits) return null;
  const ten = digits.length === 9 ? `0${digits}` : digits;
  if (ten.length !== 10) return vat.trim().toUpperCase();
  return `BE${ten.slice(0, 4)}.${ten.slice(4, 7)}.${ten.slice(7)}`;
}

export function isValidVatFormat(vat: string | null): boolean {
  return !!vat && /^BE[01]\d{3}\.\d{3}\.\d{3}$/.test(vat);
}

export function nameTokens(name: string): string[] {
  const clean = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\./g, '') // N.V. -> nv
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return clean
    .split(' ')
    .flatMap((w) => (ABBREVIATIONS[w] ?? w).split(' '))
    .filter((w) => w && !IGNORED_WORDS.has(w));
}

function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let previous = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = tmp;
    }
  }
  return dp[b.length];
}

function wordsMatch(a: string, b: string): boolean {
  if (a === b) return true;
  const longest = Math.max(a.length, b.length);
  if (longest < 5) return false; // short words must be identical
  return 1 - levenshtein(a, b) / longest >= 0.75;
}

/** Score between 0 and 1: which share of the words of both names match. */
export function nameSimilarity(a: string, b: string): number {
  const wa = nameTokens(a);
  const wb = nameTokens(b);
  if (!wa.length || !wb.length) return 0;
  const [short, long] = wa.length <= wb.length ? [wa, wb] : [wb, wa];
  const remaining = [...long];
  let found = 0;
  for (const w of short) {
    const idx = remaining.findIndex((v) => wordsMatch(w, v));
    if (idx >= 0) {
      found++;
      remaining.splice(idx, 1);
    }
  }
  // All words of the shorter name found (and at least 2) also counts as the same.
  if (found === short.length && short.length >= 2) return 1;
  return found / long.length;
}

export const NAME_THRESHOLD = 0.75;

export interface DuplicateCandidate {
  _id: unknown;
  name: string;
  city: string;
  vatNumber: string | null;
}

export interface DuplicateMatch<T extends DuplicateCandidate> {
  company: T;
  reason: 'vat' | 'name-city';
  score: number;
}

/** Finds the best duplicate in a list of existing companies. */
export function findDuplicate<T extends DuplicateCandidate>(
  candidate: { name: string; city?: string | null; vatNumber?: string | null },
  existing: T[],
): DuplicateMatch<T> | null {
  const vat = normalizeVat(candidate.vatNumber);
  if (vat) {
    const byVat = existing.find((c) => normalizeVat(c.vatNumber) === vat);
    if (byVat) return { company: byVat, reason: 'vat', score: 1 };
  }
  const city = (candidate.city ?? '').trim().toLowerCase();
  let best: DuplicateMatch<T> | null = null;
  for (const c of existing) {
    if ((c.city ?? '').trim().toLowerCase() !== city) continue;
    // Two different, valid VAT numbers are never the same company.
    const otherVat = normalizeVat(c.vatNumber);
    if (vat && otherVat && vat !== otherVat) continue;
    const score = nameSimilarity(candidate.name, c.name);
    if (score >= NAME_THRESHOLD && (!best || score > best.score)) {
      best = { company: c, reason: 'name-city', score };
    }
  }
  return best;
}
