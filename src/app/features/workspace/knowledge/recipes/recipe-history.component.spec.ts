import { TestBed } from '@angular/core/testing';
import { AccountSettingsService } from '../../../../core/auth/account-settings.service';
import { provideI18nTesting } from '../../../../testing/i18n-testing';
import { RecipeHistoryComponent } from './recipe-history.component';

describe('Recipe history', () => {
  it('shows fields for new edits, local time and authors without inventing changes for older events', () => {
    TestBed.configureTestingModule({
      providers: [
        provideI18nTesting({
          'recipes.name': 'Title',
          'recipes.stepPhotos': 'Step photos',
          'recipes.version': 'Version {number}',
        }),
        { provide: AccountSettingsService, useValue: { timeZone: () => 'Europe/Moscow' } },
      ],
    });
    const fixture = TestBed.createComponent(RecipeHistoryComponent);
    const host: HTMLElement = fixture.nativeElement;
    fixture.componentRef.setInput('events', []);
    fixture.detectChanges();
    expect(host.querySelector('details')).toBeNull();
    fixture.componentRef.setInput('events', [
      {
        revision: 2,
        actor: 'Anya',
        action: 'edited',
        occurredAt: '2026-05-09T08:15:00Z',
        changedFields: ['title', 'stepPhotos'],
      },
      {
        revision: 1,
        actor: 'Lena',
        action: 'created',
        occurredAt: '2026-05-09T06:10:00Z',
        changedFields: [],
      },
    ]);
    fixture.detectChanges();
    host.querySelector('summary')!.click();
    const events = host.querySelectorAll('li');
    expect(events[0].textContent).toContain('Anya');
    expect(events[0].textContent).toContain('Version 2');
    expect(events[0].textContent).toContain('11:15');
    expect(events[0].textContent).toContain('Title');
    expect(events[0].textContent).toContain('Step photos');
    expect(events[1].textContent).toContain('Lena');
    expect(events[1].textContent).not.toContain('Step photos');
  });
});
