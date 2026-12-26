import BinaryBitmap from '@zxing/library/esm/core/BinaryBitmap';
import HybridBinarizer from '@zxing/library/esm/core/common/HybridBinarizer';
import DecodeHintType from '@zxing/library/esm/core/DecodeHintType';
import MultiFormatOneDReader from '@zxing/library/esm/core/oned/MultiFormatOneDReader';
import RGBLuminanceSource from '@zxing/library/esm/core/RGBLuminanceSource';

export function scanFrame(
  canvas: HTMLCanvasElement,
  source: HTMLVideoElement | ImageBitmap,
): string {
  const video = 'videoWidth' in source;
  const width = video ? source.videoWidth : source.width;
  const height = video ? source.videoHeight : source.height;
  const longest = Math.max(width, height);
  const scale = video
    ? Math.min(1, 1920 / longest)
    : Math.min(3, Math.max(1, 640 / longest), 2560 / longest);
  const targetWidth = Math.max(1, Math.round(width * scale));
  const targetHeight = Math.max(1, Math.round(height * scale));
  if (canvas.width !== targetWidth) canvas.width = targetWidth;
  if (canvas.height !== targetHeight) canvas.height = targetHeight;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Canvas unavailable');
  if (!video) {
    context.imageSmoothingEnabled = scale <= 1;
    context.fillStyle = 'white';
    context.fillRect(0, 0, targetWidth, targetHeight);
  }
  context.drawImage(source, 0, 0, targetWidth, targetHeight);
  return decodeProduct(context.getImageData(0, 0, targetWidth, targetHeight), !video);
}

export function decodeProduct(image: ImageData, photo = false): string {
  return readLines(image, photo, false) || (photo ? readLines(image, photo, true) : '');
}

function readLines(image: ImageData, photo: boolean, vertical: boolean): string {
  // ZXing reads 1D codes in either direction. Sample columns too for sideways photos.
  const width = vertical ? image.height : image.width;
  const height = vertical ? image.width : image.height;
  const rows = Math.min(height, photo ? 65 : 25);
  const pixels = new Uint8ClampedArray(width * rows);
  const step = vertical ? image.width * 4 : 4;
  for (let y = 0; y < rows; y++) {
    const line = Math.floor(((y + 0.5) * height) / rows);
    let offset = line * (vertical ? 1 : image.width) * 4;
    for (let x = 0; x < width; x++, offset += step) {
      pixels[y * width + x] =
        (image.data[offset] + 2 * image.data[offset + 1] + image.data[offset + 2]) >> 2;
    }
  }
  const source = new RGBLuminanceSource(pixels, width, rows);
  const bitmap = new BinaryBitmap(new HybridBinarizer(source));
  const hints = photo ? new Map([[DecodeHintType.TRY_HARDER, true]]) : undefined;
  try {
    return new MultiFormatOneDReader().decode(bitmap, hints).getText();
  } catch {
    return '';
  }
}
