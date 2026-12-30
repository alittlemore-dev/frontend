import { toSignal, toObservable } from '@angular/core/rxjs-interop';
import { catchError, of, switchMap } from 'rxjs';
import { ContentService } from '../../../../core/content/content.service';
import { ContentEditorService } from '../../../../core/content/content-editor.service';
import { SiteLink } from '../../../../core/content/content.model';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { LanguageCode } from '../../../../core/i18n/i18n.model';

@Component({
  selector: 'app-site-footer',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './site-footer.component.html',
})
export class SiteFooterComponent {
  private readonly i18n = inject(I18nService);

  private readonly api = inject(ContentService);
  private readonly editor = inject(ContentEditorService, { optional: true });
  readonly links = this.editor
    ? computed(() => this.editor?.work()?.links.filter((link) => !link.removed) ?? [])
    : toSignal(
        toObservable(this.i18n.language).pipe(
          switchMap((lang) =>
            lang ? this.api.links(lang).pipe(catchError(() => of([]))) : of([]),
          ),
        ),
        { initialValue: [] },
      );
  message(key: string): string {
    return this.editor
      ? this.i18n.translateForLanguage(this.editor.language(), key)
      : this.i18n.translate(key);
  }
  label(link: SiteLink): string {
    return typeof link.label === 'string' ? link.label : link.label[this.currentLanguage()];
  }
  readonly siteBuildLink = computed(() => `/${this.currentLanguage()}/how-this-site-is-built`);
  readonly updatesLink = computed(() => `/${this.currentLanguage()}/updates`);

  private currentLanguage(): LanguageCode {
    const language = this.editor?.language() ?? this.i18n.language();
    if (language === null) {
      throw new Error('I18n language is not initialized');
    }
    return language;
  }
}
