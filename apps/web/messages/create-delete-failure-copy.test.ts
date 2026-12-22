import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

type Copy = Record<string, Record<string, string>>;

describe('Dashboard, goal and group create/delete failures', () => {
  it.each([
    ['en', en, /Nothing was created/, /Nothing was deleted/, /internet connection/, /try again in a minute/],
    ['he', he, /שום דבר לא נוצר/, /שום דבר לא נמחק/, /חיבור לאינטרנט/, /נסו שוב בעוד דקה/],
  ])('%s: say nothing changed and what to check', (_l, m, created, deleted, next, retry) => {
    const c = m as unknown as Copy;
    for (const ns of ['Boards', 'Goals', 'Segments']) {
      expect(c[ns].createError).toMatch(created);
      expect(c[ns].createError).toMatch(retry);
      expect(c[ns].createError).not.toMatch(next);
      expect(c[ns].createNetworkError).toMatch(created);
      expect(c[ns].createNetworkError).toMatch(next);
      // Boards already split server refusals from a dropped connection; Goals and Segments still share one line.
      const deleteLine = ns === 'Boards' ? c[ns].deleteNetworkError : c[ns].deleteError;
      expect(deleteLine).toMatch(deleted);
      expect(deleteLine).toMatch(next);
    }
  });
});

describe('Field mapping and collection log create failures', () => {
  it.each([
    ['en', en, /Nothing was (created|saved)/, /internet connection/, /try again in a minute/],
    ['he', he, /שום דבר לא (נוצר|נשמר)/, /חיבור האינטרנט/, /נסו שוב בעוד דקה/],
  ])('%s: server failures say try again, dropped connections say check the internet', (_l, m, nothing, next, retry) => {
    const c = m as unknown as Copy;
    for (const ns of ['FieldMappings', 'RepCollections']) {
      expect(c[ns].createError).toMatch(nothing);
      expect(c[ns].createError).toMatch(retry);
      expect(c[ns].createError).not.toMatch(next);
      expect(c[ns].createNetworkError).toMatch(nothing);
      expect(c[ns].createNetworkError).toMatch(next);
    }
  });
});
