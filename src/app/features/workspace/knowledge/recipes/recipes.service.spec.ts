import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { RecipesService } from './recipes.service';
import { RecipeFilters } from './recipe.model';

describe('RecipesService', () => {
  it('keeps all collection criteria for random selection and never asks for pending entries', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const service = TestBed.inject(RecipesService);
    const http = TestBed.inject(HttpTestingController);
    const filters: RecipeFilters = {
      category: 'Dinner',
      favorite: true,
      quick: true,
      searchQuery: '50% milk',
      page: 2,
      pageSize: 20,
      queue: true,
    };
    service.random(filters).subscribe();
    const req = http.expectOne((r) =>
      r.url.endsWith('/api/personal-workspace/knowledge/recipes/random'),
    );
    expect(req.request.method).toBe('GET');
    for (const [key, value] of Object.entries({ ...filters, queue: false })) {
      expect(req.request.params.get(key)).toBe(String(value));
    }
    req.flush({ id: 'random' });
    http.verify();
  });
});
