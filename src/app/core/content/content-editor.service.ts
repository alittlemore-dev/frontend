import { computed, inject, Injectable, signal } from '@angular/core';
import { LanguageCode } from '../i18n/i18n.model';
import { I18nService } from '../i18n/i18n.service';
import { ContentDraftService, Draft, section } from './content-draft.service';
import {
  Action,
  Block,
  Copy,
  ContentPage,
  Item,
  RenderData,
  Row,
  SiteLink,
  Tag,
  TextPair,
  Update,
  Workspace,
} from './content.model';

function empty(): TextPair {
  return { ru: '', en: '' };
}
function id(): string {
  return 'item-' + crypto.randomUUID();
}
function position(rows: { position: number }[]): number {
  return Math.max(0, ...rows.map((x) => x.position)) + 1;
}
function published(rows: Row[]): void {
  for (let i = rows.length - 1; i >= 0; i--) {
    if (rows[i].removed) rows.splice(i, 1);
    else delete rows[i].removed;
  }
}

@Injectable()
export class ContentEditorService {
  private readonly drafts = inject(ContentDraftService);
  private originals = new WeakMap<object, object>();
  private base!: Workspace;
  private latest!: Workspace;
  readonly work = signal<Workspace | null>(null);
  readonly language = signal<LanguageCode>(inject(I18nService).language() ?? 'ru');
  private slug!: ContentPage;
  readonly preview = signal(false);
  readonly saving = signal(false);
  readonly readingLogo = signal(false);
  readonly editable = computed(() => !this.preview() && !this.saving());
  readonly unsafe = signal(false);
  readonly stale = signal(false);
  readonly dirty = signal(false);
  readonly message = signal('');
  readonly data = computed<RenderData | null>(() => {
    const w = this.work();
    if (!w) return null;
    const view = this.preview() ? this.payload() : w;
    const page = view.pages.find((x) => x.slug === this.slug);
    return page ? { page, links: view.links, updates: view.updates, tags: view.tags } : null;
  });

