import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  effect,
  inject,
  input,
  model,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, shareReplay } from 'rxjs';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { FinanceAttachment, AttachmentTarget } from '../models/finance-receipt.model';
import { FinanceDocumentsService } from '../services/finance-documents.service';
import { FinanceFileThumbnailComponent } from './finance-file-thumbnail.component';

interface SavedAttachment extends FinanceAttachment {
  content$: Observable<Blob>;
}

const previews: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  pdf: 'application/pdf',
};
const extensions = [...Object.keys(previews), 'xlsx', 'ods', 'csv'];
function extension(name: string): string {
  return name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '';
}

@Component({
  selector: 'app-finance-files',
  imports: [TranslatePipe, FinanceFileThumbnailComponent],
  templateUrl: './finance-files.component.html',
  styleUrl: './finance-files.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FinanceFilesComponent {
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  readonly kind = input<AttachmentTarget['kind']>('transaction');
  readonly id = input('');
  readonly disabled = input(false);
  readonly pending = model<File[]>([]);
  readonly changed = output<void>();
  readonly saved = signal<SavedAttachment[]>([]);
  readonly busy = signal(false);
  readonly unavailable = signal(false);
  readonly message = signal('');
  readonly confirming = signal('');
  readonly accept = extensions.map((ext) => '.' + ext).join(',');
  readonly revision = signal(0);
  readonly extension = extension;
  private readonly urls = new Map<File | SavedAttachment, string>();

  constructor() {
    effect(() => {
      const current = [...this.pending(), ...this.saved()];
      for (const [file, url] of this.urls) {
        if (!current.includes(file)) {
          this.document.defaultView?.URL.revokeObjectURL(url);
          this.urls.delete(file);
        }
      }
    });
    this.destroyRef.onDestroy(() => {
      for (const link of this.urls.values()) this.document.defaultView?.URL.revokeObjectURL(link);
    });
    effect((onCleanup) => {
      this.revision();
      const target = this.target();
      this.saved.set([]);
      this.message.set('');
      this.confirming.set('');
      this.unavailable.set(false);
      this.busy.set(!!target.id);
      if (!target.id) return;
      const documents = this.injector.get(FinanceDocumentsService);
      const request = documents.files(target).subscribe({
        next: (files) => {
          this.saved.set(
            files.map((file) => ({
              ...file,
              content$: documents
                .download(target, file.id)
                .pipe(shareReplay({ bufferSize: 1, refCount: true })),
            })),
          );
          this.busy.set(false);
        },
        error: () => {
          this.unavailable.set(true);
          this.busy.set(false);
        },
      });
      onCleanup(() => request.unsubscribe());
    });
  }

  private target(): AttachmentTarget {
    return { kind: this.kind(), id: this.id() };
  }

  choose(input: HTMLInputElement): void {
    this.message.set('');
    const next = [...this.pending()];
    for (const file of Array.from(input.files ?? [])) {
      if (next.length + this.saved().length >= 5) {
        this.message.set('finance.files.limit');
        break;
      }
      if (
        !extensions.includes(extension(file.name)) ||
        file.size === 0 ||
        file.size > 20 * 1024 * 1024
      ) {
        this.message.set('finance.files.invalid');
        continue;
      }
      if (!next.includes(file)) next.push(file);
    }
    this.pending.set(next);
    input.value = '';
  }

  discard(file: File): void {
    this.pending.update((files) => files.filter((row) => row !== file));
    this.message.set('');
  }

  private link(file: File | SavedAttachment, blob: Blob, type: string): string {
    const browser = this.document.defaultView;
    if (!browser?.URL.createObjectURL) return '';
    const cached = this.urls.get(file);
    if (cached) return cached;
    const url = browser.URL.createObjectURL(blob.slice(0, blob.size, type));
    this.urls.set(file, url);
    return url;
  }

  preview(file: File): string {
    return this.link(file, file, previews[extension(file.name)] ?? 'application/octet-stream');
  }

  downloadName(file: File): string | null {
    return previews[extension(file.name)] ? null : file.name;
  }

  open(file: SavedAttachment): void {
    this.busy.set(true);
    this.message.set('');
    const mime = previews[extension(file.name)];
    const show = mime && mime === file.mimeType;
    const tab = show ? this.document.defaultView?.open('about:blank', '_blank') : null;
    if (tab) tab.opener = null;
    const unregister = this.destroyRef.onDestroy(() => tab?.close());
    file.content$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (blob) => {
        unregister();
        this.busy.set(false);
        const url = this.link(file, blob, show ? mime : 'application/octet-stream');
        if (!url) {
          tab?.close();
          this.failed();
          return;
        }
        if (tab && !tab.closed) tab.location.replace(url);
        else {
          const anchor = this.document.createElement('a');
          anchor.href = url;
          anchor.download = file.name;
          anchor.click();
        }
      },
      error: () => {
        unregister();
        tab?.close();
        this.failed();
      },
    });
  }

  remove(file: FinanceAttachment): void {
    this.busy.set(true);
    this.message.set('');
    this.confirming.set('');
    this.injector
      .get(FinanceDocumentsService)
      .remove(this.target(), file.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.saved.update((rows) => rows.filter((row) => row !== file));
          this.changed.emit();
        },
        error: () => this.failed(),
      });
  }

  private failed(): void {
    this.busy.set(false);
    this.message.set('finance.files.error');
  }
}
