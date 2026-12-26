import { decodeProduct } from './scan-barcode';

// Use the same ZXing readers in Jest's CommonJS runtime.
jest.mock('@zxing/library/esm/core/BinaryBitmap', () =>
  jest.requireActual('@zxing/library/cjs/core/BinaryBitmap'),
);
jest.mock('@zxing/library/esm/core/common/HybridBinarizer', () =>
  jest.requireActual('@zxing/library/cjs/core/common/HybridBinarizer'),
);
jest.mock('@zxing/library/esm/core/DecodeHintType', () =>
  jest.requireActual('@zxing/library/cjs/core/DecodeHintType'),
);
jest.mock('@zxing/library/esm/core/oned/MultiFormatOneDReader', () =>
  jest.requireActual('@zxing/library/cjs/core/oned/MultiFormatOneDReader'),
);
jest.mock('@zxing/library/esm/core/RGBLuminanceSource', () =>
  jest.requireActual('@zxing/library/cjs/core/RGBLuminanceSource'),
);

function productLabel(vertical: boolean): ImageData {
  const modules =
    '10100010110100111011001100100110111101001110101010110011011011001000010101110010011101000100101';
  const width = vertical ? 210 : 370;
  const height = vertical ? 370 : 210;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let x = 0; x < modules.length * 3; x++) {
    if (modules[Math.floor(x / 3)] === '0') continue;
    for (let y = 75; y < 135; y++) {
      const pixel = vertical ? (x + 40) * width + y : y * width + x + 40;
      data.fill(0, pixel * 4, pixel * 4 + 3);
    }
  }
  return { data, width, height, colorSpace: 'srgb' };
}

describe('Product barcode recognition', () => {
  it('reads a centered EAN-13 from a video frame', () => {
    expect(decodeProduct(productLabel(false))).toBe('5901234123457');
  });

  it('reads a sideways EAN-13 in a portrait photo', () => {
    expect(decodeProduct(productLabel(true), true)).toBe('5901234123457');
  });
});
