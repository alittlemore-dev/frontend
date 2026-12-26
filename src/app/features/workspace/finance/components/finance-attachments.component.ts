import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  Injector,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ModalDialogDirective } from '@alittlemore.dev/design-system';
import { of, switchMap } from 'rxjs';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { UnsavedChangesService } from '../../../../core/unsaved-changes/unsaved-changes.service';
import { AttachmentTarget } from '../models/finance-receipt.model';
import { FinanceDocumentsService } from '../services/finance-documents.service';
import { FinanceFilesComponent } from './finance-files.component';

interface Upload {
  target: AttachmentTarget;
  file: File;
  requestId: string;
  error: string;
}

@Component({
  selector: 'app-finance-attachments',
  imports: [ModalDialogDirective, TranslatePipe, FinanceFilesComponent],
  templateUrl: './finance-attachments.component.html',
  styleUrl: './finance-attachments.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FinanceAttachmentsComponent {
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly changes = inject(UnsavedChangesService);
  private readonly dialog = viewChild.required(ModalDialogDirective);
  readonly target = signal<AttachmentTarget | null>(null);
  readonly pending = signal<File[]>([]);
  readonly jobs = signal<Upload[]>([]);
  readonly changed = output<void>();

  private readonly scope = this.changes.createScope(this.destroyRef);

  constructor() {
    this.scope.registerSource(
      computed(() => !!this.pending().length || !!this.jobs().length),
      computed(() => true),
    );
  }

  open(kind: AttachmentTarget['kind'], id: string): void {
    this.target.set({ kind, id });
    this.pending.set([]);
    this.dialog().open();
  }

  close(save = false): void {
    const target = this.target();
    if (save && target) this.upload(target, this.pending());
    else if (this.pending().length && !this.scope.confirmDiscard()) return;
    this.pending.set([]);
    this.target.set(null);
    this.dialog().close();
  }

  upload(target: AttachmentTarget, files: File[]): void {
    for (const file of files) {
      const job = {
        target,
        file,
        requestId: this.requestId(),
        error: '',
      };
      this.jobs.update((jobs) => [...jobs, job]);
      this.send(job);
    }
  }

  dismiss(job: Upload): void {
    this.jobs.update((jobs) => jobs.filter((item) => item !== job));
  }

  private requestId(): string {
    const crypto = this.document.defaultView?.crypto;
    if (!crypto) return '';
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  send(job: Upload): void {
    if (!job.requestId) {
      job.error = 'finance.files.failed';
      return;
    }

    const api = this.injector.get(FinanceDocumentsService);
    const { target, file, requestId } = job;
    const check = job.error ? api.files(target) : of([]);
    job.error = '';
    check
      .pipe(
        switchMap((rows) => {
          const saved = rows.find((row) => row.requestId === requestId);
          return saved ? of(saved) : api.upload(target, file, requestId);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.dismiss(job);
          this.changed.emit();
        },
        error: (error) => {
          job.error =
            error.status === 409
              ? 'finance.files.limit'
              : [400, 413].includes(error.status)
                ? 'finance.files.invalid'
                : 'finance.files.failed';
          this.jobs.update((jobs) => [...jobs]);
          this.host.nativeElement.scrollIntoView?.({ block: 'nearest' });
        },
      });
  }
}
