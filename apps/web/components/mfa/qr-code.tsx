"use client";

import { useMemo } from "react";
import { qrPath } from "@/lib/qr";

/** QR code drawn as inline SVG: the enrolment secret is never sent to another service. */
export function QrCode({ value, label }: { value: string; label: string }) {
  const { size, d } = useMemo(() => qrPath(value), [value]);
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      className="size-56 max-w-full rounded-control border border-line bg-white"
      shapeRendering="crispEdges"
      data-testid="mfa-qr"
    >
      <rect width={size} height={size} fill="#ffffff" />
      <path d={d} fill="#000000" />
    </svg>
  );
}
