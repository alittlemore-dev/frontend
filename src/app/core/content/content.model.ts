export const CONTENT_PAGES = ['how-this-site-is-built', 'updates', 'contacts'] as const;
export type ContentPage = (typeof CONTENT_PAGES)[number];

export interface TextPair {
  ru: string;
  en: string;
}
export type Copy = string | TextPair;
export interface Row {
  removed?: boolean;
}
export interface SiteLink<T = Copy> extends Row {
  key: string;
  kind: 'project' | 'contact';
  label: T;
  href: string;
  position: number;
}
export interface Tag<T = Copy> extends Row {
  slug: string;
  label: T;
}
export interface Update<T = Copy> extends Row {
  slug: string;
  month: string;
  position: number;
  title: T;
  summary: T;
  tags: string[];
}
export interface Action<T = Copy> extends Row {
  label: T;
  siteLink: string | null;
  internalPath: string | null;
}
export interface Item<T = Copy> extends Row {
  key: string;
  title: T | null;
  body: T;
  technologies: string[];
}
export interface Block<T = Copy> extends Row {
  key: string;
  kind: 'hero' | 'text' | 'cards' | 'list';
  title: T;
  kicker: T | null;
  body: T | null;
  logoAlt: T | null;
  logo?: string | null;
  items: Item<T>[];
  links: Action<T>[];
}
export interface Page<T = Copy> {
  slug: string;
  seoTitle: T;
  seoDescription: T;
  blocks: Block<T>[];
}
export interface Workspace {
  version: string;
  pages: Page<TextPair>[];
  links: SiteLink<TextPair>[];
  updates: Update<TextPair>[];
  tags: Tag<TextPair>[];
}
export interface RenderData {
  page: Page;
  links: SiteLink[];
  updates: Update[];
  tags: Tag[];
}
