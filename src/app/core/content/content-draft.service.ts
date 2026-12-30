import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { CONTENT_PAGES, ContentPage, Workspace } from './content.model';

type Section = Omit<Workspace, 'version'>;

export interface Draft {
  language?: 'ru' | 'en';
  base: Section;
  work: Section;
}

export function section(work: Section, slug: ContentPage): Section {
  return {
    pages: work.pages.filter((page) => page.slug === slug),
    links: slug === 'contacts' ? work.links : [],
    updates: slug === 'updates' ? work.updates : [],
    tags: slug === 'updates' ? work.tags : [],
  };
}

function key(username: string, slug: ContentPage): string {
  // Keep existing browser drafts accessible after the contacts route was renamed.
  const storageId = slug === 'contacts' ? 'footer' : slug;
  return 'content-draft:v2:' + storageId + ':' + username;
}

function splitLegacyDraft(storage: Storage, username: string): void {
  const legacyKey = 'content-draft:v1:' + username;
  const raw = storage.getItem(legacyKey);
  if (!raw) return;
  const old = JSON.parse(raw) as Draft;
  for (const slug of CONTENT_PAGES) {
    const base = section(old.base, slug);
    const work = section(old.work, slug);
    if (JSON.stringify(base) === JSON.stringify(work)) continue;
    const target = key(username, slug);
    if (storage.getItem(target) === null) {
      storage.setItem(target, JSON.stringify({ base, work, language: old.language }));
    }
  }
  if (storage.getItem(legacyKey) === raw) storage.removeItem(legacyKey);
}

@Injectable()
export class ContentDraftService {
  private readonly document = inject(DOCUMENT);
  private last: string | null = null;
  private key = '';
  read(username: string, slug: ContentPage): Draft | null {
    const storage = this.document.defaultView?.localStorage;
    if (!storage) return null;
    splitLegacyDraft(storage, username);
    this.key = key(username, slug);
    this.last = storage.getItem(this.key);
    if (!this.last) return null;
    const draft = JSON.parse(this.last) as Draft;
    return {
      base: section(draft.base, slug),
      work: section(draft.work, slug),
      language: draft.language,
    };
  }
  write(value: Draft | null): boolean {
    try {
      const storage = this.document.defaultView?.localStorage;
      if (!storage || !this.key || storage.getItem(this.key) !== this.last) return false;
      const next = value ? JSON.stringify(value) : null;
      if (next) storage.setItem(this.key, next);
      else storage.removeItem(this.key);
      this.last = next;
      return true;
    } catch {
      return false;
    }
  }
}
