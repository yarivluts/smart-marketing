import { describe, expect, it } from 'vitest';
import he from './he.json';

describe('Hebrew field-mapping check speaks to everyone', () => {
  it('uses the plural command form when pointing at the errors above', () => {
    expect(he.FieldMappings.applyToDeliveryValidationChanged).toContain('ראו שגיאות למעלה');
    expect(he.FieldMappings.applyToDeliveryValidationChanged).not.toContain('ראה ');
  });
});
