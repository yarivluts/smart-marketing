import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

const KINDS = ['event', 'entity', 'measure'] as const;

describe('field mappings name the kind of data in plain words', () => {
  for (const [lang, copy] of [['en', en], ['he', he]] as const) {
    it(`${lang}: every kind has a name, so a raw code never shows`, () => {
      for (const kind of KINDS) {
        const name = copy.FieldMappings.kindNames[kind];
        expect(name, kind).toBeTruthy();
        expect(name).not.toBe(kind);
      }
    });
    it(`${lang}: the summary and flow lines take the plain name with a space after the colon`, () => {
      expect(copy.FieldMappings.mappingSummary).toContain('{kind}: {schemaName}');
      expect(copy.FieldMappings.flowSchemaSub).toContain('{kind}');
    });
  }
  it('Hebrew names are Hebrew', () => {
    for (const kind of KINDS) expect(he.FieldMappings.kindNames[kind]).toMatch(/[֐-׿]/);
  });
});
