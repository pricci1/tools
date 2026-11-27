export const LABEL_FONTS = {
  sans: { name: "Sans serif", family: "Arial, sans-serif" },
  serif: { name: "Serif", family: "Georgia, serif" },
  mono: { name: "Monospace", family: '"Courier New", monospace' },
} as const;

export type LabelOptions = {
  text: string;
  font: keyof typeof LABEL_FONTS;
  size: number;
  bold: boolean;
  align: CanvasTextAlign;
  orientation: "portrait" | "landscape";
  acrossRoll: number;
  alongRoll: number;
};

const DOTS_PER_MM = 8;
const MARGIN = 2 * DOTS_PER_MM;

export function labelDimensions({ acrossRoll, alongRoll, orientation }: LabelOptions) {
  return orientation === "landscape"
    ? { width: alongRoll, height: acrossRoll }
    : { width: acrossRoll, height: alongRoll };
}

function wrapLine(context: CanvasRenderingContext2D, line: string, width: number) {
  const fits = (text: string) => {
    const metrics = context.measureText(text);
    return Math.max(metrics.width, metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight) <= width;
  };
  const lines: string[] = [];
  let current = "";
  for (const word of line.trim().split(/\s+/u)) {
    const next = current ? current + " " + word : word;
    if (fits(next)) {
      current = next;
      continue;
    }
    if (current) lines.push(current);
    current = "";
    const graphemes = new Intl.Segmenter().segment(word);
    for (const { segment } of graphemes) {
      if (current && !fits(current + segment)) {
        lines.push(current);
        current = "";
      }
      current += segment;
    }
  }
  lines.push(current);
  return lines;
}

export function renderLabel(canvas: HTMLCanvasElement, label: LabelOptions) {
  const { width, height } = labelDimensions(label);
  canvas.width = width * DOTS_PER_MM;
  canvas.height = height * DOTS_PER_MM;
  const context = canvas.getContext("2d");
  if (!context) return { fits: false };

  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#000";
  // Convert typographic points to printer dots at 8 dots/mm.
  const size = label.size * (DOTS_PER_MM * 25.4) / 72;
  context.font = (label.bold ? "700 " : "400 ") + size + "px " + LABEL_FONTS[label.font].family;
  context.textBaseline = "alphabetic";
  const contentWidth = canvas.width - MARGIN * 2;
  const lines = label.text.trim().split("\n").flatMap((line) => wrapLine(context, line, contentWidth));
  const lineHeight = Math.ceil(size * 1.24);
  const blockHeight = lines.length * lineHeight;
  const top = Math.max(MARGIN, (canvas.height - blockHeight) / 2);
  let fits = blockHeight <= canvas.height - MARGIN * 2;

  context.save();
  context.beginPath();
  context.rect(MARGIN, MARGIN, contentWidth, canvas.height - MARGIN * 2);
  context.clip();
  lines.forEach((line, index) => {
    const metrics = context.measureText(line);
    const left = Math.min(0, -metrics.actualBoundingBoxLeft);
    const right = Math.max(metrics.width, metrics.actualBoundingBoxRight);
    const inkWidth = right - left;
    const remaining = contentWidth - inkWidth;
    const offset = label.align === "center" ? remaining / 2 : label.align === "right" ? remaining : 0;
    const baseline = top + index * lineHeight + (lineHeight + size * 0.55) / 2;
    if (remaining < 0 || baseline - metrics.actualBoundingBoxAscent < MARGIN ||
      baseline + metrics.actualBoundingBoxDescent > canvas.height - MARGIN) fits = false;
    context.fillText(line, MARGIN + offset - left, baseline);
  });
  context.restore();

  // Match the monochrome raster sent to the printer.
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  for (let index = 0; index < image.data.length; index += 4) {
    const value = image.data[index] < 180 ? 0 : 255;
    image.data.fill(value, index, index + 3);
  }
  context.putImageData(image, 0, 0);
  return { fits };
}

export function escPosLabel(preview: HTMLCanvasElement, orientation: LabelOptions["orientation"], printableWidth: number) {
  const canvas = document.createElement("canvas");
  const landscape = orientation === "landscape";
  canvas.width = landscape ? preview.height : preview.width;
  canvas.height = landscape ? preview.width : preview.height;
  if (canvas.width > printableWidth * DOTS_PER_MM) {
    throw new Error("The label is wider than the printer’s printable area.");
  }
  const context = canvas.getContext("2d");
  if (!context) throw new Error("The label preview is unavailable.");

  if (landscape) {
    context.translate(canvas.width, 0);
    context.rotate(Math.PI / 2);
  }
  context.drawImage(preview, 0, 0);
  const { width, height } = canvas;
  const { data } = context.getImageData(0, 0, width, height);
  const rowBytes = Math.ceil(width / 8);
  const bandHeight = 64;
  const bytes = new Uint8Array(5 + Math.ceil(height / bandHeight) * 8 + rowBytes * height);
  bytes.set([0x1b, 0x40, 0x1b, 0x61, 0x01]); // Initialize and center on the roll.
  let offset = 5;
  for (let firstRow = 0; firstRow < height; firstRow += bandHeight) {
    const rows = Math.min(bandHeight, height - firstRow);
    bytes.set([0x1d, 0x76, 0x30, 0, rowBytes & 0xff, rowBytes >> 8, rows & 0xff, rows >> 8], offset);
    offset += 8;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < width; x++) {
        if (data[((firstRow + y) * width + x) * 4] === 0) {
          bytes[offset + y * rowBytes + (x >> 3)] |= 0x80 >> (x % 8);
        }
      }
    }
    offset += rows * rowBytes;
  }
  return bytes;
}
