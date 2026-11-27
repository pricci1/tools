"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { LabelEditor } from "./label-editor";

type BluetoothCharacteristicPropertiesLike = {
  write: boolean;
  writeWithoutResponse: boolean;
};

type BluetoothRemoteGATTCharacteristicLike = {
  properties: BluetoothCharacteristicPropertiesLike;
  writeValueWithResponse(value: BufferSource): Promise<void>;
  writeValueWithoutResponse(value: BufferSource): Promise<void>;
};

type BluetoothRemoteGATTServiceLike = {
  getCharacteristic(uuid: string): Promise<BluetoothRemoteGATTCharacteristicLike>;
};

type BluetoothRemoteGATTServerLike = {
  connected: boolean;
  connect(): Promise<BluetoothRemoteGATTServerLike>;
  getPrimaryService(uuid: string): Promise<BluetoothRemoteGATTServiceLike>;
  disconnect(): void;
};

type BluetoothDeviceLike = EventTarget & {
  name?: string;
  gatt?: BluetoothRemoteGATTServerLike;
};

type BluetoothLike = {
  requestDevice(options: {
    acceptAllDevices: boolean;
    optionalServices: string[];
  }): Promise<BluetoothDeviceLike>;
};

const DEFAULT_SERVICE = "000018f0-0000-1000-8000-00805f9b34fb";
const DEFAULT_CHARACTERISTIC = "00002af1-0000-1000-8000-00805f9b34fb";
const DEFAULT_TEXT = "Hello from the Web Bluetooth API!\n\nPocket Receipt\nPrint test successful.";

function concatBytes(parts: Uint8Array[]) {
  const length = parts.reduce((total, part) => total + part.length, 0);
  const result = new Uint8Array(length);
  let offset = 0;

  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }

  return result;
}

function escPosDocument(text: string, cutPaper: boolean) {
  const encoder = new TextEncoder();
  const initialize = new Uint8Array([0x1b, 0x40]);
  const alignLeft = new Uint8Array([0x1b, 0x61, 0x00]);
  const body = encoder.encode(`${text.replace(/\r\n/g, "\n")}\n`);
  const feed = new Uint8Array([0x0a, 0x0a, 0x0a]);
  const cut = cutPaper ? new Uint8Array([0x1d, 0x56, 0x00]) : new Uint8Array();
  return concatBytes([initialize, alignLeft, body, feed, cut]);
}

