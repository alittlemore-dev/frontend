import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ContentEditorService } from '../../core/content/content-editor.service';
import { Copy } from '../../core/content/content.model';
import { TranslatePipe } from '../../core/i18n/translate.pipe';

@Component({
  selector: 'app-content-copy',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, TranslatePipe],
  template: `
    @if (editor && typeof value() !== 'string') {
      @if (editor.editable()) {
        @if (active()) {
          <textarea
            #box
            rows="2"
            class="form-control"
            [formControl]="control"
            [attr.aria-label]="label() | t"
            (input)="editor.changeText(value(), box.value)"
            (blur)="active.set(false)"
            (keydown.escape)="cancel($event)"
          ></textarea>
        } @else {
          <button
            class="copy"
            type="button"
            [attr.data-change]="mark()"
            (click)="start()"
            [title]="label() | t"
          >
            {{ editor.text(value()) || (label() | t) }}
          </button>
        }
      } @else {
        {{ editor.text(value()) }}
      }
    } @else {
      {{ value() }}
    }
  `,
  styles: `
    :host {
      display: contents;
    }
    .copy {
      display: inline;
      text-align: inherit;
      font: inherit;
      color: inherit;
      line-height: inherit;
      background: none;
      border: 0;
      padding: 0;
      overflow-wrap: anywhere;
      max-width: 100%;
    }
    .copy:hover,
    .copy:focus-visible {
      outline: 1px dashed currentColor;
      outline-offset: 3px;
    }
    textarea {
      font-size: 1rem;
      min-width: 8rem;
      field-sizing: content;
    }
  `,
})
export class ContentCopyComponent {
  readonly editor = inject(ContentEditorService, { optional: true });
  readonly value = input.required<Copy>();
  readonly label = input('content.text');
  readonly active = signal(false);
  readonly control = new FormControl('', { nonNullable: true });
  private readonly box = viewChild<ElementRef<HTMLTextAreaElement>>('box');
  private original = '';
  mark(): string {
    const value = this.value();
    return this.editor && typeof value !== 'string'
      ? this.editor.mark(value, this.editor.language())
      : '';
  }
  start(): void {
    this.original = this.editor!.text(this.value());
    this.control.setValue(this.original);
    this.active.set(true);
    setTimeout(() => this.box()?.nativeElement.focus());
  }
  cancel(event: Event): void {
    event.preventDefault();
    this.editor!.changeText(this.value(), this.original);
    this.active.set(false);
  }
}
