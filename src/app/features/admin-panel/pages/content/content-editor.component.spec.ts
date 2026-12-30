import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { deserialize, serialize } from 'node:v8';
import { AuthService } from '../../../../core/auth/auth.service';
import { Workspace } from '../../../../core/content/content.model';
import { SeoService } from '../../../../core/seo/seo.service';
import { provideI18nTesting } from '../../../../testing/i18n-testing';
import { ContentEditorComponent } from './content-editor.component';

describe('ContentEditorComponent', () => {
  let http: HttpTestingController;
  const original = globalThis.structuredClone;
  const initial: Workspace = {
    version: 'one',
    links: [],
    updates: [],
    tags: [],
    pages: [
      {
        slug: 'how-this-site-is-built',
        seoTitle: { ru: 'Мета', en: 'Meta' },
        seoDescription: { ru: 'Описание', en: 'Description' },
        blocks: [
          {
            key: 'hero',
            kind: 'hero',
            title: { ru: 'Тема', en: 'Topic' },
            kicker: null,
            body: null,
            logoAlt: null,
            items: [],
            links: [],
          },
        ],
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
      imports: [ContentEditorComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideI18nTesting({
          'content.save': 'Сохранить',
          'content.failure': 'Ошибка',
          'content.profiles': 'Profiles',
          'content.projectLinks': 'Project links',
        }),
        { provide: AuthService, useValue: { currentUser: () => ({ username: 'admin' }) } },
        { provide: SeoService, useValue: { setMeta: jest.fn() } },
      ],
    });
    TestBed.inject(ActivatedRoute).snapshot.data = { contentPage: 'how-this-site-is-built' };
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    localStorage.clear();
    http.verify();
  });
  function request(method: string) {
    return http.expectOne(
      (req) => req.method === method && req.url.endsWith('/api/content/admin/workspace'),
    );
  }
  it('shows pending links in the footer immediately without rendering either article', () => {
    TestBed.inject(ActivatedRoute).snapshot.data = { contentPage: 'contacts' };
    const fixture = TestBed.createComponent(ContentEditorComponent);
    const root: HTMLElement = fixture.nativeElement;
    request('GET').flush({
      ...initial,
      links: [
        {
          key: 'email',
          kind: 'contact',
          label: { ru: 'Почта', en: 'Email' },
          href: 'mailto:old@example.org',
          position: 1,
        },
      ],
    });
    fixture.detectChanges();
    expect(root.querySelector('app-content-page')).toBeNull();
    const url = root.querySelector<HTMLInputElement>('input[type=url]')!;
    url.value = 'mailto:new@example.org';
    url.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(root.querySelector('footer a[href="mailto:new@example.org"]')).not.toBeNull();
    expect(root.querySelector('footer a[href="mailto:old@example.org"]')).toBeNull();
    http.verify();
  });
  it('adds related links in their own groups within the same draft', () => {
    TestBed.inject(ActivatedRoute).snapshot.data = { contentPage: 'contacts' };
    const fixture = TestBed.createComponent(ContentEditorComponent);
    const root: HTMLElement = fixture.nativeElement;
    request('GET').flush(initial);
    fixture.detectChanges();
    for (const [name, href, target] of [
      ['Profiles', 'mailto:editor@example.org', 'site-footer-social'],
      ['Project links', 'https://example.org/docs', 'site-footer-links'],
    ]) {
      const group = root.querySelector<HTMLElement>(`section[aria-label="${name}"]`)!;
      group.querySelector('button')!.click();
      fixture.detectChanges();
      const input = group.querySelector<HTMLInputElement>('input[type=url]')!;
      input.value = href;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(root.querySelector(`[data-testid="${target}"] a[href="${href}"]`)).not.toBeNull();
    }
    expect(root.querySelectorAll('input[type=url]')).toHaveLength(2);
    http.verify();
  });
  it('keeps edits offline until Save and retains a retryable draft on failure', () => {
    const fixture = TestBed.createComponent(ContentEditorComponent);
    const root: HTMLElement = fixture.nativeElement;
    request('GET').flush(initial);
    fixture.detectChanges();
    const heading = () => root.querySelector<HTMLButtonElement>('h1 button')!;
    const save = () =>
      Array.from(root.querySelectorAll('button')).find(
        (b) => b.textContent.trim() === 'Сохранить',
      )!;
    expect(save().disabled).toBe(true);
    heading().click();
    fixture.detectChanges();
    const input = root.querySelector('textarea')!;
    input.value = 'Новая тема';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    expect(heading().getAttribute('data-change')).toBe('modified');
    http.verify();
    save().click();
    const first = request('PUT');
    expect(first.request.body.pages[0].blocks[0].title).toEqual({ ru: 'Новая тема', en: 'Topic' });
    first.flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(root.querySelector('[role=status]')?.textContent).toContain('Ошибка');
    expect(heading().textContent).toContain('Новая тема');
    save().click();
    const retry = request('PUT');
    retry.flush({ ...retry.request.body, version: 'two' });
    fixture.detectChanges();
    expect(heading().getAttribute('data-change')).toBe('');
    expect(save().disabled).toBe(true);
  });

  it('retries a save across another page’s publication but never replaces changes to this page', () => {
    const fixture = TestBed.createComponent(ContentEditorComponent);
    request('GET').flush(initial);
    const editor = fixture.componentInstance.editor;
    editor.changeText(editor.work()!.pages[0].seoTitle, 'Правка');
    fixture.componentInstance.save();
    const conflict = () =>
      request('PUT').flush({ message: 'Stale version' }, { status: 409, statusText: 'Conflict' });
    conflict();
    const latest = {
      ...initial,
      version: 'two',
      tags: [{ slug: 'new', label: { ru: 'Новый', en: 'New' } }],
    };
    request('GET').flush(latest);
    const retry = request('PUT');
    expect(retry.request.body.version).toBe('two');
    expect(retry.request.body.tags).toEqual(latest.tags);
    expect(retry.request.body.pages[0].seoTitle.ru).toBe('Правка');
    retry.flush({ ...retry.request.body, version: 'three' });
    editor.changeText(editor.work()!.pages[0].seoTitle, 'Новый заголовок');
    fixture.componentInstance.save();
    conflict();
    request('GET').flush({ ...latest, version: 'four' });
    fixture.detectChanges();
    expect(editor.stale()).toBe(true);
    expect(editor.dirty()).toBe(true);
    expect(editor.work()!.pages[0].seoTitle.ru).toBe('Новый заголовок');
  });
  it('keeps positions tied to the same bilingual items on reload, including nested moves', () => {
    const data = structuredClone(initial);
    const block = data.pages[0].blocks[0];
    block.kind = 'cards';
    block.logo = null;
    block.items = ['A', 'B', 'C'].map((key) => ({
      key,
      title: { ru: key, en: key },
      body: { ru: 'описание ' + key, en: 'body ' + key },
      technologies: ['One', 'Two'],
    }));
    function start() {
      const fixture = TestBed.createComponent(ContentEditorComponent);
      request('GET').flush(data);
      fixture.detectChanges();
      const root: HTMLElement = fixture.nativeElement;
      const row = (index: number) =>
        root.querySelectorAll('.site-case-study__architecture-list > li')[index];
      function step(target: Element, key: string) {
        target.dispatchEvent(new KeyboardEvent('keydown', { key, altKey: true, bubbles: true }));
        fixture.detectChanges();
      }
      return { fixture, row, step };
    }
    const first = start();
    first.step(first.row(0).querySelector('.tech-chip [tabindex]')!, 'ArrowDown');
    first.step(first.row(0).querySelector('[tabindex]')!, 'ArrowDown');
    expect(first.row(0).querySelector('h3')?.textContent).toContain('B');
    expect(first.row(1).querySelector('h3')?.textContent).toContain('A');
    first.fixture.destroy();
    const { fixture, row, step } = start();
    expect(row(0).textContent).toContain('2 → 1');
    expect(row(1).textContent).toContain('1 → 2');
    expect(row(1).querySelector('.tech-chip')?.textContent).toContain('Two');
    expect(row(1).querySelector('.tech-chip')?.textContent).toContain('2 → 1');
    expect(row(1).querySelector('h3 button')?.getAttribute('data-change')).toBe('');
    expect(row(2).textContent).not.toContain('→');
    step(row(1).querySelector('[tabindex]')!, 'ArrowUp');
    step(row(0).querySelector('.tech-chip [tabindex]')!, 'ArrowDown');
    expect(fixture.componentInstance.editor.dirty()).toBe(false);
    expect(row(0).textContent).not.toContain('→');
  });

  it('keeps link text localized, validates the internal destination and restores removed links', () => {
    const data = structuredClone(initial);
    data.pages[0].blocks[0].links.push({
      label: { ru: 'Текст', en: 'Label' },
      siteLink: null,
      internalPath: '/here',
    });
    const fixture = TestBed.createComponent(ContentEditorComponent);
    const root: HTMLElement = fixture.nativeElement;
    request('GET').flush(data);
    fixture.detectChanges();
    const editor = fixture.componentInstance.editor;
    const [caption, path] = root.querySelectorAll<HTMLInputElement>('.link-fields input');
    caption.value = 'Статьи';
    caption.dispatchEvent(new Event('input'));
    path.value = 'missing-slash';
    path.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(editor.valid()).toBe(false);
    expect(path.getAttribute('aria-invalid')).toBe('true');
    path.value = '/articles';
    path.dispatchEvent(new Event('input'));
    const toggle = () => root.querySelector<HTMLButtonElement>('.link-row button')!.click();
    toggle();
    fixture.detectChanges();
    expect(editor.payload().pages[0].blocks[0].links).toHaveLength(0);
    toggle();
    fixture.detectChanges();
    expect(editor.valid()).toBe(true);
    expect(editor.payload().pages[0].blocks[0].links[0]).toEqual({
      label: { ru: 'Статьи', en: 'Label' },
      internalPath: '/articles',
      siteLink: null,
    });
  });
});