function wait(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

const subscribeToBluetoothSupport = () => () => {};
const hasBluetooth = () => "bluetooth" in navigator;
const serverBluetoothSupport = () => false;

export default function Home({ offlineReady = false }: { offlineReady?: boolean }) {
  const [mode, setMode] = useState<"receipt" | "label">("receipt");
  const [text, setText] = useState(DEFAULT_TEXT);
  const [serviceUuid, setServiceUuid] = useState(DEFAULT_SERVICE);
  const [characteristicUuid, setCharacteristicUuid] = useState(DEFAULT_CHARACTERISTIC);
  const [chunkSize, setChunkSize] = useState(20);
  const [cutPaper, setCutPaper] = useState(false);
  const [deviceName, setDeviceName] = useState("");
  const [status, setStatus] = useState<"idle" | "connecting" | "connected" | "printing" | "success" | "error">("idle");
  const [message, setMessage] = useState("Ready to pair");
  const deviceRef = useRef<BluetoothDeviceLike | null>(null);
  const characteristicRef = useRef<BluetoothRemoteGATTCharacteristicLike | null>(null);

  const bluetoothSupported = useSyncExternalStore(subscribeToBluetoothSupport, hasBluetooth, serverBluetoothSupport);
  const isConnected = Boolean(deviceName);
  const isBusy = status === "connecting" || status === "printing";
  const byteCount = useMemo(() => escPosDocument(text, cutPaper).length, [text, cutPaper]);

  useEffect(() => {
    const saved = window.localStorage.getItem("pocket-receipt-settings");
    if (!saved) return;

    try {
      const settings = JSON.parse(saved) as {
        serviceUuid?: string;
        characteristicUuid?: string;
        chunkSize?: number;
      };
      const timer = window.setTimeout(() => {
        if (settings.serviceUuid) setServiceUuid(settings.serviceUuid);
        if (settings.characteristicUuid) setCharacteristicUuid(settings.characteristicUuid);
        if (settings.chunkSize) setChunkSize(settings.chunkSize);
      }, 0);
      return () => window.clearTimeout(timer);
    } catch {
      window.localStorage.removeItem("pocket-receipt-settings");
    }
  }, []);

  useEffect(() => {
    window.localStorage.setItem(
      "pocket-receipt-settings",
      JSON.stringify({ serviceUuid, characteristicUuid, chunkSize }),
    );
  }, [serviceUuid, characteristicUuid, chunkSize]);

  function disconnect() {
    const device = deviceRef.current;
    deviceRef.current = null;
    device?.gatt?.disconnect();
    characteristicRef.current = null;
    setDeviceName("");
    setStatus("idle");
    setMessage("Ready to pair");
  }

  async function connect() {
    if (!bluetoothSupported) return;

    setStatus("connecting");
    setMessage("Choose your printer in the browser prompt…");

    let selectedDevice: BluetoothDeviceLike | null = null;
    try {
      const bluetooth = (navigator as Navigator & { bluetooth: BluetoothLike }).bluetooth;
      const device = await bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: [serviceUuid.trim()],
      });

      selectedDevice = device;
      const server = await device.gatt?.connect();
      if (!server) throw new Error("This device does not expose a GATT server.");

      const service = await server.getPrimaryService(serviceUuid.trim());
      const characteristic = await service.getCharacteristic(characteristicUuid.trim());
      if (!characteristic.properties.write && !characteristic.properties.writeWithoutResponse) {
        throw new Error("The selected characteristic is not writable.");
      }

      if (!server.connected) throw new Error("Printer disconnected during pairing.");
      device.addEventListener("gattserverdisconnected", () => {
        if (deviceRef.current !== device) return;
        deviceRef.current = null;
        characteristicRef.current = null;
        setDeviceName("");
        setStatus("idle");
        setMessage("Printer disconnected");
      }, { once: true });
      deviceRef.current = device;
      characteristicRef.current = characteristic;
      setDeviceName(device.name || "Bluetooth printer");
      setStatus("connected");
      setMessage("Connected and ready");
    } catch (error) {
      selectedDevice?.gatt?.disconnect();
      const detail = error instanceof Error ? error.message : "Could not connect to the printer.";
      setStatus("error");
      setMessage(detail);
    }
  }

  async function sendPrintJob(createDocument: () => Uint8Array) {
    const characteristic = characteristicRef.current;
    if (!characteristic || isBusy) return;

    setStatus("printing");
    setMessage("Sending ESC/POS data…");

    try {
      const bytes = createDocument();
      const size = Math.max(1, Math.min(512, Math.floor(chunkSize)));

      for (let offset = 0; offset < bytes.length; offset += size) {
        const chunk = bytes.slice(offset, offset + size);
        if (characteristic.properties.writeWithoutResponse) {
          await characteristic.writeValueWithoutResponse(chunk);
        } else {
          await characteristic.writeValueWithResponse(chunk);
        }
        await wait(18);
        if (characteristicRef.current !== characteristic) return;
        const sent = Math.min(offset + size, bytes.length);
        if (sent % (size * 32) === 0 && sent < bytes.length) {
          setMessage(`Sending to printer… ${Math.floor(sent / bytes.length * 100)}%`);
        }
      }

      setStatus("success");
      setMessage(`${bytes.length} bytes sent successfully`);
    } catch (error) {
      if (characteristicRef.current !== characteristic) return;
      const detail = error instanceof Error ? error.message : "The print job failed.";
      setStatus("error");
      setMessage(detail);
    }
  }

  const statusTone = status === "error" ? "error" : status === "success" ? "success" : isConnected ? "connected" : "idle";

  const jobStatus = (
    <div className={`job-status ${statusTone}`} aria-live="polite">
      <span className="status-dot" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="Pocket Receipt home">
          <span className="brand-mark" aria-hidden="true">PR</span>
          <span>Pocket Receipt</span>
        </a>
        <div className={`connection-chip ${statusTone}`} role="status" aria-live="polite">
          <span className="status-dot" aria-hidden="true" />
          {deviceName || message}
        </div>
      </header>

      <div className="workspace" id="top">
        <section className="intro" aria-labelledby="page-title">
          <div>
            <h1 id="page-title">{mode === "receipt" ? "Print a receipt from your browser." : "Print a label from your browser."}</h1>
            <p>
              {mode === "receipt"
                ? "Pair a Bluetooth Low Energy printer to print receipts and labels."
                : "Set your label size, style your text, and preview it before printing over Bluetooth."}
            </p>
          </div>
          {!bluetoothSupported ? (
            <div className="browser-warning" role="alert">
              Web Bluetooth isn’t available here. Open this page over HTTPS in Chrome or Edge on a supported device.
            </div>
          ) : (
            <button className="secondary-button" type="button" onClick={isConnected ? disconnect : connect} disabled={isBusy}>
              {status === "connecting" ? "Pairing…" : isConnected ? "Disconnect" : "Pair printer"}
            </button>
          )}
        </section>

        <div className="mode-switch segment-control" role="group" aria-label="Print mode">
          <button type="button" aria-pressed={mode === "receipt"} onClick={() => setMode("receipt")}>Receipts</button>
          <button type="button" aria-pressed={mode === "label"} onClick={() => setMode("label")}>Labels</button>
        </div>

        <div hidden={mode !== "label"}>
          <LabelEditor canPrint={isConnected && !isBusy} isPrinting={status === "printing"} sendPrintJob={sendPrintJob} status={jobStatus} />
        </div>

        <section className={`print-layout ${mode === "label" ? "label-printer-setup" : ""}`} aria-label={mode === "receipt" ? "Receipt composer" : "Label printer settings"}>
          <div className="composer" hidden={mode !== "receipt"}>
            <div className="section-heading">
              <div>
                <h2>Receipt text</h2>
                <p>Plain ASCII works most reliably across ESC/POS models.</p>
              </div>
              <span>{byteCount} bytes</span>
            </div>

            <label className="sr-only" htmlFor="receipt-text">Receipt text</label>
            <textarea
              id="receipt-text"
              value={text}
              onChange={(event) => setText(event.target.value)}
              maxLength={2000}
              spellCheck="true"
            />

            <div className="composer-footer">
              <label className="check-control">
                <input type="checkbox" checked={cutPaper} onChange={(event) => setCutPaper(event.target.checked)} />
                <span>Cut paper after printing</span>
              </label>
              <button className="primary-button" type="button" onClick={() => void sendPrintJob(() => escPosDocument(text, cutPaper))} disabled={!isConnected || isBusy || !text.trim()}>
                {status === "printing" ? "Printing…" : "Print receipt"}
              </button>
            </div>

            {jobStatus}
          </div>

          <aside className="setup-panel" aria-labelledby="setup-title">
            <div className="section-heading compact">
              <div>
                <h2 id="setup-title">Printer setup</h2>
                <p>Use the UUIDs from your printer’s BLE documentation.</p>
              </div>
            </div>

            <div className="field-stack">
              <label htmlFor="service-uuid">Service UUID</label>
              <input id="service-uuid" value={serviceUuid} onChange={(event) => setServiceUuid(event.target.value)} disabled={isConnected || isBusy} />
            </div>
            <div className="field-stack">
              <label htmlFor="characteristic-uuid">Write characteristic UUID</label>
              <input id="characteristic-uuid" value={characteristicUuid} onChange={(event) => setCharacteristicUuid(event.target.value)} disabled={isConnected || isBusy} />
            </div>
            <div className="field-stack small-field">
              <label htmlFor="chunk-size">Chunk size</label>
              <div className="input-suffix">
                <input
                  id="chunk-size"
                  type="number"
                  min="1"
                  max="512"
                  value={chunkSize}
                  onChange={(event) => setChunkSize(Number(event.target.value) || 20)}
                  disabled={isConnected || isBusy}
                />
                <span>bytes</span>
              </div>
            </div>

            <div className="setup-note">
              <strong>Before pairing</strong>
              <p>Power on the printer, enable pairing mode, and keep it close to this device.</p>
            </div>
          </aside>
        </section>

        <footer>
          <p>Runs entirely in your browser. Receipt and label text stays on this device.
            <span aria-live="polite">{offlineReady ? " Available offline." : ""}</span>
          </p>
          <a href="https://developer.mozilla.org/en-US/docs/Web/API/Web_Bluetooth_API" target="_blank" rel="noreferrer">Web Bluetooth requirements</a>
        </footer>
      </div>
    </main>
  );
}
