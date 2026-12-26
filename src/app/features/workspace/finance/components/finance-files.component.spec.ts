import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideI18nTesting } from '../../../../testing/i18n-testing';
import { FinanceFilesComponent } from './finance-files.component';

describe('Finance file thumbnails', () => {
  const endpoint = '/api/personal-workspace/finance/attachments/movement/row';
  const originalBlob = window.Blob;
  const originalCreate = window.URL.createObjectURL;
  const originalRevoke = window.URL.revokeObjectURL;
  const originalObserver = window.IntersectionObserver;
  let fixture: ComponentFixture<FinanceFilesComponent>;
  let root: HTMLElement;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [FinanceFilesComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideI18nTesting()],
    });
    Object.assign(window, { Blob: NodeBlob });
    window.URL.createObjectURL = jest.fn().mockReturnValue('blob:file');
    window.URL.revokeObjectURL = jest.fn();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(FinanceFilesComponent);
    root = fixture.nativeElement;
  });

  afterEach(() => {
    fixture.destroy();
    window.Blob = originalBlob;
    window.URL.createObjectURL = originalCreate;
    window.URL.revokeObjectURL = originalRevoke;
    window.IntersectionObserver = originalObserver;
    jest.restoreAllMocks();
    http.verify();
  });

  function loadSaved(): void {
    fixture.componentRef.setInput('kind', 'movement');
    fixture.componentRef.setInput('id', 'row');
    fixture.detectChanges();
    http
      .expectOne((req) => req.url.endsWith(endpoint))
      .flush({
        files: [{ id: 'a', name: 'statement.csv', mimeType: 'text/csv' }],
      });
    fixture.detectChanges();
    fixture.detectChanges();
  }

  it('shows a local sample safely and releases the preview URL on discard', async () => {
    fixture.componentRef.setInput('pending', [new NodeFile(['<b>Tea</b>,10'], 'tea.csv')]);
    fixture.detectChanges();
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    const link = root.querySelector('a')!;
    expect(link.textContent).toContain('<b>Tea</b>');
    expect(link.querySelector('b')).toBeNull();
    expect(link.download).toBe('tea.csv');
    root.querySelector<HTMLButtonElement>('button[aria-label*="tea.csv"]')!.click();
    fixture.detectChanges();
    expect(window.URL.revokeObjectURL).toHaveBeenCalledWith('blob:file');
  });

  it('defers the private request until visible and cancels it on close', () => {
    let show: (() => void) | undefined;
    window.IntersectionObserver = jest.fn().mockImplementation((notify) => {
      show = () => notify([{ isIntersecting: true }]);
      return { observe: jest.fn(), disconnect: jest.fn() };
    });
    loadSaved();
    http.expectNone((req) => req.url.endsWith(endpoint + '/a'));
    show?.();
    fixture.detectChanges();
    const request = http.expectOne((req) => req.url.endsWith(endpoint + '/a'));
    expect(request.request.responseType).toBe('blob');
    fixture.destroy();
    expect(request.cancelled).toBe(true);
  });

  it('shows saved content and uses the same private download for the open action', async () => {
    loadSaved();
    const download = jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    http.expectOne((req) => req.url.endsWith(endpoint + '/a')).flush(new Blob(['Coffee,7']));
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    const button = root.querySelector<HTMLButtonElement>('button.file-open')!;
    expect(button.textContent).toContain('Coffee');
    expect(button.textContent).toContain('statement.csv');
    button.click();
    expect(download).toHaveBeenCalledTimes(1);
    fixture.destroy();
    expect(window.URL.revokeObjectURL).toHaveBeenCalledWith('blob:file');
  });

  it('preserves the original action when a preview request fails', () => {
    loadSaved();
    http.expectOne((req) => req.url.endsWith(endpoint + '/a')).error(new ProgressEvent('error'));
    fixture.detectChanges();
    const button = root.querySelector<HTMLButtonElement>('button.file-open')!;
    expect(button.querySelector('app-finance-file-thumbnail')!.textContent).toContain('csv');
    button.click();
    http.expectOne((req) => req.url.endsWith(endpoint + '/a')).error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(root.querySelector('[role="alert"]')).not.toBeNull();
  });
});
