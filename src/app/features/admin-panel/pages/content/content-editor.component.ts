import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, switchMap, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute } from '@angular/router';
import { ContentPage } from '../../../../core/content/content.model';
import { CONTENT_TITLES } from '../../admin-panel-navigation';
import { AuthService } from '../../../../core/auth/auth.service';
import { ContentDraftService } from '../../../../core/content/content-draft.service';
import { ContentEditorService } from '../../../../core/content/content-editor.service';
import { ContentService } from '../../../../core/content/content.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { ContentActionComponent } from '../../../../shared/content/content-action.component';
import { ContentCopyComponent } from '../../../../shared/content/content-copy.component';
import { ContentPageComponent } from '../../../../shared/content/content-page.component';
import { SiteHeaderComponent } from '../../../shell/components/site-header/site-header.component';
import { SiteFooterComponent } from '../../../shell/components/site-footer/site-footer.component';
import { AdminUnsavedChangesService } from '../../services/admin-unsaved-changes.service';

@Component({
  selector: 'app-content-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ContentPageComponent,
    ContentCopyComponent,
    ContentActionComponent,
    SiteFooterComponent,
    SiteHeaderComponent,
    TranslatePipe,
  ],
  providers: [ContentEditorService, ContentDraftService],
  templateUrl: './content-editor.component.html',
  styleUrl: './content-editor.component.scss',
})
export class ContentEditorComponent {
  readonly page: ContentPage = inject(ActivatedRoute).snapshot.data['contentPage'];
  readonly title = CONTENT_TITLES[this.page];
  readonly editor = inject(ContentEditorService);
  readonly linkGroups = [
    { kind: 'contact', title: 'content.profiles', action: 'content.addContact' },
    { kind: 'project', title: 'content.projectLinks', action: 'content.addLink' },
  ] as const;
  readonly width = signal('auto');
  readonly failed = signal(false);
  private readonly api = inject(ContentService);
  private readonly auth = inject(AuthService);
  private readonly username = this.auth.currentUser()?.username;
  readonly sameUser = computed(
    () => !!this.username && this.auth.currentUser()?.username === this.username,
  );
  private readonly owner = inject(DestroyRef);
  private readonly i18n = inject(I18nService);
  private readonly document = inject(DOCUMENT);
  private readonly scope = inject(AdminUnsavedChangesService).createScope(this.owner);

  constructor() {
    this.scope.registerSource(
      this.editor.work,
      computed(() => this.editor.unsafe() && this.editor.dirty()),
    );
    this.load();
  }
  selectLanguage(language: 'ru' | 'en'): void {
    this.i18n
      .ensureLanguageBundle(language)
      .pipe(takeUntilDestroyed(this.owner))
      .subscribe({
        next: () => this.editor.language.set(language),
        error: () => this.editor.message.set('content.failure'),
      });
  }
  load(): void {
    this.failed.set(false);
    this.api
      .workspace()
      .pipe(takeUntilDestroyed(this.owner))
      .subscribe({
        next: (data) => {
          if (this.username && this.sameUser()) {
            this.editor.open(this.username, data, this.page);
            if (this.editor.language() !== this.i18n.language())
              this.selectLanguage(this.editor.language());
          }
        },
        error: () => this.failed.set(true),
      });
  }
  save(): void {
    const e = this.editor;
    if (!this.sameUser() || e.readingLogo() || e.saving() || !e.dirty() || e.stale()) return;
    if (!e.valid()) {
      e.message.set('content.invalid');
      return;
    }
    e.saving.set(true);
    this.api
      .publish(e.payload())
      .pipe(
        catchError((err: HttpErrorResponse) => {
          if (err.status !== 409 || err.error?.message !== 'Stale version')
            return throwError(() => err);
          // Another editor may have published a different page since we opened this one.
          return this.api
            .workspace()
            .pipe(
              switchMap((latest) =>
                e.rebase(latest) && e.valid() && this.sameUser()
                  ? this.api.publish(e.payload())
                  : throwError(() => err),
              ),
            );
        }),
        takeUntilDestroyed(this.owner),
      )
      .subscribe({
        next: (result) => {
          e.saved(result);
          e.saving.set(false);
          this.scope.commit();
        },
        error: (err: HttpErrorResponse) => {
          e.saving.set(false);
          if (err.status === 409 && err.error?.message === 'Stale version') {
            e.stale.set(true);
          } else
            e.message.set(
              err.status === 400 || err.status === 409 ? 'content.invalid' : 'content.failure',
            );
        },
      });
  }
  discard(): void {
    if (this.document.defaultView?.confirm(this.i18n.translate('content.confirm'))) {
      const stale = this.editor.stale();
      this.editor.discard();
      this.scope.commit();
      if (stale) this.load();
    }
  }
}
