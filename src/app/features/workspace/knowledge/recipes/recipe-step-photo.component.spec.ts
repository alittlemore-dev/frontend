import { TestBed } from '@angular/core/testing';
import { provideI18nTesting } from '../../../../testing/i18n-testing';
import { RecipeStepPhotoComponent, StepPhoto } from './recipe-step-photo.component';

describe('Recipe step image picker', () => {
  const originalCreate = window.URL.createObjectURL;
  const originalRevoke = window.URL.revokeObjectURL;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideI18nTesting()] });
    window.URL.createObjectURL = jest
      .fn()
      .mockReturnValueOnce('blob:first')
      .mockReturnValueOnce('blob:second');
    window.URL.revokeObjectURL = jest.fn();
  });

  afterEach(() => {
    window.URL.createObjectURL = originalCreate;
    window.URL.revokeObjectURL = originalRevoke;
  });

  it('rejects invalid replacements without losing the photo and releases private previews', () => {
    const fixture = TestBed.createComponent(RecipeStepPhotoComponent);
    const host: HTMLElement = fixture.nativeElement;
    fixture.componentRef.setInput('number', 2);
    fixture.componentRef.setInput('photo', null);
    fixture.componentInstance.photoChange.subscribe((photo: StepPhoto) => {
      fixture.componentRef.setInput('photo', photo);
    });
    fixture.detectChanges();
    const input = host.querySelector('input')!;
    const choose = (file: File): void => {
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      input.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    };
    choose(new File(['one'], 'one.webp', { type: 'image/webp' }));
    expect(host.querySelector('img')?.src).toBe('blob:first');
    choose(new File(['bad'], 'bad.svg', { type: 'image/svg+xml' }));
    expect(host.querySelector('[role=alert]')).toBeTruthy();
    expect(host.querySelector('img')?.src).toBe('blob:first');
    choose(new File(['two'], 'two.png', { type: 'image/png' }));
    expect(host.querySelector('[role=alert]')).toBeNull();
    expect(host.querySelector('img')?.src).toBe('blob:second');
    expect(window.URL.revokeObjectURL).toHaveBeenCalledWith('blob:first');
    fixture.destroy();
    expect(window.URL.revokeObjectURL).toHaveBeenCalledWith('blob:second');
  });
});
