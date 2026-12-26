import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { Observable, isObservable, of } from 'rxjs';
import { renderThumbnail } from '../utils/finance-file-thumbnail';

@Component({
  selector: 'app-finance-file-thumbnail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `
    <canvas #canvas [hidden]="!rendered()"></canvas>
    @if (rows().length) {
      <span class="sheet">
        @for (row of rows(); track $index) {
          <span class="line">
            @for (cell of row; track $index) {
              <span>{{ cell }}</span>
            }
          </span>
        }
      </span>
    } @else if (!rendered()) {
      <span class="text-uppercase fw-semibold">{{ extension() }}</span>
    }
  `,
  styleUrl: './finance-file-thumbnail.component.scss',
})
export class FinanceFileThumbnailComponent {
  readonly extension = input.required<string>();
  readonly source = input.required<Observable<Blob> | File>();
  readonly rows = signal<string[][]>([]);
  readonly rendered = signal(false);
  private readonly visible = signal(false);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef);
    const browser = inject(DOCUMENT).defaultView;
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      if (!browser) return;
      if (!browser.IntersectionObserver) {
        this.visible.set(true);
        return;
      }
      const observer = new browser.IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        this.visible.set(true);
      });
      observer.observe(host.nativeElement);
      destroy.onDestroy(() => observer.disconnect());
    });

    effect((onCleanup) => {
      if (!this.visible()) return;
      const source = this.source();
      const extension = this.extension();
      const canvas = this.canvas().nativeElement;
      const controller = new AbortController();
      const content$ = isObservable(source) ? source : of(source);
      this.rows.set([]);
      this.rendered.set(false);
      const subscription = content$.subscribe({
        next: async (blob) => {
          try {
            const rows = await renderThumbnail(blob, extension, canvas, controller.signal);
            if (controller.signal.aborted) return;
            if (rows) this.rows.set(rows);
            else this.rendered.set(true);
          } catch {
            // Keep the file type visible when the browser cannot decode the content.
          }
        },
        error: () => this.rendered.set(false),
      });
      onCleanup(() => {
        controller.abort();
        subscription.unsubscribe();
      });
    });
  }
}
