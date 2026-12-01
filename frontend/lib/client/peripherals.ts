"use client";

/**
 * Hardware bridges for packing stations.
 * INT-HW-001: silent raw ZPL II to Zebra printers via WebUSB (Chromium).
 *   QZ Tray (signed local WebSocket bridge) is the alternative for non-USB /
 *   non-Chromium stations; PDF is the universal fallback.
 * INT-HW-003: bench-scale weight over WebSerial.
 */

type UsbEndpoint = { direction: "in" | "out"; type: string; endpointNumber: number };
type UsbDevice = {
  productName?: string;
  configuration: { interfaces: { interfaceNumber: number; alternate: { endpoints: UsbEndpoint[] } }[] } | null;
  open(): Promise<void>;
  close(): Promise<void>;
  selectConfiguration(n: number): Promise<void>;
  claimInterface(n: number): Promise<void>;
  transferOut(ep: number, data: BufferSource): Promise<unknown>;
};
type NavigatorUsb = { usb?: { requestDevice(o: { filters: { vendorId: number }[] }): Promise<UsbDevice> } };

const ZEBRA_VENDOR_ID = 0x0a5f;

export function webUsbSupported(): boolean {
  return typeof navigator !== "undefined" && !!(navigator as unknown as NavigatorUsb).usb;
}

export async function printZplViaWebUsb(zpl: string): Promise<string> {
  const usb = (navigator as unknown as NavigatorUsb).usb;
  if (!usb) throw new Error("WebUSB isn't available in this browser. Use QZ Tray or the PDF fallback.");
  const device = await usb.requestDevice({ filters: [{ vendorId: ZEBRA_VENDOR_ID }] });
  await device.open();
  if (!device.configuration) await device.selectConfiguration(1);
  const iface = device.configuration!.interfaces[0];
  await device.claimInterface(iface.interfaceNumber);
  const out = iface.alternate.endpoints.find((e) => e.direction === "out" && e.type === "bulk");
  if (!out) throw new Error("Printer has no bulk OUT endpoint");
  await device.transferOut(out.endpointNumber, new TextEncoder().encode(zpl));
  await device.close();
  return device.productName ?? "Zebra printer";
}

export function downloadText(filename: string, text: string, mime = "text/plain") {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type SerialPort = { open(o: { baudRate: number }): Promise<void>; readable: ReadableStream<Uint8Array>; close(): Promise<void> };
type NavigatorSerial = { serial?: { requestPort(): Promise<SerialPort> } };

export function webSerialSupported(): boolean {
  return typeof navigator !== "undefined" && !!(navigator as unknown as NavigatorSerial).serial;
}

/** Reads one stable weight frame such as "ST,GS,+  12.345kg" from a bench scale. */
export async function readScaleKg(): Promise<number> {
  const serial = (navigator as unknown as NavigatorSerial).serial;
  if (!serial) throw new Error("WebSerial isn't available");
  const port = await serial.requestPort();
  await port.open({ baudRate: 9600 });
  const reader = port.readable.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  try {
    const deadline = Date.now() + 4000;
    while (Date.now() < deadline) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value);
      const m = buf.match(/ST[^\r\n]*?([+-]?\s*\d+(?:\.\d+)?)\s*kg/i);
      if (m) return Number(m[1].replace(/\s/g, ""));
    }
    throw new Error("No stable weight received");
  } finally {
    reader.releaseLock();
    await port.close();
  }
}
