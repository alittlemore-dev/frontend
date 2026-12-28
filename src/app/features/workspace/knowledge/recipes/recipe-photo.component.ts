import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { RecipesService } from './recipes.service';

@Component({
  selector: 'app-recipe-photo',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (url(); as src) {
      @if (expandable()) {
        <button
          class="image position-relative w-100 h-100 border-0 p-0 rounded-3 overflow-hidden"
          type="button"
          [attr.aria-label]="'recipes.expandPhoto' | t: { name: alt() }"
          aria-haspopup="dialog"
          (click)="viewer.showModal()"
        >
          <img
            class="position-absolute start-0 top-0 w-100 h-100 object-fit-cover"
            [src]="src"
            [alt]="alt()"
            (error)="fail()"
          />
          <svg
            class="zoom position-absolute bottom-0 end-0 m-2 p-1 rounded-circle bg-body text-body"
            width="26"
            height="26"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            aria-hidden="true"
          >
            <circle cx="10" cy="10" r="7" />
            <path d="M15 15l6 6M7 10h6M10 7v6" />
          </svg>
        </button>
        <dialog #viewer class="rounded-3 border p-0" [attr.aria-label]="alt()">
          <div class="d-flex gap-3 justify-content-between align-items-center p-3">
            <span class="text-break">{{ alt() }}</span>
            <button
              type="button"
              class="btn-close flex-shrink-0"
              [attr.aria-label]="'shared.close' | t"
              (keydown.escape)="$event.stopPropagation()"
              (click)="viewer.close()"
            ></button>
          </div>
          <img class="d-block mx-auto" [src]="src" [alt]="alt()" />
        </dialog>
      } @else {
        <img
          class="rounded border w-100 h-100 object-fit-cover"
          [src]="src"
          [alt]="alt()"
          (error)="fail()"
        />
      }
    } @else if (failed()) {
      <button
        type="button"
        class="btn btn-sm btn-outline-secondary w-100 h-100"
        [attr.aria-label]="('knowledgePeople.photoLoadError' | t) + ' ' + ('shared.retry' | t)"
        [title]="'knowledgePeople.photoLoadError' | t"
        (click)="retry()"
      >
        ↻
      </button>
    }
  `,
  styles: `
    :host {
      display: block;
      flex: none;
      width: 2.5rem;
      height: 2.5rem;
    }
    :host(.preview) {
      width: 5rem;
      height: 4rem;
    }
    :host(.cover) {
      width: min(30%, 18rem);
      height: auto;
      aspect-ratio: 4/3;
    }
    :host(.step) {
      width: min(100%, 24rem);
      height: auto;
      aspect-ratio: 16/9;
      margin-top: 0.75rem;
    }
    :host(.preview) .zoom {
      display: none;
    }
    .image {
      display: block;
      cursor: zoom-in;
      background: var(--bs-tertiary-bg);
    }
    .image:focus-visible {
      outline: 2px solid var(--accent-color);
      outline-offset: 0.25rem;
    }
    dialog {
      max-width: 94vw;
      max-height: 94dvh;
      color: var(--bs-body-color);
      background: var(--bs-body-bg);
    }
    dialog::backdrop {
      background: rgba(var(--bs-black-rgb), 0.72);
    }
    dialog img {
      max-width: 100%;
      max-height: 78dvh;
      object-fit: contain;
    }
    @media (width < 700px) {
      :host(.cover) {
        width: 100%;
        aspect-ratio: 2/1;
      }
    }
  `,
})
export class RecipePhotoComponent {
  private readonly service = inject(RecipesService);
  private readonly browserUrl = inject(DOCUMENT).defaultView?.URL;
  private readonly attempt = signal(0);
  readonly photoId = input.required<string>();
  readonly expandable = input(false);
  readonly alt = input.required<string>();
  readonly url = signal<string | null>(null);
  readonly failed = signal(false);

  constructor() {
    effect((onCleanup) => {
      this.attempt();
      const browserUrl = this.browserUrl;
      if (!browserUrl) return;
      this.failed.set(false);
      const request = this.service.photo(this.photoId()).subscribe({
        next: (blob) => {
          if (blob.type === 'image/webp') {
            this.url.set(browserUrl.createObjectURL(blob));
          } else {
            this.fail();
          }
        },
        error: () => this.fail(),
      });
      onCleanup(() => {
        request.unsubscribe();
        this.release();
      });
    });
  }

  retry(): void {
    this.attempt.update((n) => n + 1);
  }

  fail(): void {
    this.release();
    this.failed.set(true);
  }

  private release(): void {
    const url = this.url();
    if (url) this.browserUrl?.revokeObjectURL(url);
    this.url.set(null);
  }
}
