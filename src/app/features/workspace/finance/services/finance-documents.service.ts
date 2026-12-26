import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ApiClient } from '../../../../core/http/api-client.service';
import type {
  AttachmentTarget,
  FinanceAttachment,
  ProductSuggestion,
} from '../models/finance-receipt.model';

const base = '/api/personal-workspace/finance';

function path(target: AttachmentTarget): string {
  return base + '/attachments/' + target.kind + '/' + encodeURIComponent(target.id);
}

@Injectable({ providedIn: 'root' })
export class FinanceDocumentsService {
  private readonly api = inject(ApiClient);

  products(query: string): Observable<ProductSuggestion[]> {
    return this.api
      .get<{ products: ProductSuggestion[] }>(base + '/products', { query })
      .pipe(map((result) => result.products));
  }

  files(target: AttachmentTarget): Observable<FinanceAttachment[]> {
    return this.api
      .get<{ files: FinanceAttachment[] }>(path(target))
      .pipe(map((result) => result.files));
  }

  upload(target: AttachmentTarget, file: File, requestId: string): Observable<FinanceAttachment> {
    const form = new FormData();
    form.append('file', file);
    form.append('requestId', requestId);
    return this.api.post<FinanceAttachment>(path(target), form);
  }

  download(target: AttachmentTarget, id: string): Observable<Blob> {
    return this.api.getBlob(path(target) + '/' + encodeURIComponent(id));
  }

  remove(target: AttachmentTarget, id: string): Observable<void> {
    return this.api.delete<void>(path(target) + '/' + encodeURIComponent(id));
  }
}
