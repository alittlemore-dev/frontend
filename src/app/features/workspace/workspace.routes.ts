import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { unsavedChangesGuard } from './guards/unsaved-changes.guard';

export const workspaceRoutes: Routes = [
  {
    path: '',
    title: 'workspace.title',
    loadComponent: () =>
      import('./pages/workspace-page/workspace-page.component').then(
        (m) => m.WorkspacePageComponent,
      ),
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: 'workspaceDashboard.title',
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () =>
          import('./pages/dashboard-page.component').then((m) => m.DashboardPageComponent),
      },
      {
        path: 'knowledge/people',
        title: 'knowledgePeople.title',
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () =>
          import('./knowledge/people/pages/people-list/people-list.component').then(
            (m) => m.PeopleListComponent,
          ),
      },
      {
        path: 'knowledge/people/:id',
        title: 'knowledgePeople.detailTitle',
        data: { workspaceNavigation: 'contextual' },
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () =>
          import('./knowledge/people/pages/person-detail/person-detail.component').then(
            (m) => m.PersonDetailComponent,
          ),
      },
      {
        path: 'knowledge/dates',
        title: 'knowledgeDates.title',
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () =>
          import('./knowledge/dates/pages/dates-list/dates-list.component').then(
            (m) => m.DatesListComponent,
          ),
      },
      {
        path: 'knowledge/dates/:id',
        title: 'knowledgeDates.detailTitle',
        data: { workspaceNavigation: 'contextual' },
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () =>
          import('./knowledge/dates/pages/date-detail/date-detail.component').then(
            (m) => m.DateDetailComponent,
          ),
      },
      {
        path: 'knowledge/recipes',
        title: 'recipes.title',
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () =>
          import('./knowledge/recipes/recipe-list.component').then((m) => m.RecipeListComponent),
      },
      {
        path: 'knowledge/recipes/:id',
        title: 'recipes.detail',
        data: { workspaceNavigation: 'contextual' },
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () =>
          import('./knowledge/recipes/recipe-detail.component').then(
            (m) => m.RecipeDetailComponent,
          ),
      },
      {
        path: 'resumes',
        title: 'resumeWorkspace.title',
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () =>
          import('./pages/resumes-page/resumes-page.component').then((m) => m.ResumesPageComponent),
      },
      {
        path: 'events',
        title: 'workspaceEvents.title',
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () =>
          import('./pages/events-page/events-page.component').then((m) => m.EventsPageComponent),
      },
      {
        path: 'finance/statistics',
        pathMatch: 'full',
        redirectTo: ({ queryParams }) =>
          inject(Router).createUrlTree(['/personal-workspace/finance'], {
            queryParams: {
              ...queryParams,
              tab:
                queryParams['tab'] === 'income' || queryParams['tab'] === 'expense'
                  ? queryParams['tab']
                  : 'summary',
            },
          }),
      },
      {
        path: 'finance',
        title: 'finance.section',
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () =>
          import('./finance/pages/finance-tracker-page.component').then(
            (m) => m.FinanceTrackerPageComponent,
          ),
      },
      {
        path: 'resumes/:id',
        title: 'resumeWorkspace.detailTitle',
        data: { workspaceNavigation: 'contextual' },
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () =>
          import('./pages/resume-detail-page/resume-detail-page.component').then(
            (m) => m.ResumeDetailPageComponent,
          ),
      },
    ],
  },
];
