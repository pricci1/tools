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
  acrossRoll: 32,
  alongRoll: 48,
};

const STOCK_SIZES = [
  { acrossRoll: 20, alongRoll: 40 },
  { acrossRoll: 32, alongRoll: 48 },
  { acrossRoll: 40, alongRoll: 60 },
  { acrossRoll: 50, alongRoll: 75 },
];

const validDimension = (mm: number, max: number) => Number.isInteger(mm) && mm >= 10 && mm <= max;

type LabelEditorProps = {
  canPrint: boolean;
  isPrinting: boolean;
  sendPrintJob: (createDocument: () => Uint8Array) => Promise<void>;
  status: ReactNode;
};

export function LabelEditor({ canPrint, isPrinting, sendPrintJob, status }: LabelEditorProps) {
  const [label, setLabel] = useState(DEFAULT_LABEL);
  const [stock, setStock] = useState("32x48");
  const [acrossInput, setAcrossInput] = useState("32");
  const [alongInput, setAlongInput] = useState("48");
  const [printableWidth, setPrintableWidth] = useState(48);
  const [rendered, setRendered] = useState<{ label: LabelOptions; fits: boolean }>();
  const canvas = useRef<HTMLCanvasElement>(null);

  const acrossRoll = Number(acrossInput);
  const alongRoll = Number(alongInput);
  const validAcross = validDimension(acrossRoll, 80);
  const validAlong = validDimension(alongRoll, 150);
  const validSize = validAcross && validAlong;
  const { width } = labelDimensions(label);
  const ready = rendered?.label === label;
  const fitsRoll = validSize && acrossRoll <= printableWidth;

  useEffect(() => {
    if (canvas.current) setRendered({ label, ...renderLabel(canvas.current, label) });
  }, [label]);

  function updateLabel<Key extends keyof LabelOptions>(key: Key, value: LabelOptions[Key]) {
    setLabel((current) => ({ ...current, [key]: value }));
  }

  function updateDimensions(across: string, along: string) {
    setAcrossInput(across);
    setAlongInput(along);
    const acrossRoll = Number(across);
    const alongRoll = Number(along);
    if (validDimension(acrossRoll, 80) && validDimension(alongRoll, 150)) {
      setLabel((current) => ({ ...current, acrossRoll, alongRoll }));
    }
  }

  function chooseStock(value: string) {
    setStock(value);
    const size = STOCK_SIZES.find((item) => value === item.acrossRoll + "x" + item.alongRoll);
    if (size) updateDimensions(String(size.acrossRoll), String(size.alongRoll));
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
              {STOCK_SIZES.map(({ acrossRoll, alongRoll }) => (
                <option key={acrossRoll} value={acrossRoll + "x" + alongRoll}>
                  {acrossRoll} × {alongRoll} mm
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
                <label htmlFor="label-across">Across roll (mm)</label>
                <input id="label-across" type="number" min="10" max="80" value={acrossInput} aria-invalid={!validAcross} onChange={(event) => updateDimensions(event.target.value, alongInput)} />
              </div>
              <div className="field-stack">
                <label htmlFor="label-along">Along roll (mm)</label>
                <input id="label-along" type="number" min="10" max="150" value={alongInput} aria-invalid={!validAlong} onChange={(event) => updateDimensions(acrossInput, event.target.value)} />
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
          <div><h2>Print preview</h2><p>Shown as printed on the roll. Width excludes non-printable paper edges.</p></div>
          {validSize && <span className="label-measurement">{acrossRoll} × {alongRoll} mm</span>}
        </div>
        <div className="label-stage">
          <div className="label-paper" hidden={!fitsRoll} style={{
            aspectRatio: `${printableWidth} / ${label.alongRoll}`,
            width: `min(100%, 360px, ${240 * printableWidth / label.alongRoll}px)`,
          }}>
            <canvas ref={canvas} role="img" aria-label={label.text.trim() ? "Label preview: " + label.text : "Blank label preview"} style={{
              width: `${100 * width / printableWidth}%`,
              transform: `translate(-50%, -50%) rotate(${label.orientation === "landscape" ? 90 : 0}deg)`,
            }} />
          </div>
        </div>
        {fitsRoll && <p className="label-paper-caption">{printableWidth} mm printable · {(printableWidth - acrossRoll) / 2} mm each side</p>}
        <div className="label-help" aria-live="polite">
          {!validSize ? "Enter 10–80 mm across the roll and 10–150 mm along it."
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
