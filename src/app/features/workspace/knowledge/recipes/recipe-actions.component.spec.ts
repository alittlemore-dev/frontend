import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { provideI18nTesting } from '../../../../testing/i18n-testing';
import { RecipeActionsComponent } from './recipe-actions.component';
import { environment } from '../../../../../environments/environment';

const url = environment.apiUrl + '/api/personal-workspace/knowledge/recipes/one';

describe('Recipe actions', () => {
  let fixture: ComponentFixture<RecipeActionsComponent>;
  let http: HttpTestingController;

  function select(action: string): void {
    fixture.nativeElement.querySelector('[data-testid="recipe-one-' + action + '"]').click();
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideI18nTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(RecipeActionsComponent);
    fixture.componentRef.setInput('item', { id: 'one', title: 'Pie', favorite: true });
    fixture.detectChanges();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    http.verify();
  });

  it('only removes an entry after confirmation and successful deletion', () => {
    const deleted = jest.fn();
    fixture.componentInstance.deleted.subscribe(deleted);
    jest.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    select('delete');
    http.expectNone(url);
    select('delete');
    expect(deleted).not.toHaveBeenCalled();
    http
      .expectOne({ url, method: 'DELETE' })
      .flush(null, { status: 204, statusText: 'No Content' });
    expect(deleted).toHaveBeenCalledTimes(1);
  });

  it('does not change favorites on error and allows retry', () => {
    const changed = jest.fn();
    fixture.componentInstance.changed.subscribe(changed);
    select('favorite');
    http.expectOne(url + '/favorite').flush({}, { status: 500, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(changed).not.toHaveBeenCalled();
    select('favorite');
    const retry = http.expectOne(url + '/favorite');
    expect(retry.request.body).toEqual({ favorite: false });
    retry.flush({ favorite: false });
    expect(changed).toHaveBeenCalledWith({ favorite: false });
  });
});
