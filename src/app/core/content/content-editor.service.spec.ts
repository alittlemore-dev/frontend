import { TestBed } from '@angular/core/testing';
import { deserialize, serialize } from 'node:v8';
import { I18nService } from '../i18n/i18n.service';
import { ContentDraftService } from './content-draft.service';
import { ContentEditorService } from './content-editor.service';
import { Workspace } from './content.model';

describe('Content editor', () => {
  const original = globalThis.structuredClone;
  const latest: Workspace = {
    version: 'one',
    pages: [],
    links: [],
    tags: [],
    updates: [
      {
        slug: 'a',
        month: '2025-01',
        position: 1,
        title: { ru: 'Заголовок', en: 'Title' },
        summary: { ru: 'Текст', en: 'Text' },
        tags: [],
      },
    ],
  };
  beforeAll(() => {
    globalThis.structuredClone ??= (value) => deserialize(serialize(value));
  });
  afterAll(() => {
    globalThis.structuredClone = original;
  });
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        ContentDraftService,
        { provide: I18nService, useValue: { language: () => 'en' } },
      ],
    });
  });
  afterEach(() => localStorage.clear());
  function open(version = latest.version, data = latest) {
    const editor = TestBed.runInInjectionContext(() => new ContentEditorService());
    editor.open('editor', { ...data, version }, 'updates');
    return editor;
  }
  it('resumes localized changes, keeps deletions reversible and clears only on publication', () => {
    const editor = open();
    editor.language.set('ru');
    editor.changeText(editor.work()!.updates[0].title, 'Новый');
    expect(latest.updates[0].title.ru).toBe('Заголовок');
    const resumed = open();
    const rows = resumed.work()!.updates;
    expect(resumed.language()).toBe('ru');
    expect(resumed.mark(rows[0].title, 'ru')).toBe('modified');
    expect(resumed.mark(rows[0].title, 'en')).toBe('');
    resumed.toggle(rows, rows[0]);
    expect(resumed.mark(rows[0])).toBe('removed');
    expect(resumed.payload().updates).toEqual([]);
    resumed.toggle(rows, rows[0]);
    const result = { ...resumed.payload(), version: 'two' };
    expect(result.updates[0].title.ru).toBe('Новый');
    resumed.saved(result);
    expect(resumed.dirty()).toBe(false);
    expect(resumed.mark(resumed.work()!.updates[0].title, 'ru')).toBe('');
    expect(open('two').dirty()).toBe(false);
  });
  it('keeps another page’s draft separate on save and uses the latest published links', () => {
    const editor = open();
    editor.changeText(editor.work()!.updates[0].title, 'Revised');
    const contacts = TestBed.runInInjectionContext(() => new ContentEditorService());
    contacts.open('editor', latest, 'contacts');
    expect(contacts.dirty()).toBe(false);
    contacts.addLink('contact');
    const result = { ...contacts.payload(), version: 'two' };
    expect(result.updates).toEqual(latest.updates);
    contacts.saved(result);
    const reopened = open('two', result);
    expect(reopened.stale()).toBe(false);
    expect(reopened.payload().updates[0].title.en).toBe('Revised');
    expect(reopened.payload().links).toEqual(result.links);
  });
  it('preserves an incomplete entry across a version conflict until explicit discard', () => {
    const editor = open();
    editor.addEntry();
    expect(editor.valid()).toBe(false);
    const changed = structuredClone(latest);
    changed.updates[0].title.en = 'Published elsewhere';
    const resumed = open('two', changed);
    expect(resumed.stale()).toBe(true);
    const rows = resumed.work()!.updates;
    expect(resumed.mark(rows[1])).toBe('added');
    resumed.discard();
    expect(resumed.payload()).toEqual({ ...changed, version: 'two' });
    expect(open('two').dirty()).toBe(false);
  });
});
