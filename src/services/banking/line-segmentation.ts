export interface TextBand { x: number; y: number; width: number; height: number }

// TrOCR recognizes individual lines, not whole pages. Horizontal projection is a
// basic printed-page segmenter; rotated pages and complex tables require review.
export function segmentPrintedLines(image: ImageData): TextBand[] {
  const { width, height, data } = image;
  const columns = new Uint32Array(width);
  const dark = (x: number, y: number) => { const p = (y * width + x) * 4; return data[p + 3] > 100 && (data[p] + data[p + 1] + data[p + 2]) < 540; };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (dark(x, y)) columns[x]++;
  const occupied = new Uint8Array(height);
  for (let y = 0; y < height; y++) {
    let count = 0;
    for (let x = 0; x < width; x++) if (columns[x] < height * 0.65 && dark(x, y)) count++;
    occupied[y] = count >= Math.max(2, width * 0.0015) && count < width * 0.7 ? 1 : 0;
  }
  const bands: TextBand[] = [];
  let top = -1, last = -1;
  for (let y = 0; y <= height + 3; y++) {
    if (occupied[y]) { if (top < 0) top = y; last = y; }
    else if (top >= 0 && y - last > 2) {
      let left = width, right = 0;
      for (let yy = top; yy <= last; yy++) for (let x = 0; x < width; x++) if (columns[x] < height * 0.65 && dark(x, yy)) { left = Math.min(left, x); right = Math.max(right, x); }
      if (last - top >= 3 && right > left) bands.push({ x: Math.max(0, left - 4), y: Math.max(0, top - 4), width: Math.min(width, right + 5) - Math.max(0, left - 4), height: Math.min(height, last + 5) - Math.max(0, top - 4) });
      top = -1;
    }
  }
  return bands;
}

export function splitLongBand(canvas: HTMLCanvasElement, band: TextBand) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const pieces: TextBand[] = [];
  const maxWidth = Math.max(240, band.height * 16);
  let offset = 0;
  while (offset < band.width) {
    let end = Math.min(band.width, offset + maxWidth);
    if (end < band.width) {
      const pixels = ctx.getImageData(band.x, band.y, band.width, band.height);
      for (let x = end; x > end - maxWidth * 0.25; x--) {
        let dark = 0;
        for (let y = 0; y < band.height; y++) { const p = (y * band.width + x) * 4; if (pixels.data[p] + pixels.data[p + 1] + pixels.data[p + 2] < 540) dark++; }
        if (!dark) { end = x; break; }
      }
    }
    pieces.push({ ...band, x: band.x + offset, width: end - offset }); offset = end;
  }
  return pieces;
}
