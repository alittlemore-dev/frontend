import { CdkTrapFocus } from '@angular/cdk/a11y';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  EmptyStateComponent,
  ErrorMessageComponent,
  LoadingSpinnerComponent,
  NotificationService,
  SiteSelectComponent,
  SiteSelectOption,
} from '@alittlemore.dev/design-system';
import { finalize, Subscription } from 'rxjs';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { ApiError } from '../../../../core/models/api-error.model';
import { AccountSettingsService } from '../../../../core/auth/account-settings.service';
import { WorkspaceDetailNavigationService } from '../../services/workspace-detail-navigation.service';
import {
  Recipe,
  RecipePage,
  RecipeFilters,
  RecipeSummary,
  recipeAmounts,
  RECIPES_ROUTE,
} from './recipe.model';
import { RecipesService } from './recipes.service';
import { RecipeEditorComponent } from './recipe-editor.component';
import { RecipeActionsComponent } from './recipe-actions.component';
import { RecipePhotoComponent } from './recipe-photo.component';

const EMPTY: RecipeFilters = {
  page: 1,
  pageSize: 20,
  queue: false,
  searchQuery: '',
  category: '',
  quick: false,
  favorite: false,
};

@Component({
  selector: 'app-recipe-list',
  standalone: true,
  imports: [
    RouterLink,
    TranslatePipe,
    RecipeEditorComponent,
    RecipeActionsComponent,
    RecipePhotoComponent,
    CdkTrapFocus,
    EmptyStateComponent,
    ErrorMessageComponent,
    LoadingSpinnerComponent,
    ReactiveFormsModule,
    SiteSelectComponent,
  ],
  templateUrl: './recipe-list.component.html',
  styles: `
    :host {
      --bs-link-color: var(--link-readable-color);
      --bs-link-color-rgb: var(--link-readable-color-rgb);
      --bs-link-hover-color: var(--link-readable-hover-color);
      --bs-link-hover-color-rgb: var(--link-readable-hover-color-rgb);
    }
    .recipe-initial {
      width: 2.5rem;
      height: 2.5rem;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecipeListComponent {
  private readonly service = inject(RecipesService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly navigation = inject(WorkspaceDetailNavigationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly i18n = inject(I18nService);
  private readonly settings = inject(AccountSettingsService);
  private readonly notifications = inject(NotificationService);
  private request?: Subscription;
  private newDraft?: RecipeSummary;
  readonly path = RECIPES_ROUTE;
  readonly form = inject(NonNullableFormBuilder).group({
    searchQuery: '',
    category: '',
    quick: false,
    favorite: false,
  });
  readonly applied = signal(EMPTY);
  readonly filtersOpen = signal(false);
  readonly page = signal<RecipePage | null>(null);
  readonly loading = signal(false);
  readonly error = signal<ApiError | null>(null);
  readonly busy = signal(false);
  readonly editor = signal<Recipe | null | undefined>(undefined);
  readonly choosing = signal(false);
  readonly pageSizes = [20, 50, 100].map((size) => ({ value: String(size), label: String(size) }));
  readonly pages = computed(() =>
    Math.ceil((this.page()?.totalCount ?? 0) / this.applied().pageSize),
  );
  readonly categories = computed<SiteSelectOption[]>(() => [
    { value: '', label: this.i18n.translate('recipes.all') },
    ...(this.page()?.categories ?? []).map((value) => ({ value, label: value })),
  ]);
  readonly chips = computed(() => {
    const f = this.applied();
    return [
      { key: 'q', label: f.searchQuery },
      { key: 'category', label: f.category },
      { key: 'quick', label: f.quick ? this.i18n.translate('recipes.quick') : '' },
      { key: 'favorite', label: f.favorite ? this.i18n.translate('recipes.favorites') : '' },
    ].filter((c) => c.label);
  });

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const page = Number(params.get('page'));
      const size = Number(params.get('pageSize'));
      const filters = {
        page: Number.isSafeInteger(page) && page > 0 ? page : 1,
        pageSize: [20, 50, 100].includes(size) ? size : 20,
        queue: params.get('tab') === 'queue',
        searchQuery: params.get('q') ?? '',
        category: params.get('category') ?? '',
        quick: params.get('quick') === '1',
        favorite: params.get('favorite') === '1',
      };
      this.applied.set(filters);
      this.form.patchValue(filters);
      this.load();
    });
  }

  load(): void {
    this.request?.unsubscribe();
    const f = this.applied();
    const draft = this.newDraft;
    this.newDraft = undefined;
    this.loading.set(true);
    this.error.set(null);
    this.request = this.service
      .list(f.queue ? { ...EMPTY, queue: true, page: f.page, pageSize: f.pageSize } : f)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          // The first queue read can race the previous request's transaction commit.
          if (draft && f.queue && !page.items.some((item) => item.id === draft.id)) {
            page = {
              ...page,
              items: [draft, ...page.items].slice(0, f.pageSize),
              queueCount: page.queueCount + 1,
              totalCount: page.totalCount + 1,
            };
          }
          this.page.set(page);
          this.loading.set(false);
          if (f.page > Math.max(this.pages(), 1)) {
            this.navigate({ page: Math.max(this.pages(), 1) });
            return;
          }
          this.navigation.restorePosition();
        },
        error: (error: ApiError) => {
          this.error.set(error);
          this.loading.set(false);
        },
      });
  }

  navigate(changes: Record<string, string | number | null>): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { page: null, ...changes },
      queryParamsHandling: 'merge',
    });
  }

  removeFilter(key: string): void {
    this.navigate({ [key]: null });
  }

  apply(): void {
    const value = this.form.getRawValue();
    this.navigate({
      q: value.searchQuery.trim() || null,
      category: value.category || null,
      quick: value.quick ? 1 : null,
      favorite: value.favorite ? 1 : null,
    });
  }

  amounts(item: RecipeSummary): string {
    return recipeAmounts(item, this.i18n);
  }

  updated(item: RecipeSummary): string {
    return new Intl.DateTimeFormat(this.i18n.dateLocale(), {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: this.settings.timeZone(),
    }).format(new Date(item.updatedAt));
  }

  review(id: string): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.service
      .get(id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({
        next: (recipe) => {
          if (recipe.confirmed) {
            this.open(recipe);
            return;
          }
          this.editor.set(recipe);
        },
        error: () => this.notifications.error(this.i18n.translate('recipes.actionError')),
      });
  }

  saved(item: Recipe): void {
    const previous = this.editor();
    this.editor.set(undefined);
    if (!item.confirmed && !previous) {
      this.newDraft = item;
      if (!this.applied().queue || this.applied().page !== 1) {
        this.navigate({ tab: 'queue' });
        return;
      }
    }
    if (item.confirmed && !previous?.confirmed) {
      this.open(item);
      return;
    }
    this.load();
  }

  deleted(): void {
    this.editor.set(undefined);
    this.load();
  }

  random(filtered: boolean): void {
    this.busy.set(true);
    this.service
      .random(filtered ? this.applied() : EMPTY)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({
        next: (recipe) => this.open(recipe),
        error: (error: ApiError) => {
          this.choosing.set(false);
          this.notifications.error(
            this.i18n.translate(error.status === 404 ? 'recipes.noRandom' : 'recipes.actionError'),
          );
        },
      });
  }

  private open(recipe: RecipeSummary): void {
    void this.router.navigate([RECIPES_ROUTE, recipe.id], { queryParamsHandling: 'preserve' });
  }
}
