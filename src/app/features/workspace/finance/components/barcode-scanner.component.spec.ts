import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideI18nTesting } from '../../../../testing/i18n-testing';
import { scanFrame } from '../utils/scan-barcode';
import { BarcodeScannerComponent } from './barcode-scanner.component';

jest.mock('../utils/scan-barcode', () => ({ scanFrame: jest.fn() }));

describe('Receipt barcode scanner', () => {
  let fixture: ComponentFixture<BarcodeScannerComponent>;
  let root: HTMLElement;
  const camera = jest.fn();
  const bitmap = jest.fn();
  const found = jest.fn();
  const stop = jest.fn();
  const stream = { active: true, getTracks: () => [{ stop }] };
  const photo = new File(['product'], 'product.jpg');
  const status = (): string | undefined =>
    root.querySelector('[role="status"]')?.textContent?.trim();

  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers();
    jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: camera },
    });
    Object.defineProperty(window, 'createImageBitmap', { configurable: true, value: bitmap });
    TestBed.configureTestingModule({
      imports: [BarcodeScannerComponent],
      providers: [
        provideI18nTesting({
          'shared.retry': 'Retry',
          'finance.receipt.closeScanner': 'Close scanner',
        }),
      ],
    });
    fixture = TestBed.createComponent(BarcodeScannerComponent);
    root = fixture.nativeElement;
    fixture.componentInstance.found.subscribe(found);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
    Reflect.deleteProperty(navigator, 'mediaDevices');
    Reflect.deleteProperty(window, 'createImageBitmap');
  });

  it('reads a local photo without opening the camera and releases the bitmap', async () => {
    const close = jest.fn();
    bitmap.mockResolvedValue({ close });
    jest.mocked(scanFrame).mockReturnValue('012345678905');
    fixture.componentRef.setInput('image', photo);
    fixture.detectChanges();
    expect(status()).toBe('finance.receipt.photoReading');
    await jest.advanceTimersByTimeAsync(0);

    expect(bitmap).toHaveBeenCalledWith(photo);
    expect(camera).not.toHaveBeenCalled();
    expect(found).toHaveBeenCalledWith('012345678905');
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('distinguishes an unreadable file from a photo without a barcode', async () => {
    bitmap
      .mockImplementationOnce(async () => {
        throw new Error();
      })
      .mockResolvedValue({ close: jest.fn() });
    jest.mocked(scanFrame).mockReturnValue('');
    fixture.componentRef.setInput('image', photo);
    fixture.detectChanges();
    await jest.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(status()).toBe('finance.receipt.photoError');

    fixture.componentRef.setInput('image', new File(['second'], 'second.jpg'));
    fixture.detectChanges();
    await jest.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(status()).toBe('finance.receipt.photoMissing');
    expect(found).not.toHaveBeenCalled();
    expect(camera).not.toHaveBeenCalled();
  });

  it('offers another camera attempt after denial or timeout and releases the stream', async () => {
    camera
      .mockImplementationOnce(async () => {
        throw new DOMException('', 'NotAllowedError');
      })
      .mockResolvedValue(stream);
    fixture.detectChanges();
    await jest.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(status()).toBe('finance.receipt.cameraDenied');
    const retry = (): HTMLButtonElement =>
      [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Retry')!;
    retry().click();
    fixture.detectChanges();
    await jest.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    const video = root.querySelector('video')!;
    expect(video.hidden).toBe(false);
    expect(status()).toBe('finance.receipt.aim');

    await jest.advanceTimersByTimeAsync(30000);
    fixture.detectChanges();
    expect(stop).toHaveBeenCalledTimes(1);
    expect(video.hidden).toBe(true);
    expect(status()).toBe('finance.receipt.cameraTimeout');

    Object.defineProperties(video, {
      readyState: { value: 2 },
      videoWidth: { value: 1280 },
      videoHeight: { value: 720 },
    });
    jest.mocked(scanFrame).mockReturnValue('5901234123457');
    retry().click();
    fixture.detectChanges();
    await jest.advanceTimersByTimeAsync(0);
    expect(found).toHaveBeenCalledWith('5901234123457');
    expect(stop).toHaveBeenCalledTimes(2);
    expect(video.srcObject).toBeNull();
  });

  it('discards a camera permission result that arrives after closing', async () => {
    const cancelled = jest.fn();
    fixture.componentInstance.cancelled.subscribe(cancelled);
    camera.mockResolvedValue(stream);
    fixture.detectChanges();
    root.querySelector('button')!.click();
    await jest.advanceTimersByTimeAsync(0);
    expect(cancelled).toHaveBeenCalledTimes(1);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(found).not.toHaveBeenCalled();
  });

  it('stops the live camera on a photo switch and ignores a late photo after leaving', async () => {
    camera.mockResolvedValue(stream);
    fixture.detectChanges();
    await jest.advanceTimersByTimeAsync(0);
    const close = jest.fn();
    let finish!: () => void;
    bitmap.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ close });
        }),
    );
    fixture.componentRef.setInput('image', photo);
    fixture.detectChanges();
    await jest.advanceTimersByTimeAsync(0);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(root.querySelector('video')!.srcObject).toBeNull();

    fixture.destroy();
    finish();
    await jest.advanceTimersByTimeAsync(0);
    expect(close).toHaveBeenCalledTimes(1);
    expect(scanFrame).not.toHaveBeenCalled();
    expect(found).not.toHaveBeenCalled();
  });
});
