import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideI18nTesting } from '../../../../testing/i18n-testing';
import { AccountSettingsService } from '../../../../core/auth/account-settings.service';
import { RecipeListComponent } from './recipe-list.component';
import { RECIPES_ROUTE } from './recipe.model';

describe('Recipe list', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: RECIPES_ROUTE.slice(1), component: RecipeListComponent }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideI18nTesting(),
        { provide: AccountSettingsService, useValue: { timeZone: () => 'UTC' } },
      ],
    });
  });

  it('shows the new draft even if the first queue read precedes the commit', async () => {
    const http = TestBed.inject(HttpTestingController);
    const harness = await RouterTestingHarness.create(RECIPES_ROUTE + '?tab=queue');
    const readQueue = () =>
      http.expectOne((r) => r.method === 'GET' && r.params.get('queue') === 'true');
    const empty = { items: [], queueCount: 0, totalCount: 0, categories: [] };
    readQueue().flush(empty);
    harness.detectChanges();
    const host = harness.routeNativeElement!;
    host.querySelector<HTMLButtonElement>('button.btn-success')!.click();
    harness.detectChanges();
    http.expectOne((r) => r.url.endsWith('/sources')).flush([]);
    const input = host.querySelector<HTMLInputElement>('#recipe-title')!;
    input.value = 'Soup';
    input.dispatchEvent(new Event('input'));
    host.querySelector<HTMLButtonElement>('.modal-footer [type=submit]')!.click();
    const item = {
      id: 'draft',
      title: 'Soup',
      confirmed: false,
      updatedAt: '2026-01-01T10:00:00Z',
    };
    http.expectOne((r) => r.method === 'POST').flush(item);
    readQueue().flush(empty);
    harness.detectChanges();
    expect(host.textContent).toContain('Soup');
    http.verify();
  });

  it('opens a bookmarked queue without applying hidden collection filters', async () => {
    const http = TestBed.inject(HttpTestingController);
    const harness = await RouterTestingHarness.create(
      RECIPES_ROUTE + '?tab=queue&q=apple&favorite=1',
    );
    const req = http.expectOne((r) => r.url.endsWith('/knowledge/recipes'));
    expect(req.request.params.get('queue')).toBe('true');
    expect(req.request.params.get('searchQuery')).toBe('');
    expect(req.request.params.get('favorite')).toBe('false');
    req.flush({
      items: [{ id: 'draft', title: 'Soup', confirmed: false, updatedAt: '2026-01-01T10:00:00Z' }],
      queueCount: 1,
      totalCount: 1,
      categories: [],
    });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Soup');
    expect(harness.routeNativeElement?.querySelector('input[type=search]')).toBeNull();
    const title = harness.routeNativeElement!.querySelector<HTMLButtonElement>('li button')!;
    expect(title.textContent?.trim()).toBe('Soup');
    title.click();
    title.click();
    http
      .expectOne((r) => r.url.endsWith('/knowledge/recipes/draft'))
      .flush({
        id: 'draft',
        title: 'Soup',
        confirmed: false,
        parts: [{ name: '', parent: null, ingredients: [], steps: [] }],
        history: [],
      });
    harness.detectChanges();
    http.expectOne((r) => r.url.endsWith('/sources')).flush([]);
    expect(
      harness.routeNativeElement!.querySelector<HTMLInputElement>('#recipe-title')?.value,
    ).toBe('Soup');
    http.verify();
  });
});
