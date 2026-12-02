import type { MetadataRoute } from "next";
import { vi } from "@/messages/vi";

/** Minimal PWA manifest so the app can be added to the home screen (FR-036, FR-037). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: vi.app.name,
    short_name: vi.app.shortName,
    description: vi.app.description,
    lang: "vi",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f5f7f9",
    theme_color: "#0d6655",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
  };
}
