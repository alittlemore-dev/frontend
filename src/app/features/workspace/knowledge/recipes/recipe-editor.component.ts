import { CdkTrapFocus } from '@angular/cdk/a11y';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { FormArray, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  NotificationService,
  SiteSelectComponent,
  SiteSelectOption,
} from '@alittlemore.dev/design-system';
import { EMPTY, finalize, forkJoin, map, of, switchMap } from 'rxjs';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { ApiError } from '../../../../core/models/api-error.model';
import { UnsavedChangesService } from '../../../../core/unsaved-changes/unsaved-changes.service';
import { TextareaAutosizeDirective } from '../../../../shared/directives/textarea-autosize.directive';
import { Recipe, RecipeIngredient, RecipePart, RecipeSource, recipeSubtree } from './recipe.model';
import { RecipesService } from './recipes.service';
import { RecipePhotoComponent } from './recipe-photo.component';
import { RecipeHistoryComponent } from './recipe-history.component';
import { RecipeStepPhotoComponent, StepPhoto } from './recipe-step-photo.component';

function measurement(): FormControl<number | null> {
  return new FormControl<number | null>(null, [
    Validators.min(1),
    Validators.max(2147483647),
    Validators.pattern(/^\d+$/u),
  ]);
}

type StepForm = FormGroup<{
  text: FormControl<string>;
  photo: FormControl<StepPhoto>;
}>;

function stepForm(text = '', photo: StepPhoto = null): StepForm {
  return new FormGroup({
    text: new FormControl(text, { nonNullable: true }),
    photo: new FormControl<StepPhoto>(photo),
  });
}

function partForm(
  parent: number | null,
  part?: RecipePart<RecipeIngredient>,
  copies?: ReadonlyMap<string, File>,
) {
  const steps = part?.steps.map((text, i) => {
    const id = part.stepPhotoIds?.[i];
    return stepForm(text, id && copies ? copies.get(id) : id);
  });
  return new FormGroup({
    parent: new FormControl<number | null>(parent),
    name: new FormControl(part?.name ?? '', { nonNullable: true }),
    ingredients: new FormControl(part?.ingredients.map((i) => i.original).join('\n') ?? '', {
      nonNullable: true,
    }),
    steps: new FormArray(steps?.length ? steps : [stepForm()]),
  });
}

function lines(text: string): string[] {
  return text.split('\n').filter((line) => line.trim() !== '');
}

