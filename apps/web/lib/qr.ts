import QRCode from "qrcode";

const QUIET_ZONE = 4;

/** SVG path for the dark modules of a QR code, with a 4-module quiet zone (rendered client-side). */
export function qrPath(text: string): { size: number; d: string } {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const { size, data } = qr.modules;
  let d = "";
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      if (data[y * size + x]) d += `M${x + QUIET_ZONE} ${y + QUIET_ZONE}h1v1h-1z`;
  return { size: size + QUIET_ZONE * 2, d };
}
