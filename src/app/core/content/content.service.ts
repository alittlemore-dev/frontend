import { HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { BehaviorSubject, forkJoin, Observable, of, switchMap, tap } from 'rxjs';
import { ApiClient } from '../http/api-client.service';
import { SKIP_AUTH_HEADER } from '../auth/auth-http-context';
import { LanguageCode } from '../i18n/i18n.model';
import { Page, RenderData, SiteLink, Tag, Update, Workspace } from './content.model';

@Injectable({ providedIn: 'root' })
export class ContentService {
  private readonly api = inject(ApiClient);
  private readonly published = new BehaviorSubject<void>(undefined);
  private read<T>(path: string, language: LanguageCode): Observable<T> {
    return this.api.get<T>('/api/content/' + path, {
      params: { language },
      context: new HttpContext().set(SKIP_AUTH_HEADER, true),
    });
  }
  links(language: LanguageCode): Observable<SiteLink<string>[]> {
    return this.published.pipe(switchMap(() => this.read<SiteLink<string>[]>('links', language)));
  }
  page(slug: string, language: LanguageCode): Observable<RenderData> {
    return forkJoin({
      page: this.read<Page<string>>('pages/' + slug, language),
      links: this.read<SiteLink<string>[]>('links', language),
      updates: slug === 'updates' ? this.read<Update<string>[]>('updates', language) : of([]),
      tags: slug === 'updates' ? this.read<Tag<string>[]>('tags', language) : of([]),
    });
  }
  workspace(): Observable<Workspace> {
    return this.api.get<Workspace>('/api/content/admin/workspace');
  }
  publish(data: Workspace): Observable<Workspace> {
    return this.api
      .put<Workspace>('/api/content/admin/workspace', data)
      .pipe(tap(() => this.published.next()));
  }
}
