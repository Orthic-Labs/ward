import { qrMatrix, qrSvgPath } from "@rightkit/platform-ui/qr";

/** A QR code a phone camera can read, dark on white in either theme. */
export default function QrCode({ text, label }: { text: string; label: string }) {
  const { path, size } = qrSvgPath(qrMatrix(text));
  return (
    <svg viewBox={`0 0 ${size} ${size}`} width={200} height={200} role="img" aria-label={label} data-testid="totp-qr">
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
