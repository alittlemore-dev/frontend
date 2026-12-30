import { ContentService } from '../../../../core/content/content.service';
import { of } from 'rxjs';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SeoService } from '../../../../core/seo/seo.service';
import { provideI18nTesting } from '../../../../testing/i18n-testing';
import { SiteCaseStudyPageComponent } from './site-case-study-page.component';

describe('SiteCaseStudyPageComponent', () => {
  let fixture: ComponentFixture<SiteCaseStudyPageComponent>;
  let seoService: { setMeta: jest.Mock };

  beforeEach(async () => {
    seoService = {
      setMeta: jest.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [SiteCaseStudyPageComponent],
      providers: [
        {
          provide: ContentService,
          useValue: {
            page: () =>
              of({
                page: {
                  seoTitle: 'Site title',
                  seoDescription: 'Site description',
                  blocks: [
                    {
                      kind: 'hero',
                      key: 'hero',
                      title: 'Как устроен этот сайт',
                      logoAlt: 'Logo',
                      body: 'Сайт объединяет статьи, матрицу компетенций и разбор собственной архитектуры.',
                      links: [
                        { siteLink: 'github', label: 'Source' },
                        { internalPath: '/competency/matrix', label: 'Matrix' },
                      ],
                    },
                    {
                      kind: 'cards',
                      key: 'tech',
                      title: 'Tech',
                      links: [],
                      items: [
                        {
                          key: 'back',
                          body: 'Litestar, SQLAlchemy, Dishka и PostgreSQL.',
                          technologies: [],
                        },
                        {
                          key: 'front',
                          body: 'Angular hybrid SSR/CSR и backend-driven i18n.',
                          technologies: [],
                        },
                      ],
                    },
                    {
                      kind: 'list',
                      key: 'decisions',
                      title: 'Decisions',
                      links: [{ internalPath: '/competency/articles', label: 'Articles' }],
                      items: [
                        { key: 'a', body: 'Privacy-safe аналитика' },
                        { key: 'b', body: 'Manifest-driven deploy env' },
                      ],
                    },
                  ],
                },
                links: [{ key: 'github', href: 'https://github.com/alittlemore-dev' }],
              }),
          },
        },
        provideRouter([]),
        provideI18nTesting(),
        { provide: SeoService, useValue: seoService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(SiteCaseStudyPageComponent);
    fixture.detectChanges();
  });

  it('sets localized SEO metadata for the canonical case-study page', () => {
    expect(seoService.setMeta).toHaveBeenCalledWith({
      title: 'Site title',
      description: 'Site description',
      canonicalPath: '/ru/how-this-site-is-built',
      alternates: [
        { language: 'ru', path: '/ru/how-this-site-is-built' },
        { language: 'en', path: '/en/how-this-site-is-built' },
      ],
    });
  });

  it('renders the public case-study content and source-code CTA', () => {
    const pageText = fixture.nativeElement.textContent as string;
    const sourceLink = fixture.nativeElement.querySelector(
      'a[href="https://github.com/alittlemore-dev"]',
    ) as HTMLAnchorElement | null;

    expect(pageText).toContain('Как устроен этот сайт');
    expect(pageText).toContain(
      'Сайт объединяет статьи, матрицу компетенций и разбор собственной архитектуры.',
    );
    expect(pageText).toContain('Litestar, SQLAlchemy, Dishka и PostgreSQL.');
    expect(pageText).toContain('Angular hybrid SSR/CSR и backend-driven i18n.');
    expect(pageText).toContain('Privacy-safe аналитика');
    expect(pageText).toContain('Manifest-driven deploy env');
    expect(sourceLink).not.toBeNull();
    expect(sourceLink?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(fixture.nativeElement.querySelector('a[href="/ru/competency/matrix"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('a[href="/ru/competency/articles"]')).toBeTruthy();
  });

  it('serves the hero logo with responsive and LCP-friendly image hints', () => {
    const logo = fixture.nativeElement.querySelector(
      'img.site-case-study__logo',
    ) as HTMLImageElement | null;

    expect(logo).not.toBeNull();
    expect(logo?.getAttribute('src')).toBe('/logo-192x192.webp');
    expect(logo?.getAttribute('srcset')).toBe('/logo-192x192.webp 1x, /logo-512x512.webp 2x');
    expect(logo?.getAttribute('width')).toBe('168');
    expect(logo?.getAttribute('height')).toBe('168');
    expect(logo?.getAttribute('fetchpriority')).toBe('high');
    expect(logo?.getAttribute('loading')).toBe('eager');
    expect(logo?.getAttribute('decoding')).toBe('async');
  });
});
