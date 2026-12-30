import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ContentPageComponent } from '../../../../shared/content/content-page.component';

@Component({
  selector: 'app-site-case-study-page',
  imports: [ContentPageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<app-content-page slug="how-this-site-is-built" />',
})
export class SiteCaseStudyPageComponent {}
