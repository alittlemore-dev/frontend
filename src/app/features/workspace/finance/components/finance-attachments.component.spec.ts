import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideI18nTesting } from '../../../../testing/i18n-testing';
import { FinanceAttachmentsComponent } from './finance-attachments.component';

describe('Finance attachment retries', () => {
  it.each([true, false])(
    'reconciles a failed response before posting again (stored=%s)',
    (stored) => {
      TestBed.configureTestingModule({
        imports: [FinanceAttachmentsComponent],
        providers: [provideHttpClient(), provideHttpClientTesting(), provideI18nTesting()],
      });
      const http = TestBed.inject(HttpTestingController);
      const fixture = TestBed.createComponent(FinanceAttachmentsComponent);
      fixture.detectChanges();
      const view = fixture.componentInstance;
      const endpoint = '/api/personal-workspace/finance/attachments/transaction/row';
      const first = new File(['one'], 'one.csv');
      const second = new File(['two'], 'two.csv');
      view.upload({ kind: 'transaction', id: 'row' }, [first, second]);
      const uploads = http.match((req) => req.url.endsWith(endpoint) && req.method === 'POST');
      expect(uploads).toHaveLength(2);
      const requestId = uploads[1].request.body.get('requestId');
      expect(requestId).toMatch(/^[0-9a-f]{32}$/);
      uploads[0].flush({ id: 'one' });
      uploads[1].error(new ProgressEvent('error'));
      fixture.detectChanges();
      expect(view.jobs().map((job) => job.file)).toEqual([second]);
      (fixture.nativeElement.querySelector('.upload button') as HTMLButtonElement).click();
      http
        .expectOne((req) => req.url.endsWith(endpoint) && req.method === 'GET')
        .flush({ files: stored ? [{ requestId }] : [] });
      if (!stored) {
        const retry = http.expectOne((req) => req.url.endsWith(endpoint) && req.method === 'POST');
        expect(retry.request.body.get('requestId')).toBe(requestId);
        expect(retry.request.body.get('file').name).toBe('two.csv');
        retry.flush({ id: 'two' });
      }
      expect(view.jobs()).toHaveLength(0);
      http.verify();
    },
  );
});