  open(username: string, latest: Workspace, slug: ContentPage): void {
    this.slug = slug;
    this.latest = latest;
    try {
      const draft = this.drafts.read(username, slug);
      if (draft) {
        this.resume(latest, draft);
        return;
      }
    } catch {
      this.unsafe.set(true);
    }
    this.reset(latest);
  }
  private draft(): Draft {
    return {
      base: section(this.base, this.slug),
      work: section(this.work()!, this.slug),
      language: this.language(),
    };
  }
  private resume(latest: Workspace, draft: Draft): void {
    const overlay = (part: Draft['work']): Workspace => ({
      ...latest,
      pages: latest.pages.map((page) => part.pages.find((item) => item.slug === page.slug) ?? page),
      links: this.slug === 'contacts' ? part.links : latest.links,
      updates: this.slug === 'updates' ? part.updates : latest.updates,
      tags: this.slug === 'updates' ? part.tags : latest.tags,
    });
    // Older browser drafts predate the optional logo field.
    for (const snapshot of [draft.base, draft.work]) {
      for (const page of snapshot.pages) {
        const current = latest.pages.find((p) => p.slug === page.slug);
        if (current?.blocks.some((block) => 'logo' in block)) {
          for (const block of page.blocks) block.logo ??= null;
        }
      }
    }
    this.latest = latest;
    this.reset(overlay(draft.base), structuredClone(overlay(draft.work)));
    if (draft.language) this.language.set(draft.language);
    this.stale.set(JSON.stringify(draft.base) !== JSON.stringify(section(latest, this.slug)));
    this.dirty.set(true);
  }
  rebase(latest: Workspace): boolean {
    this.resume(latest, this.draft());
    return !this.stale();
  }
  private reset(base: Workspace, work = structuredClone(base)): void {
    this.base = base;
    this.originals = new WeakMap();
    // Ordered cards can move before a draft is reopened. Pair them by key, including their translations.
    const pair = (value: unknown, old: unknown): void => {
      if (!value || !old || typeof value !== 'object' || typeof old !== 'object') return;
      this.originals.set(value, old);
      if (Array.isArray(value) && Array.isArray(old)) {
        for (const [index, row] of value.entries()) {
          pair(row, row?.key ? old.find((item) => item.key === row.key) : old[index]);
        }
        return;
      }
      for (const [key, child] of Object.entries(value)) pair(child, Reflect.get(old, key));
    };
    pair(work, base);
    this.work.set(work);
    this.dirty.set(false);
    this.stale.set(false);
    this.message.set('');
  }
  saved(work: Workspace): void {
    this.latest = work;
    this.reset(work);
    this.unsafe.set(!this.drafts.write(null));
    this.message.set('content.saved');
  }
  discard(): void {
    this.reset(this.latest);
    this.unsafe.set(!this.drafts.write(null));
  }
  changed(): void {
    const work = this.work();
    if (!work) return;
    this.work.set({ ...work });
    this.message.set('');
    this.dirty.set(JSON.stringify(work) !== JSON.stringify(this.base));
    this.unsafe.set(!this.drafts.write(this.dirty() ? this.draft() : null));
  }
  payload(): Workspace {
    const w = structuredClone(this.work()!);
    published(w.links);
    published(w.tags);
    published(w.updates);
    for (const page of w.pages) {
      published(page.blocks);
      for (const block of page.blocks) {
        published(block.items);
        published(block.links);
      }
    }
    return w;
  }
  mark<T extends object>(row: T, field?: keyof T): string {
    this.work();
    if (this.preview()) return '';
    if ('removed' in row && row.removed) return 'removed';
    const old = this.originals.get(row) as T | undefined;
    if (!old) return 'added';
    return field && JSON.stringify(row[field]) !== JSON.stringify(old[field]) ? 'modified' : '';
  }
  text(value: Copy): string {
    return typeof value === 'string' ? value : value[this.language()];
  }
  changeText(value: Copy, text: string): void {
    if (typeof value === 'string') return;
    value[this.language()] = text;
    this.changed();
  }
  toggle<T extends Row>(rows: T[], row: T): void {
    if (!this.originals.has(row)) rows.splice(rows.indexOf(row), 1);
    else if (row.removed) delete row.removed;
    else row.removed = true;
    this.changed();
  }
  addEntry(): void {
    const rows = this.work()!.updates;
    rows.push({
      slug: id(),
      title: empty(),
      summary: empty(),
      month: new Date().toISOString().slice(0, 7),
      position: position(rows),
      tags: [],
    });
    this.changed();
  }
  addBlock(kind: Block['kind']): void {
    this.data()!.page.blocks.push({
      kind,
      key: id(),
      title: empty(),
      body: kind === 'text' ? empty() : null,
      kicker: null,
      logoAlt: null,
      logo: null,
      items: [],
      links: [],
    });
    this.changed();
  }
  addItem(block: Block): void {
    block.items.push({
      key: id(),
      title: block.kind === 'cards' ? empty() : null,
      body: empty(),
      technologies: [],
    });
    this.changed();
  }
  addAction(block: Block): void {
    block.links.push({ label: empty(), internalPath: '/updates', siteLink: null });
    this.changed();
  }
  addTag(): void {
    this.work()!.tags.push({ slug: id(), label: empty() });
    this.changed();
  }
  addLink(kind: SiteLink['kind']): void {
    const links = this.work()!.links;
    links.push({ key: id(), kind, label: empty(), href: '', position: position(links) });
    this.changed();
  }
  toggleTag(entry: Update, tag: Tag): void {
    entry.tags = entry.tags.includes(tag.slug)
      ? entry.tags.filter((t) => t !== tag.slug)
      : [...entry.tags, tag.slug];
    this.changed();
  }
  changeMonth(row: Update, month: string): void {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month === row.month) return;
    row.month = month;
    const original = this.originals.get(row) as Update | undefined;
    if (original?.month === month) row.position = original.position;
    else row.position = position(this.work()!.updates);
    this.changed();
  }
  changeTarget(link: Action, target: string): void {
    link.internalPath = target.startsWith('/') ? target : null;
    link.siteLink = link.internalPath ? null : target;
    this.changed();
  }
  move<T>(rows: T[], from: number, to: number): void {
    if (
      !this.editable() ||
      from === to ||
      from < 0 ||
      from >= rows.length ||
      to < 0 ||
      to >= rows.length
    )
      return;
    const [row] = rows.splice(from, 1);
    rows.splice(to, 0, row);
    this.changed();
  }
  itemPosition(block: Block, item: Item): string {
    const original = this.originals.get(block) as Block | undefined;
    const before = original?.items.findIndex((row) => row.key === item.key) ?? -1;
    const after = block.items.filter((row) => !row.removed).indexOf(item);
    return this.positionChange(before, after);
  }
  techPosition(item: Item, tech: string): string {
    return this.positionChange(
      this.initialTech(item).indexOf(tech),
      item.technologies.indexOf(tech),
    );
  }
  private positionChange(before: number, after: number): string {
    return before >= 0 && after >= 0 && before !== after ? before + 1 + ' → ' + (after + 1) : '';
  }
  initialTech(item: Item): string[] {
    return (this.originals.get(item) as Item | undefined)?.technologies ?? [];
  }
  removedTech(item: Item): string[] {
    return this.initialTech(item).filter((name) => !item.technologies.includes(name));
  }
  toggleTech(item: Item, name: string): void {
    const current = item.technologies.indexOf(name);
    if (current >= 0) item.technologies.splice(current, 1);
    else {
      const index = this.initialTech(item).indexOf(name);
      item.technologies.splice(index < 0 ? item.technologies.length : index, 0, name);
    }
    this.changed();
  }
  validPath(path: string): boolean {
    return path.length <= 255 && /^\/[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(path);
  }
  valid(): boolean {
    const data = this.payload();
    const filled = (v: Copy): boolean =>
      typeof v === 'string' ? !!v.trim() : !!(v.ru.trim() && v.en.trim());
    const tags = new Set(data.tags.map((t) => t.slug));
    const links = new Set(data.links.map((t) => t.key));
    return (
      data.tags.every((t) => filled(t.label)) &&
      data.links.every((l) => filled(l.label) && /^(https:\/\/|mailto:)\S+$/.test(l.href)) &&
      data.updates.every(
        (e) => filled(e.title) && filled(e.summary) && e.tags.every((t) => tags.has(t)),
      ) &&
      data.pages.every(
        (p) =>
          filled(p.seoTitle) &&
          filled(p.seoDescription) &&
          p.blocks.every(
            (b) =>
              [b.title, b.kicker, b.body, b.logoAlt].every((x) => x === null || filled(x)) &&
              b.items.every((i) => filled(i.body) && (i.title === null || filled(i.title))) &&
              b.links.every(
                (l) =>
                  filled(l.label) &&
                  (l.siteLink ? links.has(l.siteLink) : this.validPath(l.internalPath ?? '')),
              ),
          ),
      )
    );
  }
}
