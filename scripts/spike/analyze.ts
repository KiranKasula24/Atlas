import { analyzeSources } from '../../server/src/modules/indexing/static-analysis.ts';

export function analyzeFixture(entries: ReadonlyMap<string, string>) {
  return [...analyzeSources(entries)];
}
