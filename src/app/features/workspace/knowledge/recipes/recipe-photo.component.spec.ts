import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideI18nTesting } from '../../../../testing/i18n-testing';
import { RecipePhotoComponent } from './recipe-photo.component';

describe('Recipe photo', () => {
  it('retries failed loads and releases private photo URLs on replacement and teardown', () => {
    const create = jest.fn().mockReturnValueOnce('blob:first').mockReturnValueOnce('blob:second');
    const revoke = jest.fn();
    Object.defineProperty(window.URL, 'createObjectURL', { configurable: true, value: create });
    Object.defineProperty(window.URL, 'revokeObjectURL', { configurable: true, value: revoke });
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideI18nTesting()],
    });
    const fixture = TestBed.createComponent(RecipePhotoComponent);
    const host: HTMLElement = fixture.nativeElement;
    const http = TestBed.inject(HttpTestingController);
    const load = (id: string) =>
      http.expectOne(
        (r) =>
          r.method === 'GET' &&
          r.url.endsWith('/api/personal-workspace/knowledge/files/' + id + '/content'),
      );
    const image = new Blob(['photo'], { type: 'image/webp' });
    fixture.componentRef.setInput('alt', 'Pear pie');
    fixture.componentRef.setInput('photoId', 'one');
    fixture.detectChanges();
    load('one').flush(null, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    expect(host.querySelector('img')).toBeNull();
    host.querySelector('button')!.click();
    fixture.detectChanges();
    load('one').flush(image);
    fixture.detectChanges();
    expect(host.querySelector('img')?.src).toBe('blob:first');
    expect(host.querySelector('img')?.alt).toBe('Pear pie');
    fixture.componentRef.setInput('photoId', 'two');
    fixture.detectChanges();
    expect(revoke).toHaveBeenCalledWith('blob:first');
    load('two').flush(image);
    fixture.detectChanges();
    expect(host.querySelector('img')?.src).toBe('blob:second');
    fixture.destroy();
    expect(revoke).toHaveBeenCalledWith('blob:second');
    http.verify();
  });
});
