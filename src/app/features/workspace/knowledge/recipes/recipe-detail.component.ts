import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { LoadingSpinnerComponent, ErrorMessageComponent } from '@alittlemore.dev/design-system';
import { Subscription } from 'rxjs';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { ApiError } from '../../../../core/models/api-error.model';
import { WorkspaceDetailNavigationService } from '../../services/workspace-detail-navigation.service';
import { RecipeActionsComponent } from './recipe-actions.component';
import { RecipeEditorComponent } from './recipe-editor.component';
import { RecipePhotoComponent } from './recipe-photo.component';
import { RecipeHistoryComponent } from './recipe-history.component';
import { Recipe, RECIPES_ROUTE } from './recipe.model';
import { RecipesService } from './recipes.service';

@Component({
  selector: 'app-recipe-detail',
  standalone: true,
  imports: [
    TranslatePipe,
    LoadingSpinnerComponent,
    ErrorMessageComponent,
    RecipeActionsComponent,
    RecipeEditorComponent,
    RecipePhotoComponent,
    RecipeHistoryComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './recipe-detail.component.html',
  styleUrl: './recipe-detail.component.scss',
})
export class RecipeDetailComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly service = inject(RecipesService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly i18n = inject(I18nService);
  private readonly navigation = inject(WorkspaceDetailNavigationService);
  private request?: Subscription;
  readonly recipe = signal<Recipe | null>(null);
  readonly editing = signal<Recipe | null>(null);
  readonly error = signal<ApiError | null>(null);
  readonly ingredientCount = computed(() =>
    this.parts().reduce((n, p) => n + p.ingredients.length, 0),
  );
  readonly stepCount = computed(() => this.parts().reduce((n, p) => n + p.steps.length, 0));
  readonly parts = computed(() => {
    const parts = this.recipe()?.parts ?? [];
    return parts.map((part, index) => {
      const names: string[] = [];
      let current: number | null = index;
      while (current !== null && current > 0) {
        const p: Recipe['parts'][number] = parts[current];
        names.unshift(p.name || this.i18n.translate('recipes.untitled'));
        current = p.parent;
      }
      return {
        ...part,
        ingredients: part.ingredients.map((line) => {
          const amount =
            line.quantity && line.product && line.original.startsWith(line.product)
              ? line.original.slice(line.product.length).split(', ', 1)[0]?.trim()
              : '';
          return { ...line, amount };
        }),
        heading:
          index === 0
            ? parts.length > 1
              ? this.i18n.translate('recipes.main')
              : ''
            : names.join(' / '),
      };
    });
  });
  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe(() => this.load());
  }

  load(): void {
    this.request?.unsubscribe();
    this.error.set(null);
    this.recipe.set(null);
    this.request = this.service
      .get(this.route.snapshot.paramMap.get('id')!)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => this.recipe.set(value),
        error: (e: ApiError) => this.error.set(e),
      });
  }

  back(): void {
    this.navigation.back(RECIPES_ROUTE);
  }

  saved(item: Recipe): void {
    this.recipe.set(item);
    this.editing.set(null);
  }
}
