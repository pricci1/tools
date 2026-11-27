"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { escPosLabel, labelDimensions, LABEL_FONTS, renderLabel, type LabelOptions } from "./label-print";

const DEFAULT_LABEL: LabelOptions = {
  text: "Coffee\nMedium roast",
  font: "sans",
  size: 14,
  bold: true,
  align: "center",
  orientation: "landscape",
  shortSide: 32,
  longSide: 48,
};

const STOCK_SIZES = [
  { shortSide: 20, longSide: 40 },
  { shortSide: 32, longSide: 48 },
  { shortSide: 40, longSide: 60 },
  { shortSide: 50, longSide: 75 },
];

type LabelEditorProps = {
  canPrint: boolean;
  isPrinting: boolean;
  sendPrintJob: (createDocument: () => Uint8Array) => Promise<void>;
  status: ReactNode;
};

export function LabelEditor({ canPrint, isPrinting, sendPrintJob, status }: LabelEditorProps) {
  const [label, setLabel] = useState(DEFAULT_LABEL);
  const [stock, setStock] = useState("32x48");
  const [shortSide, setShortSide] = useState("32");
  const [longSide, setLongSide] = useState("48");
  const [printableWidth, setPrintableWidth] = useState(48);
  const [rendered, setRendered] = useState<{ label: LabelOptions; fits: boolean }>();
  const canvas = useRef<HTMLCanvasElement>(null);

  const acrossRoll = Number(shortSide);
  const alongRoll = Number(longSide);
  const validSize = Number.isInteger(acrossRoll) && Number.isInteger(alongRoll) &&
    acrossRoll >= 10 && acrossRoll <= 80 && alongRoll >= acrossRoll && alongRoll <= 150;
  const { width, height } = labelDimensions(label);
  const ready = rendered?.label === label;
  const fitsRoll = validSize && acrossRoll <= printableWidth;

  useEffect(() => {
    if (canvas.current) setRendered({ label, ...renderLabel(canvas.current, label) });
  }, [label]);

  function updateLabel<Key extends keyof LabelOptions>(key: Key, value: LabelOptions[Key]) {
    setLabel((current) => ({ ...current, [key]: value }));
  }

  function updateDimensions(across: string, along: string) {
    setShortSide(across);
    setLongSide(along);
    const short = Number(across);
    const long = Number(along);
    if (Number.isInteger(short) && Number.isInteger(long) && short >= 10 && short <= 80 && long >= short && long <= 150) {
      setLabel((current) => ({ ...current, shortSide: short, longSide: long }));
    }
  }

  function chooseStock(value: string) {
    setStock(value);
    const size = STOCK_SIZES.find((item) => value === item.shortSide + "x" + item.longSide);
    if (size) updateDimensions(String(size.shortSide), String(size.longSide));
  }

  function printLabel() {
    const preview = canvas.current;
    if (!preview || !ready || !rendered.fits || !fitsRoll || !label.text.trim()) return;
    void sendPrintJob(() => escPosLabel(preview, label.orientation, printableWidth));
  }

  return (
    <section className="label-layout" aria-label="Label composer">
      <div className="label-card label-editor">
        <div className="section-heading">
          <div><h2>Label editor</h2><p>Format text for your adhesive roll.</p></div>
        </div>
        <div className="field-stack">
          <label htmlFor="label-text">Label text</label>
          <textarea id="label-text" value={label.text} maxLength={240} onChange={(event) => updateLabel("text", event.target.value)} />
        </div>
        <div className="label-fields">
          <div className="field-stack">
            <label htmlFor="label-font">Font</label>
            <select id="label-font" value={label.font} onChange={(event) => updateLabel("font", event.target.value as LabelOptions["font"])}>
              {Object.entries(LABEL_FONTS).map(([key, font]) => <option key={key} value={key}>{font.name}</option>)}
            </select>
          </div>
          <div className="field-stack">
            <label htmlFor="label-type-size">Text size</label>
            <select id="label-type-size" value={label.size} onChange={(event) => updateLabel("size", Number(event.target.value))}>
              {[8, 10, 12, 14, 16, 18, 22, 28, 36, 48].map((size) => <option key={size} value={size}>{size} pt</option>)}
            </select>
          </div>
        </div>
        <div className="label-style">
          <label className="check-control">
            <input type="checkbox" checked={label.bold} onChange={(event) => updateLabel("bold", event.target.checked)} />
            <span>Bold</span>
          </label>
          <div className="segment-control" role="group" aria-label="Text alignment">
            {(["left", "center", "right"] as const).map((align) => (
              <button key={align} type="button" aria-pressed={label.align === align} onClick={() => updateLabel("align", align)}>{align}</button>
            ))}
          </div>
        </div>
        <div className="label-fields label-stock">
          <div className="field-stack">
            <label htmlFor="label-stock">Label size</label>
            <select id="label-stock" value={stock} onChange={(event) => chooseStock(event.target.value)}>
              {STOCK_SIZES.map(({ shortSide, longSide }) => (
                <option key={shortSide} value={shortSide + "x" + longSide}>
                  {label.orientation === "landscape" ? longSide + " × " + shortSide : shortSide + " × " + longSide} mm
                </option>
              ))}
              <option value="custom">Custom size</option>
            </select>
          </div>
          <div className="field-stack">
            <label htmlFor="label-orientation">Orientation</label>
            <select id="label-orientation" value={label.orientation} onChange={(event) => updateLabel("orientation", event.target.value as LabelOptions["orientation"])}>
              <option value="portrait">Portrait</option>
              <option value="landscape">Landscape</option>
            </select>
          </div>
          {stock === "custom" && (
            <>
              <div className="field-stack">
                <label htmlFor="label-short">Across roll (mm)</label>
                <input id="label-short" type="number" min="10" max="80" value={shortSide} aria-invalid={!validSize} onChange={(event) => updateDimensions(event.target.value, longSide)} />
              </div>
              <div className="field-stack">
                <label htmlFor="label-long">Along roll (mm)</label>
                <input id="label-long" type="number" min={Math.max(10, acrossRoll)} max="150" value={longSide} aria-invalid={!validSize} onChange={(event) => updateDimensions(shortSide, event.target.value)} />
              </div>
            </>
          )}
          <div className="field-stack label-roll">
            <label htmlFor="label-printable-width">Printer width</label>
            <select id="label-printable-width" value={printableWidth} onChange={(event) => setPrintableWidth(Number(event.target.value))}>
              <option value="48">48 mm printable (typically 58 mm rolls)</option>
              <option value="72">72 mm printable (typically 80 mm rolls)</option>
              <option value="80">80 mm printable</option>
            </select>
          </div>
        </div>
      </div>

      <div className="label-card label-preview">
        <div className="section-heading">
          <div><h2>Print preview</h2><p>Approximate appearance, scaled to fit.</p></div>
          {validSize && <span className="label-measurement">{width} × {height} mm</span>}
        </div>
        <div className="label-stage">
          <canvas ref={canvas} role="img" aria-label={label.text.trim() ? "Label preview: " + label.text : "Blank label preview"} hidden={!validSize} />
          {!validSize && <p>Enter valid label dimensions to preview.</p>}
        </div>
        <div className="label-help" aria-live="polite">
          {!validSize ? "Enter 10–80 mm across the roll and up to 150 mm along it. The along-roll side must be at least as long as the across-roll side."
            : !fitsRoll ? "This label is wider than the selected printable area."
            : ready && !rendered.fits ? "Text extends past the label. Reduce the text size or use a larger label."
            : "Load a continuous adhesive roll. Label jobs leave the cutter off."}
        </div>
        <button className="primary-button label-print-button" type="button" onClick={printLabel} disabled={!canPrint || !ready || !rendered.fits || !fitsRoll || !label.text.trim()}>
          {isPrinting ? "Printing…" : "Print label"}
        </button>
        {status}
      </div>
    </section>
  );
}
