import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ContentPageComponent } from '../../../../shared/content/content-page.component';

@Component({
  selector: 'app-updates-page',
  imports: [ContentPageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<app-content-page slug="updates" />',
})
export class UpdatesPageComponent {}
