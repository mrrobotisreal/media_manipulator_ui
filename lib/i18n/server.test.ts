/**
 * MM157: `getServerT(...)(key, { returnObjects: true, values })` fills `{{name}}` in every
 * string leaf. Before, `values` were ignored for arrays, and the Medi tutorial's step lists
 * and FAQ printed a literal `{{brand}}`.
 */
import { describe, expect, it } from 'vitest';

import { MEDI_BRAND } from '@/lib/assistant/brand';
import { getServerT } from '@/lib/i18n/server';

const K = 'tutorials.tutorials.medi.page';

describe('getServerT returnObjects interpolation (MM157)', () => {
  const t = getServerT('interface', 'en-US');

  it('fills values in every string of an array', () => {
    const steps = t(`${K}.find.steps`, { returnObjects: true, values: { brand: MEDI_BRAND } }) as string[];
    expect(steps.length).toBeGreaterThan(0);
    expect(steps.join(' ')).not.toMatch(/\{\{\s*brand\s*\}\}/);
    expect(steps.join(' ')).toContain(MEDI_BRAND);
  });

  it('fills values in nested objects too', () => {
    const faq = t(`${K}.faq.items`, { returnObjects: true, values: { brand: MEDI_BRAND } }) as Array<{ q: string; a: string }>;
    expect(JSON.stringify(faq)).not.toMatch(/\{\{\s*brand\s*\}\}/);
  });

  it('leaves the raw bundle untouched without values', () => {
    const raw = t(`${K}.find.steps`, { returnObjects: true }) as string[];
    expect(raw.join(' ')).toMatch(/\{\{brand\}\}/);
  });
});
