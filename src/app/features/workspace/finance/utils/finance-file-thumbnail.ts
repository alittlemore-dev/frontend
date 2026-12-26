const edge = 240;

async function firstPage(
  blob: Blob,
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
): Promise<void> {
  const pdf = await import('pdfjs-dist');
  pdf.GlobalWorkerOptions.workerSrc = '/assets/pdf/pdf.worker.min.mjs';
  const data = await blob.arrayBuffer();
  signal.throwIfAborted();
  const task = pdf.getDocument({
    data,
    useWorkerFetch: false,
    useWasm: false,
    maxImageSize: 16_000_000,
    canvasMaxAreaInBytes: 16_000_000,
    verbosity: pdf.VerbosityLevel.ERRORS,
  });
  const cancel = (): void => {
    void task.destroy();
  };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    const document = await task.promise;
    const page = await document.getPage(1);
    const { width, height } = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: edge / Math.max(width, height) });
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport, annotationMode: pdf.AnnotationMode.DISABLE }).promise;
  } finally {
    signal.removeEventListener('abort', cancel);
    if (!signal.aborted) await task.destroy();
  }
}

export async function renderThumbnail(
  blob: Blob,
  extension: string,
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
): Promise<string[][] | void> {
  if (extension === 'pdf') return firstPage(blob, canvas, signal);
  if (['xlsx', 'ods', 'csv'].includes(extension)) {
    const { sheetPreview } = await import('./finance-sheet-preview');
    signal.throwIfAborted();
    return sheetPreview(blob, extension);
  }
  const bitmap = await createImageBitmap(blob);
  try {
    signal.throwIfAborted();
    const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas unavailable');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  } finally {
    bitmap.close();
  }
}
