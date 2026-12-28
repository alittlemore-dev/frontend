import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  DestroyRef,
  signal,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NotificationService } from '@alittlemore.dev/design-system';
import { finalize } from 'rxjs';
import {
  ActionsDropdownComponent,
  DropdownAction,
} from '../../components/actions-dropdown/actions-dropdown.component';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { Recipe, RecipeSummary } from './recipe.model';
import { RecipesService } from './recipes.service';

@Component({
  selector: 'app-recipe-actions',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ActionsDropdownComponent, TranslatePipe],
  template: `
    @if (busy()) {
      <span class="small" role="status">{{ 'shared.loading' | t }}</span>
    } @else {
      <app-actions-dropdown
        [actions]="actions()"
        [buttonLabel]="'shared.actions' | t"
        [ariaLabel]="('shared.actions' | t) + ' ' + item().title"
        [destructiveActionLabel]="'shared.destructiveAction' | t"
        [testId]="'recipe-' + item().id"
        (actionSelected)="choose($event)"
      />
    }
  `,
})
export class RecipeActionsComponent {
  private readonly service = inject(RecipesService);
  private readonly i18n = inject(I18nService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly notifications = inject(NotificationService);
  readonly item = input.required<RecipeSummary>();
  readonly edit = output<Recipe>();
  readonly changed = output<Recipe>();
  readonly deleted = output<void>();
  readonly busy = signal(false);
  readonly actions = computed<DropdownAction[]>(() => [
    {
      id: 'favorite',
      label: this.i18n.translate(this.item().favorite ? 'recipes.unfavorite' : 'recipes.favorite'),
      disabled: false,
      destructive: false,
    },
    { id: 'edit', label: this.i18n.translate('shared.edit'), disabled: false, destructive: false },
    {
      id: 'delete',
      label: this.i18n.translate('shared.delete'),
      disabled: false,
      destructive: true,
    },
  ]);
  choose(id: string): void {
    const item = this.item();
    const error = (): void => this.notifications.error(this.i18n.translate('recipes.actionError'));
    if (id === 'delete') {
      if (
        !this.document.defaultView?.confirm(
          this.i18n.translate('recipes.deleteConfirm', { name: item.title }),
        )
      )
        return;
      this.busy.set(true);
      this.service
        .delete(item.id)
        .pipe(
          takeUntilDestroyed(this.destroyRef),
          finalize(() => this.busy.set(false)),
        )
        .subscribe({
          next: () => {
            this.notifications.success(this.i18n.translate('recipes.deleted'));
            this.deleted.emit();
          },
          error,
        });
      return;
    }
    this.busy.set(true);
    const action = id === 'edit' ? this.service.get(item.id) : this.service.favorite(item);
    action
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({
        next: (recipe) => {
          if (id === 'edit') {
            this.edit.emit(recipe);
            return;
          }
          this.notifications.success(
            this.i18n.translate(recipe.favorite ? 'recipes.favorited' : 'recipes.unfavorited'),
          );
          this.changed.emit(recipe);
        },
        error,
      });
  }
}
