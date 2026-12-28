import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { RecipePhotoComponent } from './recipe-photo.component';

export type StepPhoto = string | File | null;

@Component({
  selector: 'app-recipe-step-photo',
  standalone: true,
  imports: [RecipePhotoComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="d-flex align-items-center gap-2">
      @let current = photo();
      @let label = 'recipes.stepPhoto' | t: { number: number() };
      @if (current && typeof current === 'string') {
        <app-recipe-photo class="preview" [photoId]="current" [alt]="label" [expandable]="true" />
      } @else if (preview(); as url) {
        <img
          #image
          class="rounded border object-fit-cover"
          width="80"
          height="64"
          [src]="url"
          [alt]="label"
          (load)="checkDimensions(image)"
          (error)="reject()"
        />
      }
      <input
        #picker
        type="file"
        hidden
        accept="image/jpeg,image/png,image/webp"
        [attr.aria-label]="label"
        (change)="choose(picker)"
      />
      <div class="d-flex flex-wrap gap-2">
        <button class="btn btn-link btn-sm px-0" type="button" (click)="picker.click()">
          {{ (current ? 'recipes.replaceStepPhoto' : 'recipes.addStepPhoto') | t }}
        </button>
        @if (current) {
          <button
            type="button"
            class="btn btn-link btn-sm text-danger-emphasis px-0"
            (click)="remove()"
          >
            {{ 'recipes.removeStepPhoto' | t }}
          </button>
        }
      </div>
    </div>
    @if (invalid()) {
      <div role="alert" class="text-danger small">{{ 'recipes.invalidStepPhoto' | t }}</div>
    }
  `,
})
export class RecipeStepPhotoComponent {
  private readonly browserUrl = inject(DOCUMENT).defaultView?.URL;
  private previous: StepPhoto = null;
  readonly number = input.required<number>();
  readonly photo = input.required<StepPhoto>();
  readonly photoChange = output<StepPhoto>();
  readonly invalid = signal(false);
  readonly preview = signal('');

  constructor() {
    effect((onCleanup) => {
      const photo = this.photo();
      if (!photo || typeof photo === 'string' || !this.browserUrl) return;
      const url = this.browserUrl.createObjectURL(photo);
      this.preview.set(url);
      onCleanup(() => {
        this.browserUrl?.revokeObjectURL(url);
        this.preview.set('');
      });
    });
  }

  choose(input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (
      !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
      file.size > 5 * 1024 ** 2
    ) {
      this.invalid.set(true);
      return;
    }
    this.invalid.set(false);
    this.previous = this.photo();
    this.photoChange.emit(file);
  }

  checkDimensions(image: HTMLImageElement): void {
    if (image.naturalWidth * image.naturalHeight > 4096 ** 2) this.reject();
    else this.previous = null;
  }

  reject(): void {
    this.invalid.set(true);
    this.photoChange.emit(this.previous);
    this.previous = null;
  }

  remove(): void {
    this.invalid.set(false);
    this.previous = null;
    this.photoChange.emit(null);
  }
}
