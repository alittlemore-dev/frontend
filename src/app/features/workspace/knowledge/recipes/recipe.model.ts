import type { I18nService } from '../../../../core/i18n/i18n.service';

export const RECIPES_ROUTE = '/personal-workspace/knowledge/recipes';

export interface RecipeFields {
  title: string;
  category: string;
  minutes: number | null;
  portions: number | null;
  pieces: number | null;
  weightGrams: number | null;
}

export interface RecipeSummary extends RecipeFields {
  id: string;
  photoId: string | null;
  updatedAt: string;
  revision: number;
  confirmed: boolean;
  favorite: boolean;
  sender: string;
}

export interface RecipeIngredient {
  original: string;
  product: string;
  quantity: string;
  upperQuantity: string;
  unit: string;
  note: string;
}

export interface RecipePart<T> {
  parent: number | null;
  name: string;
  ingredients: T[];
  steps: string[];
  stepPhotoIds?: (string | null)[];
}

export interface RecipeInput extends RecipeFields {
  notes: string;
  parts: RecipePart<string>[];
}

export interface Recipe extends RecipeSummary {
  notes: string;
  parts: RecipePart<RecipeIngredient>[];
  history: {
    actor: string;
    action: 'created' | 'edited' | 'confirmed' | 'favorited' | 'unfavorited';
    occurredAt: string;
    revision: number;
    changedFields: string[];
  }[];
}

export interface RecipePage {
  items: RecipeSummary[];
  categories: string[];
  totalCount: number;
  queueCount: number;
}

export interface RecipeSource {
  id: string;
  title: string;
  position: number;
  name: string;
  revision: number;
}

export interface RecipeFilters {
  page: number;
  pageSize: number;
  queue: boolean;
  searchQuery: string;
  category: string;
  quick: boolean;
  favorite: boolean;
}

export function recipeAmounts(item: RecipeFields, i18n: I18nService): string {
  const labels: string[] = [];
  if (item.minutes) labels.push(i18n.translate('recipes.duration', { count: item.minutes }));
  if (item.pieces) labels.push(i18n.translate('recipes.count', { count: item.pieces }));
  if (item.weightGrams) labels.push(i18n.translate('recipes.mass', { count: item.weightGrams }));
  if (item.portions) labels.push(i18n.translate('recipes.servings', { count: item.portions }));
  return labels.join(' · ');
}

export function recipeSubtree(parts: readonly { parent: number | null }[], root: number): number[] {
  const included = new Set([root]);
  parts.forEach(({ parent }, index) => {
    if (parent !== null && included.has(parent)) included.add(index);
  });
  return [...included];
}
