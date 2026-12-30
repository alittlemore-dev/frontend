import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { ContentDraftService } from './content-draft.service';

describe('Content drafts', () => {
  const workspace = { pages: [], updates: [], tags: [], links: [] };
  const draft = { base: workspace, work: workspace };
  afterEach(() => localStorage.clear());
  it('resumes only the signed-in editor’s draft and detects parallel edits', () => {
    const first = TestBed.runInInjectionContext(() => new ContentDraftService());
    const second = TestBed.runInInjectionContext(() => new ContentDraftService());
    expect(first.read('one', 'contacts')).toBeNull();
    expect(second.read('one', 'contacts')).toBeNull();
    expect(first.write(draft)).toBe(true);
    expect(second.write(null)).toBe(false);
    expect(second.read('two', 'contacts')).toBeNull();
    expect(second.read('one', 'contacts')).toEqual(draft);
    expect(second.write(null)).toBe(true);
    expect(first.read('one', 'contacts')).toBeNull();
  });
  it('resumes an existing footer draft in Contacts and links', () => {
    const links = [{ key: 'email', href: 'mailto:editor@example.org' }];
    localStorage.setItem(
      'content-draft:v2:footer:editor',
      JSON.stringify({
        base: workspace,
        work: { ...workspace, links },
        language: 'en',
      }),
    );
    const store = TestBed.runInInjectionContext(() => new ContentDraftService());
    expect(store.read('editor', 'contacts')?.work.links).toEqual(links);
    expect(store.write(null)).toBe(true);
    expect(store.read('editor', 'contacts')).toBeNull();
  });
  it('moves a combined draft into independent pages without resurrecting discarded edits', () => {
    const old = { ...workspace, version: 'old' };
    const links = [{ key: 'email', href: 'mailto:test@example.org' }];
    const tags = [{ slug: 'release', label: { ru: 'Релиз', en: 'Release' } }];
    localStorage.setItem(
      'content-draft:v1:editor',
      JSON.stringify({
        base: old,
        work: { ...old, links, tags },
        language: 'en',
      }),
    );
    const store = TestBed.runInInjectionContext(() => new ContentDraftService());
    expect(store.read('editor', 'how-this-site-is-built')).toBeNull();
    expect(store.read('editor', 'contacts')?.work).toEqual({ ...workspace, links });
    expect(store.write(null)).toBe(true);
    expect(store.read('editor', 'updates')?.work).toEqual({ ...workspace, tags });
    expect(store.read('editor', 'contacts')).toBeNull();
  });
  it('does not access browser storage during SSR', () => {
    TestBed.configureTestingModule({
      providers: [ContentDraftService, { provide: DOCUMENT, useValue: { defaultView: null } }],
    });
    const store = TestBed.inject(ContentDraftService);
    expect(store.read('editor', 'contacts')).toBeNull();
    expect(store.write(draft)).toBe(false);
  });
});
