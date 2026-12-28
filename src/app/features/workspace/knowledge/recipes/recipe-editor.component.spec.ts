import { environment } from '../../../../../environments/environment';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { provideI18nTesting } from '../../../../testing/i18n-testing';
import { RecipeEditorComponent } from './recipe-editor.component';
import { UnsavedChangesService } from '../../../../core/unsaved-changes/unsaved-changes.service';

const base = environment.apiUrl + '/api/personal-workspace/knowledge/recipes';
const imageUrl = environment.apiUrl + '/api/personal-workspace/knowledge/files/step1/content';
const blank = {
  title: '',
  category: '',
  notes: '',
  minutes: null,
  pieces: null,
  weightGrams: null,
  portions: null,
  parts: [{ parent: null, name: '', ingredients: [], steps: [] }],
};

describe('Recipe editor', () => {
  let fixture: ComponentFixture<RecipeEditorComponent>;
  let http: HttpTestingController;
  let host: HTMLElement;
  const originalCreate = window.URL.createObjectURL;
  const originalRevoke = window.URL.revokeObjectURL;
  function enter(selector: string, value: string): void {
    const input = host.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }
  function click(selector: string): void {
    host.querySelector<HTMLButtonElement>(selector)!.click();
    fixture.detectChanges();
  }
  function attach(index: number, file: File): void {
    const input = host.querySelectorAll<HTMLInputElement>('input[type=file]')[index]!;
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }
  function copySource(): void {
    const select = host.querySelector('#recipe-source')!;
    for (const key of ['ArrowDown', 'End', 'Enter']) {
      select.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      fixture.detectChanges();
    }
    click('fieldset button.btn-outline-secondary:not(.btn-sm)');
  }
  beforeEach(() => {
    window.URL.createObjectURL = jest.fn(() => 'blob:preview');
    window.URL.revokeObjectURL = jest.fn();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideI18nTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(RecipeEditorComponent);
    host = fixture.nativeElement;
  });
  afterEach(() => {
    fixture.destroy();
    window.URL.createObjectURL = originalCreate;
    window.URL.revokeObjectURL = originalRevoke;
    http.verify();
  });
  it('protects authored changes, preserves an incomplete draft through failed save and retries', () => {
    fixture.componentRef.setInput('recipe', null);
    fixture.detectChanges();
    http.expectOne(base + '/sources').flush([]);
    const changes = TestBed.inject(UnsavedChangesService);
    expect(changes.hasChanges()).toBe(false);
    expect(host.querySelector('[aria-required="true"]')).toBeNull();
    enter('#ingredients0', '1/2 lemon\nFlour 150-200 g');
    expect(changes.hasChanges()).toBe(true);
    click('[type=submit]');
    const failed = http.expectOne(base);
    expect(failed.request.method).toBe('POST');
    failed.flush({}, { status: 500, statusText: 'failed' });
    fixture.detectChanges();
    expect(host.querySelector('[role=alert]')).toBeTruthy();
    expect(changes.hasChanges()).toBe(true);
    click('[type=submit]');
    const retry = http.expectOne(base);
    expect(retry.request.body.parts[0].ingredients).toEqual(['1/2 lemon', 'Flour 150-200 g']);
    retry.flush({ confirmed: false });
    expect(changes.hasChanges()).toBe(false);
  });
  it('requires the three fields across parts only on confirmation and submits the reviewed revision', () => {
    fixture.componentRef.setInput('recipe', {
      ...blank,
      id: 'draft',
      revision: 4,
      confirmed: false,
      history: [],
    });
    fixture.detectChanges();
    http.expectOne(base + '/sources').flush([]);
    click('.modal-footer .btn-success');
    expect(host.querySelector('[role=alert]')).toBeTruthy();
    http.expectNone(base + '/draft/confirm');
    enter('#recipe-title', 'Sauce');
    expect(host.querySelector('#recipe-title.is-invalid')).toBeNull();
    expect(host.querySelector('#ingredients0.is-invalid')).toBeTruthy();
    click('fieldset > button');
    enter('#part-name-1', 'Base');
    enter('#ingredients1', 'Butter 100 g');
    enter('#steps1', 'Melt\nStir');
    expect(host.querySelector('[role=alert]')).toBeNull();
    click('.modal-footer .btn-success');
    const request = http.expectOne(base + '/draft/confirm');
    expect(request.request.body.revision).toBe(4);
    expect(request.request.body.parts[1]).toEqual({
      name: 'Base',
      parent: 0,
      ingredients: ['Butter 100 g'],
      steps: ['Melt', 'Stir'],
    });
    request.flush({ confirmed: true });
  });
  it('copies a subtree with new parent positions and leaves the original untouched', () => {
    fixture.componentRef.setInput('recipe', null);
    fixture.detectChanges();
    http
      .expectOne(base + '/sources')
      .flush([{ id: 'source', name: 'Sauce', position: 1, title: 'Pie', revision: 5 }]);
    fixture.detectChanges();
    copySource();
    const sauce = {
      name: 'Sauce',
      parent: 0,
      ingredients: [{ original: 'Milk 500 ml' }],
      steps: ['Whisk', 'Cook'],
    };
    const source = {
      revision: 5,
      parts: [
        blank.parts[0],
        sauce,
        { ...sauce, name: 'Other', parent: 0 },
        { ...sauce, name: 'Base', parent: 1 },
      ],
    };
    http.expectOne(base + '/source').flush(source);
    fixture.detectChanges();
    enter('#ingredients1', 'Milk 350 ml');
    click('.recipe-step:has(#steps1-1) button.text-danger-emphasis');
    click('[type=submit]');
    const request = http.expectOne(base);
    expect(request.request.body.parts).toEqual([
      blank.parts[0],
      { parent: 0, name: 'Sauce', ingredients: ['Milk 350 ml'], steps: ['Whisk'] },
      { parent: 1, name: 'Base', ingredients: ['Milk 500 ml'], steps: ['Whisk', 'Cook'] },
    ]);
    expect(sauce.ingredients[0].original).toBe('Milk 500 ml');
    request.flush({ confirmed: false });
  });
  it('keeps photos with their steps through multiline entry, reordering and retry', () => {
    fixture.componentRef.setInput('recipe', null);
    fixture.detectChanges();
    http.expectOne(base + '/sources').flush([]);
    enter('#steps0', 'Mix\n\nChill\nServe');
    expect(host.querySelectorAll('input[type=file]')).toHaveLength(3);
    const mix = new File(['mix'], 'mix.jpg', { type: 'image/jpeg' });
    const chill = new File(['chill'], 'chill.png', { type: 'image/png' });
    attach(0, mix);
    attach(1, chill);
    click('button[aria-label="recipes.stepDown"]');
    const changes = TestBed.inject(UnsavedChangesService);
    for (const attempt of [1, 2]) {
      expect(changes.hasChanges()).toBe(true);
      click('[type=submit]');
      const request = http.expectOne({ method: 'POST', url: base + '/with-photos' });
      const form: FormData = request.request.body;
      expect(JSON.parse(String(form.get('recipe'))).parts[0]).toEqual({
        parent: null,
        name: '',
        ingredients: [],
        steps: ['Chill', 'Mix', 'Serve'],
        stepPhotoIds: ['upload:0', 'upload:1', null],
      });
      expect(form.getAll('photos')[0]).toBe(chill);
      expect(form.getAll('photos')[1]).toBe(mix);
      if (attempt === 1) {
        request.flush({}, { status: 413, statusText: 'Too large' });
        fixture.detectChanges();
        expect(host.querySelector('[role=alert]')).toBeTruthy();
      } else request.flush({ confirmed: false });
    }
    expect(changes.hasChanges()).toBe(false);
  });
  it('tracks photo-only edits and requires text for an uploaded image even on a draft', () => {
    fixture.componentRef.setInput('recipe', null);
    fixture.detectChanges();
    http.expectOne(base + '/sources').flush([]);
    const changes = TestBed.inject(UnsavedChangesService);
    attach(0, new File(['image'], 'photo.webp', { type: 'image/webp' }));
    expect(changes.hasChanges()).toBe(true);
    click('[type=submit]');
    http.expectNone(base + '/with-photos');
    expect(host.querySelector('#steps0.is-invalid')).toBeTruthy();
    click('app-recipe-step-photo button.text-danger-emphasis');
    expect(changes.hasChanges()).toBe(false);
    expect(host.querySelector('[role=alert]')).toBeNull();
  });
  it('keeps existing IDs, atomically replaces a photo and sends explicit empty slots on removal', () => {
    fixture.componentRef.setInput('recipe', {
      ...blank,
      id: 'draft',
      revision: 7,
      confirmed: false,
      history: [],
      parts: [{ ...blank.parts[0], steps: ['Cut', 'Mix'], stepPhotoIds: ['step1', null] }],
    });
    fixture.detectChanges();
    http.expectOne(base + '/sources').flush([]);
    http.expectOne(imageUrl).flush(new Blob(['photo'], { type: 'image/webp' }));
    enter('#steps0', 'Dice');
    click('[type=submit]');
    const first = http.expectOne({ method: 'PUT', url: base + '/draft' });
    expect(first.request.body.parts[0].stepPhotoIds).toEqual(['step1', null]);
    first.flush({}, { status: 500, statusText: 'Save failed' });
    fixture.detectChanges();
    const replacement = new File(['diced'], 'diced.png', { type: 'image/png' });
    attach(0, replacement);
    click('[type=submit]');
    const changed = http.expectOne({ method: 'PUT', url: base + '/draft/with-photos' });
    const form: FormData = changed.request.body;
    expect(JSON.parse(String(form.get('recipe')))).toMatchObject({
      revision: 7,
      parts: [{ steps: ['Dice', 'Mix'], stepPhotoIds: ['upload:0', null] }],
    });
    expect(form.get('photos')).toBe(replacement);
    changed.flush({}, { status: 500, statusText: 'Save failed' });
    fixture.detectChanges();
    click('app-recipe-step-photo button.text-danger-emphasis');
    click('[type=submit]');
    const second = http.expectOne({ method: 'PUT', url: base + '/draft' });
    expect(second.request.body.parts[0].stepPhotoIds).toEqual([null, null]);
    second.flush({ confirmed: false });
  });
  it('copies only selected step photos and confirms an independent copy with the draft revision', () => {
    fixture.componentRef.setInput('recipe', {
      ...blank,
      id: 'draft',
      title: 'Pie',
      revision: 2,
      confirmed: false,
      history: [],
    });
    fixture.detectChanges();
    http
      .expectOne(base + '/sources')
      .flush([{ id: 'source', name: 'Sauce', position: 1, title: 'Pie', revision: 5 }]);
    fixture.detectChanges();
    copySource();
    http.expectOne(base + '/source').flush({
      revision: 5,
      parts: [
        { ...blank.parts[0], steps: ['Bake'], stepPhotoIds: ['outside'] },
        {
          parent: 0,
          name: 'Sauce',
          ingredients: [{ original: 'Milk 500 ml' }],
          steps: ['Whisk', 'Cook'],
          stepPhotoIds: [null, 'step1'],
        },
      ],
    });
    http.expectOne(imageUrl).flush(new Blob(['photo'], { type: 'image/webp' }));
    fixture.detectChanges();
    click('.modal-footer .btn-success');
    const request = http.expectOne({ method: 'POST', url: base + '/draft/confirm-with-photos' });
    const form: FormData = request.request.body;
    const recipe = JSON.parse(String(form.get('recipe')));
    expect(recipe.revision).toBe(2);
    expect(recipe.parts[1].stepPhotoIds).toEqual([null, 'upload:0']);
    expect(form.get('photos')).toMatchObject({ type: 'image/webp', size: 5 });
    request.flush({ confirmed: true });
  });
});
