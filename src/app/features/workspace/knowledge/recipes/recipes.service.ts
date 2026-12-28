import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient, QueryParams } from '../../../../core/http/api-client.service';
import {
  Recipe,
  RecipeInput,
  RecipePage,
  RecipeSummary,
  RecipeFilters,
  RecipeSource,
} from './recipe.model';

const BASE = '/api/personal-workspace/knowledge/recipes';

function withPhotos(data: RecipeInput, photos: readonly File[]): FormData {
  const form = new FormData();
  form.append('recipe', JSON.stringify(data));
  for (const photo of photos) form.append('photos', photo);
  return form;
}

function params(f: RecipeFilters): QueryParams {
  return {
    page: String(f.page),
    pageSize: String(f.pageSize),
    queue: String(f.queue),
    searchQuery: f.searchQuery,
    category: f.category,
    quick: String(f.quick),
    favorite: String(f.favorite),
  };
}

@Injectable({ providedIn: 'root' })
export class RecipesService {
  private readonly api = inject(ApiClient);
  list(filters: RecipeFilters): Observable<RecipePage> {
    return this.api.get<RecipePage>(BASE, params(filters));
  }

  random(filters: RecipeFilters): Observable<RecipeSummary> {
    return this.api.get<RecipeSummary>(BASE + '/random', params({ ...filters, queue: false }));
  }

  sources(): Observable<RecipeSource[]> {
    return this.api.get<RecipeSource[]>(BASE + '/sources');
  }

  get(id: string): Observable<Recipe> {
    return this.api.get<Recipe>(BASE + '/' + encodeURIComponent(id));
  }

  photo(id: string): Observable<Blob> {
    return this.api.getBlob(
      '/api/personal-workspace/knowledge/files/' + encodeURIComponent(id) + '/content',
    );
  }

  create(data: RecipeInput, photos: readonly File[] = []): Observable<Recipe> {
    if (photos.length)
      return this.api.post<Recipe>(BASE + '/with-photos', withPhotos(data, photos));
    return this.api.post<Recipe>(BASE, data);
  }

  update(recipe: Recipe, data: RecipeInput, photos: readonly File[] = []): Observable<Recipe> {
    const url = BASE + '/' + recipe.id;
    const body = { ...data, revision: recipe.revision };
    if (photos.length) return this.api.put<Recipe>(url + '/with-photos', withPhotos(body, photos));
    return this.api.put<Recipe>(url, body);
  }

  confirm(recipe: Recipe, data: RecipeInput, photos: readonly File[] = []): Observable<Recipe> {
    const url = BASE + '/' + recipe.id + '/confirm';
    const body = { ...data, revision: recipe.revision };
    if (photos.length) return this.api.post<Recipe>(url + '-with-photos', withPhotos(body, photos));
    return this.api.post<Recipe>(url, body);
  }

  favorite(recipe: RecipeSummary): Observable<Recipe> {
    return this.api.put<Recipe>(BASE + '/' + recipe.id + '/favorite', {
      favorite: !recipe.favorite,
    });
  }

  delete(id: string): Observable<void> {
    return this.api.delete<void>(BASE + '/' + id);
  }
}
