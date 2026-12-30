import { groupUpdateEntries } from './updates.timeline';
describe('updates timeline', () => {
  const sample = { title: 'Release', summary: 'Details', tags: ['custom'] };
  const entries = [
    { ...sample, slug: 'older', month: '2026-05', position: 1 },
    { ...sample, slug: 'second', month: '2026-07', position: 2 },
    { ...sample, slug: 'first', month: '2026-07', position: 1 },
  ];
  it('orders by reverse month and position, retaining API content and dynamic tags', () => {
    const groups = groupUpdateEntries(entries, 'ru');
    expect(groups.map((g) => g.datetime)).toEqual(['2026-07', '2026-05']);
    expect(groups[0].label).toBe('Июль 2026');
    expect(groups[0].entries).toEqual([entries[2], entries[1]]);
  });
  it('localizes the month independently of the editor language', () => {
    expect(groupUpdateEntries(entries, 'en')[0].label).toBe('July 2026');
  });
});
