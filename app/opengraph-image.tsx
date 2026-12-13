import { ImageResponse } from "next/og";

export const alt = "RankLens: explainable two-stage search and ranking";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OgImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: 80, background: "#F7F6F2", color: "#16181D" }}>
        <div style={{ fontSize: 84, fontWeight: 700, display: "flex" }}>
          Rank<span style={{ color: "#3346D3" }}>Lens</span>
        </div>
        <div style={{ fontSize: 36, marginTop: 24, color: "#5B606B" }}>Explainable two-stage search and ranking</div>
        <div style={{ display: "flex", gap: 16, marginTop: 56, fontSize: 28 }}>
          {["e5 + BM25", "RRF fusion", "LightGBM LambdaMART", "every score shown"].map((t) => (
            <div key={t} style={{ border: "2px solid #E3E1DA", borderRadius: 999, padding: "8px 20px", background: "#fff" }}>
              {t}
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
