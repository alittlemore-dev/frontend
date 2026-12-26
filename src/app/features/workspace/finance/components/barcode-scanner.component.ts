import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';

@Component({
  selector: 'app-barcode-scanner',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="d-flex flex-wrap gap-2 align-items-center my-2">
      <small class="flex-grow-1" role="status" [class.text-danger]="error()">
        {{ status() | t }}
      </small>
      @if (error() && !image()) {
        <button type="button" class="btn btn-sm btn-outline-secondary" (click)="retry()">
          {{ 'shared.retry' | t }}
        </button>
      }
      <button type="button" class="btn btn-sm btn-outline-secondary" (click)="close()">
        {{ 'finance.receipt.closeScanner' | t }}
      </button>
    </div>
    <video
      #camera
      [hidden]="!ready() || !!error()"
      playsinline
      muted
      autoplay
      class="w-100 rounded"
      aria-hidden="true"
    ></video>
  `,
  styles: ['video { max-height: 14rem; background: var(--bs-dark); object-fit: contain; }'],
})
export class BarcodeScannerComponent {
  readonly image = input<File | null>(null);
  readonly found = output<string>();
  readonly cancelled = output<void>();
  readonly error = signal('');
  readonly ready = signal(false);
  readonly status = computed(() => {
    if (this.error()) return this.error();
    if (this.image()) return 'finance.receipt.photoReading';
    return this.ready() ? 'finance.receipt.aim' : 'finance.receipt.cameraStarting';
  });
  private readonly camera = viewChild<ElementRef<HTMLVideoElement>>('camera');
  private readonly document = inject(DOCUMENT);
  private readonly attempt = signal(0);
  private session?: AbortController;

  constructor() {
    effect((onCleanup) => {
      this.attempt();
      const win = this.document.defaultView;
      const video = this.camera()?.nativeElement;
      if (!win || !video) return;
      const session = new AbortController();
      this.session = session;
      onCleanup(() => session.abort());
      this.error.set('');
      this.ready.set(false);
      void this.scan(win, video, this.image(), session);
    });
  }

  retry(): void {
    this.attempt.update((n) => n + 1);
  }

  close(): void {
    this.session?.abort();
    this.cancelled.emit();
  }

  private async scan(
    win: Window,
    video: HTMLVideoElement,
    image: File | null,
    session: AbortController,
  ): Promise<void> {
    const { signal } = session;
    const timeout = win.setTimeout(() => {
      const failure = this.ready()
        ? 'finance.receipt.cameraTimeout'
        : 'finance.receipt.cameraError';
      this.error.set(image ? 'finance.receipt.photoError' : failure);
      session.abort();
    }, 20000);
    signal.addEventListener('abort', () => win.clearTimeout(timeout), { once: true });
    try {
      const code = image
        ? await this.readPhoto(win, image, signal)
        : await this.readCamera(win, video, signal);
      if (signal.aborted) return;
      if (code) this.found.emit(code);
      else this.error.set(image ? 'finance.receipt.photoMissing' : 'finance.receipt.cameraError');
    } catch (error) {
      if (signal.aborted) return;
      const denied = error instanceof DOMException && error.name === 'NotAllowedError';
      if (image) this.error.set('finance.receipt.photoError');
      else this.error.set(denied ? 'finance.receipt.cameraDenied' : 'finance.receipt.cameraError');
    } finally {
      session.abort();
    }
  }

  private async readPhoto(win: Window, image: File, signal: AbortSignal): Promise<string> {
    const { scanFrame } = await import('../utils/scan-barcode');
    if (signal.aborted) return '';
    const bitmap = await win.createImageBitmap(image);
    try {
      return signal.aborted ? '' : scanFrame(this.document.createElement('canvas'), bitmap);
    } finally {
      bitmap.close();
    }
  }

  private async readCamera(
    win: Window,
    video: HTMLVideoElement,
    signal: AbortSignal,
  ): Promise<string> {
    const stream = await win.navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      },
      audio: false,
    });
    const stop = (): void => stream.getTracks().forEach((track) => track.stop());
    if (signal.aborted) {
      stop();
      return '';
    }
    let timer: number;
    signal.addEventListener(
      'abort',
      () => {
        win.clearTimeout(timer);
        stop();
        video.srcObject = null;
      },
      { once: true },
    );
    video.srcObject = stream;
    video.muted = true;
    const [{ scanFrame }] = await Promise.all([import('../utils/scan-barcode'), video.play()]);
    if (signal.aborted) return '';
    this.ready.set(true);
    const canvas = this.document.createElement('canvas');
    while (!signal.aborted && stream.active) {
      if (video.readyState >= 2 && video.videoWidth && video.videoHeight) {
        const code = scanFrame(canvas, video);
        if (code) return code;
      }
      await new Promise<void>((resolve) => {
        timer = win.setTimeout(resolve, 200);
      });
    }
    return '';
  }
}
