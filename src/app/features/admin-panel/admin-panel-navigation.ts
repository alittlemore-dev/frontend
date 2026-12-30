import { AdminPanelNavigationSection } from './models/admin-panel-navigation.model';
import { CONTENT_PAGES, ContentPage } from '../../core/content/content.model';

export const CONTENT_TITLES: Record<ContentPage, string> = {
  'how-this-site-is-built': 'shell.footer.siteBuild',
  updates: 'shell.footer.updates',
  contacts: 'content.contacts',
};

export const ADMIN_PANEL_NAVIGATION_SECTIONS: readonly AdminPanelNavigationSection[] = [
  {
    key: 'workspace',
    labelKey: 'adminPanel.section.workspace',
    pages: [
      {
        key: 'team',
        icon: 'people',
        labelKey: 'adminPanel.section.team',
        route: '/admin-panel/workspace/team',
        badgeTextKey: null,
        adminOnly: true,
        ownerOnly: false,
      },
    ],
  },
  {
    key: 'content',
    labelKey: 'content.title',
    pages: CONTENT_PAGES.map((slug) => ({
      key: 'content-' + slug,
      icon: slug === 'updates' ? 'calendar' : 'document',
      labelKey: CONTENT_TITLES[slug],
      route: '/admin-panel/content/' + slug,
      badgeTextKey: null,
      adminOnly: false,
      ownerOnly: false,
    })),
  },
  {
    key: 'articles',
    labelKey: 'adminPanel.section.articles',
    pages: [
      {
        key: 'articles',
        icon: 'document',
        labelKey: 'shell.nav.articles',
        route: '/admin-panel/articles',
        badgeTextKey: null,
        adminOnly: false,
        ownerOnly: false,
      },
      {
        key: 'article-folders',
        icon: 'folder',
        labelKey: 'adminPanel.section.articleFolders',
        route: '/admin-panel/article-folders',
        badgeTextKey: null,
        adminOnly: false,
        ownerOnly: false,
      },
      {
        key: 'article-tags',
        icon: 'document',
        labelKey: 'adminPanel.section.articleTags',
        route: '/admin-panel/article-tags',
        badgeTextKey: null,
        adminOnly: false,
        ownerOnly: false,
      },
      {
        key: 'article-statistics',
        icon: 'dashboard',
        labelKey: 'articles.stats.button',
        route: '/admin-panel/article-statistics',
        badgeTextKey: null,
        adminOnly: false,
        ownerOnly: false,
      },
    ],
  },
  {
    key: 'matrix',
    labelKey: 'shell.nav.matrix',
    pages: [
      {
        key: 'matrix-questions',
        icon: 'document',
        labelKey: 'adminPanel.section.matrixQuestions',
        route: '/admin-panel/matrix-questions',
        badgeTextKey: null,
        adminOnly: false,
        ownerOnly: false,
      },
      {
        key: 'matrix-structure',
        icon: 'folder',
        labelKey: 'adminPanel.section.matrixStructure',
        route: '/admin-panel/matrix-structure',
        badgeTextKey: null,
        adminOnly: false,
        ownerOnly: false,
      },
      {
        key: 'matrix-question-queue',
        icon: 'people',
        labelKey: 'adminPanel.section.matrixQuestionQueue',
        route: '/admin-panel/matrix-question-queue',
        badgeTextKey: null,
        adminOnly: false,
        ownerOnly: false,
      },
      {
        key: 'matrix-statistics',
        icon: 'dashboard',
        labelKey: 'articles.stats.button',
        route: '/admin-panel/matrix-statistics',
        badgeTextKey: null,
        adminOnly: false,
        ownerOnly: false,
      },
    ],
  },
];
