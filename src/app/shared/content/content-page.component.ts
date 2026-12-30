import { CdkDrag, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  signal,
  RESPONSE_INIT,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, of, switchMap, tap } from 'rxjs';
import { ContentEditorService } from '../../core/content/content-editor.service';
import { ContentService } from '../../core/content/content.service';
import { Action, Block, Copy, Item, RenderData } from '../../core/content/content.model';
import { SeoService } from '../../core/seo/seo.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { groupUpdateEntries } from '../../features/updates/updates.timeline';
import { ContentActionComponent } from './content-action.component';
import { ContentCopyComponent } from './content-copy.component';

@Component({
  selector: 'app-content-page',
  imports: [
    CdkDropList,
    CdkDrag,
    CdkDragHandle,
    ContentActionComponent,
    RouterLink,
    TranslatePipe,
    ContentCopyComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './content-page.component.html',
  styleUrl: './content-page.component.scss',
})
export class ContentPageComponent {
  private readonly document = inject(DOCUMENT);
  private readonly owner = inject(DestroyRef);
  readonly logoError = signal(false);
  readonly slug = input.required<string>();
  readonly editor = inject(ContentEditorService, { optional: true });
  private readonly api = inject(ContentService);
  private readonly seo = inject(SeoService);
  private readonly response = inject(RESPONSE_INIT, { optional: true });
  private readonly i18n = inject(I18nService);
  readonly language = computed(() => this.editor?.language() ?? this.i18n.language() ?? 'ru');
  readonly retry = signal(0);
  readonly data =
    this.editor?.data ??
    toSignal(
      toObservable(
        computed(() => ({ slug: this.slug(), language: this.language(), attempt: this.retry() })),
      ).pipe(
        switchMap(({ slug, language }) =>
          this.api.page(slug, language).pipe(
            tap(({ page }) =>
              this.seo.setMeta({
                title: String(page.seoTitle),
                description: String(page.seoDescription),
                canonicalPath: '/' + language + '/' + slug,
                alternates: [
                  { language: 'ru', path: '/ru/' + slug },
                  { language: 'en', path: '/en/' + slug },
                ],
              }),
            ),
            catchError(() => {
              if (this.response) this.response.status = 503;
              return of(null);
            }),
          ),
        ),
      ),
    );
  readonly groups = computed(() => groupUpdateEntries(this.data()?.updates ?? [], this.language()));
  readonly editing = computed(() => this.editor?.editable() ?? false);
  copy(value: Copy | null): string {
    return value === null ? '' : typeof value === 'string' ? value : value[this.language()];
  }
  href(data: RenderData, action: Action): string {
    return data.links.find((l) => l.key === action.siteLink)?.href ?? '';
  }
  validateTech(input: HTMLInputElement, item: Item): void {
    input.setCustomValidity(
      item.technologies.includes(input.value.trim())
        ? this.i18n.translate('content.duplicateTech')
        : '',
    );
  }
  addTech(input: HTMLInputElement, item: Item): void {
    const name = input.value.trim();
    if (!name || item.technologies.includes(name)) return;
    this.editor?.toggleTech(item, name);
    input.value = '';
    input.focus();
  }
  async replaceLogo(input: HTMLInputElement, block: Block): Promise<void> {
    const file = input.files?.[0];
    const editor = this.editor;
    const browser = this.document.defaultView;
    if (!editor?.editable() || !file || !browser || editor.readingLogo()) return;
    input.value = '';
    this.logoError.set(false);
    editor.readingLogo.set(true);
    try {
      if (
        file.size > 5 * 1024 * 1024 ||
        !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
      ) {
        throw new Error('Invalid image');
      }
      const bitmap = await browser.createImageBitmap(file);
      try {
        if (this.owner.destroyed || !editor.data()?.page.blocks.includes(block)) return;
        const canvas = this.document.createElement('canvas');
        const limit = 128 * 1024;
        let size = Math.min(384, Math.max(bitmap.width, bitmap.height));
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Canvas unavailable');
        while (size >= 1) {
          const scale = size / Math.max(bitmap.width, bitmap.height);
          canvas.width = Math.max(1, Math.round(bitmap.width * scale));
          canvas.height = Math.max(1, Math.round(bitmap.height * scale));
          context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          const logo = canvas.toDataURL('image/webp', 0.88);
          if (!logo.startsWith('data:image/')) throw new Error('Could not encode logo');
          if (logo.length - logo.indexOf(',') - 1 <= Math.floor(limit / 3) * 4) {
            block.logo = logo;
            editor.changed();
            return;
          }
          size = Math.floor(size * 0.75);
        }
        throw new Error('Image too large');
      } finally {
        bitmap.close();
      }
    } catch {
      this.logoError.set(true);
    } finally {
      editor.readingLogo.set(false);
    }
  }
  tag(value: string): string {
    return this.copy(this.data()?.tags.find((t) => t.slug === value)?.label ?? value);
  }
}
