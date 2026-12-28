import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideI18nTesting } from '../../../../testing/i18n-testing';
import { AccountSettingsService } from '../../../../core/auth/account-settings.service';
import { RecipeDetailComponent } from './recipe-detail.component';
import { RECIPES_ROUTE } from './recipe.model';

describe('Recipe detail', () => {
  it('preserves original text, nested headings and ordered steps', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: RECIPES_ROUTE.slice(1) + '/:id', component: RecipeDetailComponent },
        ]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideI18nTesting(),
        { provide: AccountSettingsService, useValue: { timeZone: () => 'UTC' } },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const harness = await RouterTestingHarness.create(RECIPES_ROUTE + '/one?q=salt');
    const req = http.expectOne((r) => r.url.endsWith('/knowledge/recipes/one'));
    req.flush({
      id: 'one',
      title: 'Pie',
      confirmed: true,
      history: [],
      parts: [
        { name: '', parent: null, ingredients: [], steps: [] },
        { name: 'Sauce', parent: 0, ingredients: [], steps: [] },
        {
          name: 'Cream',
          parent: 1,
          ingredients: [{ original: '1/2 lemon' }],
          steps: ['Mix', 'Stir'],
          stepPhotoIds: [null, 'cream'],
        },
      ],
    });
    harness.detectChanges();
    const host = harness.routeNativeElement!;
    expect(host.textContent).toContain('Sauce / Cream');
    expect(host.textContent).toContain('1/2 lemon');
    expect([...host.querySelectorAll('ol li')].map((li) => li.textContent?.trim())).toEqual([
      'Mix',
      'Stir',
    ]);
    const steps = host.querySelectorAll('ol li');
    expect(steps[0].querySelector('app-recipe-photo')).toBeNull();
    expect(steps[1].querySelector('app-recipe-photo')).not.toBeNull();
    http
      .expectOne((r) => r.url.endsWith('/knowledge/files/cream/content'))
      .flush(null, { status: 404, statusText: 'Not Found' });
    harness.detectChanges();
    expect(steps[1].querySelector('button')).not.toBeNull();
    http.verify();
  });
});