@Component({
  selector: 'app-recipe-editor',
  standalone: true,
  imports: [
    CdkTrapFocus,
    ReactiveFormsModule,
    TranslatePipe,
    TextareaAutosizeDirective,
    RecipePhotoComponent,
    RecipeHistoryComponent,
    RecipeStepPhotoComponent,
    SiteSelectComponent,
  ],
  templateUrl: './recipe-editor.component.html',
  styleUrl: './recipe-editor.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecipeEditorComponent implements OnInit {
  private readonly service = inject(RecipesService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly scope = inject(UnsavedChangesService).createScope(this.destroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly i18n = inject(I18nService);
  private readonly notifications = inject(NotificationService);
  readonly recipe = input.required<Recipe | null>();
  readonly saved = output<Recipe>();
  readonly closed = output<void>();
  readonly deleted = output<void>();
  readonly heading = computed(() =>
    !this.recipe()
      ? 'recipes.add'
      : this.recipe()?.confirmed
        ? 'recipes.edit'
        : 'recipes.reviewTitle',
  );
  readonly parts = new FormArray([partForm(null)]);
  readonly form = new FormGroup({
    title: new FormControl('', { nonNullable: true }),
    category: new FormControl('', { nonNullable: true }),
    notes: new FormControl('', { nonNullable: true }),
    minutes: measurement(),
    pieces: measurement(),
    weightGrams: measurement(),
    portions: measurement(),
    parts: this.parts,
  });
  readonly measures = ['minutes', 'portions', 'pieces', 'weightGrams'] as const;
  readonly snapshot = signal(this.form.getRawValue());
  readonly missing = computed(() => {
    const value = this.snapshot();
    return {
      title: !value.title.trim(),
      ingredients: !value.parts.some((p) => p.ingredients.trim()),
      steps: !value.parts.some((p) => p.steps.some((step) => step.text.trim())),
    };
  });
  readonly saving = signal(false);
  readonly error = signal('');
  readonly errorMessage = computed(() => {
    const error = this.error();
    if (!error) return '';
    if (error === 'recipes.stepPhotoNeedsText' && !this.photoNeedsText()) return '';
    if (error === 'recipes.stepPhotosTooLarge' && !this.photosTooLarge()) return '';
    if (error !== 'missing') return this.i18n.translate(error);
    const missing = this.missing();
    return [
      missing.title && this.i18n.translate('recipes.missingTitle'),
      missing.ingredients && this.i18n.translate('recipes.missingIngredients'),
      missing.steps && this.i18n.translate('recipes.missingSteps'),
    ]
      .filter(Boolean)
      .join(' ');
  });
  readonly photoNeedsText = computed(() =>
    this.snapshot().parts.some((part) =>
      part.steps.some((step) => step.photo && !step.text.trim()),
    ),
  );
  readonly photosTooLarge = computed(() => {
    const photos = this.snapshot().parts.flatMap((p) => p.steps.map((s) => s.photo));
    const bytes = photos.reduce(
      (total, photo) => total + (photo && typeof photo !== 'string' ? photo.size : 0),
      0,
    );
    return bytes > 20 * 1024 ** 2;
  });
  readonly sources = signal<RecipeSource[]>([]);
  readonly sourceError = signal(false);
  readonly selected = new FormControl('', { nonNullable: true });
  readonly options = computed<SiteSelectOption[]>(() => [
    { label: this.i18n.translate('recipes.choose'), value: '' },
    ...this.sources().map((s, i) => ({
      label: s.position === 0 ? s.title : s.title + ' / ' + (s.name || String(s.position)),
      value: String(i),
    })),
  ]);

  ngOnInit(): void {
    const recipe = this.recipe();
    if (recipe) {
      this.parts.clear();
      for (const part of recipe.parts) this.parts.push(partForm(part.parent, part));
      const { title, category, notes, minutes, pieces, weightGrams, portions } = recipe;
      this.form.patchValue({ title, category, notes, minutes, pieces, weightGrams, portions });
    }
    this.snapshot.set(this.form.getRawValue());
    this.scope.registerSource(this.snapshot, signal(true));
    this.form.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.snapshot.set(this.form.getRawValue()));
    this.loadSources();
  }

  loadSources(): void {
    this.sourceError.set(false);
    this.service
      .sources()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (sources) => this.sources.set(sources),
        error: () => this.sourceError.set(true),
      });
  }

  add(parent: number): void {
    this.parts.push(partForm(parent));
    this.focusPart(this.parts.length - 1);
  }

  stepId(part: number, index: number): string {
    return 'steps' + part + (index ? '-' + index : '');
  }

  private focusStep(part: number, index: number): void {
    this.document.defaultView?.requestAnimationFrame(() =>
      this.document.getElementById(this.stepId(part, index))?.focus(),
    );
  }

  addStep(part: number): void {
    const steps = this.parts.at(part).controls.steps;
    steps.push(stepForm());
    this.focusStep(part, steps.length - 1);
  }

  splitSteps(part: number, index: number, text: string): void {
    if (!text.includes('\n')) return;
    const steps = this.parts.at(part).controls.steps;
    const [first, ...rest] = lines(text);
    steps.at(index).controls.text.setValue(first ?? '');
    if (!rest.length && text.endsWith('\n')) rest.push('');
    rest.forEach((line, i) => steps.insert(index + i + 1, stepForm(line)));
    this.focusStep(part, index + rest.length);
  }

  removeStep(part: number, index: number): void {
    const steps = this.parts.at(part).controls.steps;
    steps.removeAt(index);
    this.focusStep(part, Math.min(index, steps.length - 1));
  }

  moveStep(part: number, index: number, to: number): void {
    const steps = this.parts.at(part).controls.steps;
    const step = steps.at(index);
    steps.removeAt(index, { emitEvent: false });
    steps.insert(to, step);
    this.focusStep(part, to);
  }

  private focusPart(index: number): void {
    this.document.defaultView?.requestAnimationFrame(() =>
      this.document.getElementById('part-name-' + index)?.focus(),
    );
  }

  remove(index: number): void {
    if (!this.document.defaultView?.confirm(this.i18n.translate('recipes.removeConfirm'))) return;
    const removed = recipeSubtree(this.parts.getRawValue(), index);
    for (const i of removed.reverse()) this.parts.removeAt(i);
    for (const part of this.parts.controls) {
      const parent = part.controls.parent.value;
      if (parent !== null)
        part.controls.parent.setValue(parent - removed.filter((i) => i < parent).length);
    }
  }

  copy(): void {
    const selected = this.sources()[Number(this.selected.value)];
    if (!selected || !this.selected.value || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    this.service
      .get(selected.id)
      .pipe(
        switchMap((source) => {
          if (selected.revision !== source.revision) {
            this.error.set('recipes.copyError');
            this.selected.reset();
            this.loadSources();
            return EMPTY;
          }
          const subtree = recipeSubtree(source.parts, selected.position);
          const ids = subtree
            .flatMap((i) => source.parts[i]?.stepPhotoIds ?? [])
            .filter((id): id is string => !!id);
          if (!ids.length) return of({ source, subtree, copies: new Map<string, File>() });
          const downloads = ids.map((id) =>
            this.service
              .photo(id)
              .pipe(
                map((blob) => [id, new File([blob], 'step.webp', { type: blob.type })] as const),
              ),
          );
          return forkJoin(downloads).pipe(
            map((images) => ({ source, subtree, copies: new Map<string, File>(images) })),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: ({ source, subtree, copies }) => {
          const first = this.parts.length;
          const positions = new Map<number, number>();
          for (const i of subtree) {
            const part = source.parts[i]!;
            const parent = part.parent === null ? 0 : (positions.get(part.parent) ?? 0);
            positions.set(i, this.parts.length);
            const group = partForm(parent, part, copies);
            if (i === 0) group.controls.name.setValue(source.title);
            this.parts.push(group);
          }
          this.selected.reset();
          this.focusPart(first);
          this.notifications.success(this.i18n.translate('recipes.copied'));
        },
        error: () => this.error.set('recipes.copyError'),
      });
  }

  close(): void {
    if (!this.saving() && this.scope.confirmDiscard()) this.closed.emit();
  }

  deleteDraft(): void {
    const recipe = this.recipe();
    if (
      !recipe ||
      !this.document.defaultView?.confirm(
        this.i18n.translate('recipes.deleteConfirm', {
          name: recipe.title || this.i18n.translate('recipes.untitled'),
        }),
      )
    )
      return;
    this.saving.set(true);
    this.service
      .delete(recipe.id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: () => {
          this.scope.commit();
          this.notifications.success(this.i18n.translate('recipes.deleted'));
          this.deleted.emit();
        },
        error: () => this.error.set('recipes.actionError'),
      });
  }

  save(confirm: boolean): void {
    if (this.saving()) return;
    const recipe = this.recipe();
    const value = this.form.getRawValue();
    if (this.photoNeedsText()) {
      this.error.set('recipes.stepPhotoNeedsText');
      return;
    }
    if (this.photosTooLarge()) {
      this.error.set('recipes.stepPhotosTooLarge');
      return;
    }
    if (this.form.invalid) {
      this.error.set('recipes.numbers');
      return;
    }
    if ((confirm || recipe?.confirmed) && Object.values(this.missing()).some(Boolean)) {
      this.error.set('missing');
      return;
    }
    const photos: File[] = [];
    const hadPhotos = recipe?.parts.some((part) => part.stepPhotoIds?.some(Boolean));
    const payload = {
      ...value,
      parts: value.parts.map((part) => {
        const steps = part.steps.filter((step) => step.text.trim());
        const ids = steps.map(({ photo }) => {
          if (!photo || typeof photo === 'string') return photo;
          const index = photos.push(photo) - 1;
          return 'upload:' + index;
        });
        return {
          ...part,
          ingredients: lines(part.ingredients),
          steps: steps.map((step) => step.text),
          ...(hadPhotos || ids.some(Boolean) ? { stepPhotoIds: ids } : {}),
        };
      }),
    };
    const request = !recipe
      ? this.service.create(payload, photos)
      : confirm
        ? this.service.confirm(recipe, payload, photos)
        : this.service.update(recipe, payload, photos);
    this.saving.set(true);
    this.error.set('');
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (result) => {
          this.scope.commit();
          this.notifications.success(
            this.i18n.translate(
              confirm ? 'recipes.confirmed' : result.confirmed ? 'recipes.saved' : 'recipes.queued',
            ),
          );
          this.saved.emit(result);
        },
        error: (e: ApiError) => {
          if (e.status === 409) this.error.set('recipes.conflict');
          else if (photos.length && (e.status === 400 || e.status === 413 || e.status === 422))
            this.error.set('recipes.stepUploadError');
          else this.error.set('recipes.actionError');
        },
      });
  }
}
