import { ImageResponse } from "next/og";
import { brand } from "@/lib/brand";

export const alt = `${brand.name} — CMAT preparation for Nepal`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 72,
        color: "#f8f5ed",
        background:
          "radial-gradient(circle at 82% 18%, #315a55 0, transparent 34%), linear-gradient(135deg, #152c2b 0%, #101c22 58%, #17232b 100%)",
        fontFamily: "Arial, sans-serif",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 16,
          color: "#d8c59a",
          fontSize: 24,
          letterSpacing: 5,
          textTransform: "uppercase",
        }}
      >
        <div
          style={{
            width: 18,
            height: 18,
            borderRadius: 5,
            background: "#d8c59a",
          }}
        />
        NEPAL · MANAGEMENT ENTRANCE PREPARATION
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div
          style={{
            fontSize: 88,
            fontWeight: 700,
            letterSpacing: -4,
            lineHeight: 1,
          }}
        >
          {brand.name}
        </div>
        <div style={{ fontSize: 34, color: "#d6ded8" }}>
          Build confidence, one question at a time.
        </div>
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          color: "#a9b9b2",
          fontSize: 20,
        }}
      >
        <span>Tribhuvan University CMAT</span>
        <span>cmat-prep</span>
      </div>
    </div>,
    size,
  );
}
