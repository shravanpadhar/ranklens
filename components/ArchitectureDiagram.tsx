/** Static, theme-aware architecture diagram (no Mermaid runtime). */
export function ArchitectureDiagram() {
  const box = (x: number, y: number, w: number, label: string, sub: string, color = "var(--border)") => (
    <g>
      <rect x={x} y={y} width={w} height={54} rx={10} fill="var(--surface)" stroke={color} strokeWidth={1.5} />
      <text x={x + w / 2} y={y + 23} textAnchor="middle" fontSize="13" fontWeight="600" fill="var(--ink)">
        {label}
      </text>
      <text x={x + w / 2} y={y + 41} textAnchor="middle" fontSize="11" fill="var(--muted)" fontFamily="var(--font-geist-mono)">
        {sub}
      </text>
    </g>
  );
  const arrow = (x1: number, y1: number, x2: number, y2: number) => <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--muted)" strokeWidth={1.5} markerEnd="url(#arr)" />;

  return (
    <figure className="overflow-x-auto rounded-[10px] border border-line bg-surface p-4">
      <svg
        viewBox="0 0 900 420"
        className="h-auto w-full min-w-[640px]"
        role="img"
        aria-label="Architecture. Offline on Kaggle: MS MARCO is turned into a corpus, embedded with multilingual-e5-large, uploaded to Pinecone, and used to build features and train a LightGBM ranker whose JSON is committed to the repo. Online: the browser calls a Vercel function, which rate-limits and caches with Upstash, embeds the query with Pinecone Inference, queries Pinecone for dense and BM25 candidates, fuses them, computes features, ranks with the LightGBM JSON in process, and optionally asks Groq or Gemini for an explanation."
      >
        <defs>
          <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="var(--muted)" />
          </marker>
        </defs>
        <text x={20} y={24} fontSize="12" fill="var(--muted)" fontWeight="600" letterSpacing="1">OFFLINE · KAGGLE NOTEBOOKS (RUN ONCE)</text>
        {box(20, 40, 150, "01 Corpus + splits", "MS MARCO v1.1")}
        {box(195, 40, 150, "02 Embed + ANN", "e5-large · FAISS", "var(--dense)")}
        {box(370, 40, 150, "03 Upload", "dense + BM25 sparse")}
        {box(545, 40, 150, "04 Features", "same 2-batch path")}
        {box(720, 40, 160, "05 LambdaMART", "ranker.json · metrics", "var(--accent)")}
        {arrow(170, 67, 193, 67)}
        {arrow(345, 67, 368, 67)}
        {arrow(520, 67, 543, 67)}
        {arrow(695, 67, 718, 67)}

        <text x={20} y={164} fontSize="12" fill="var(--muted)" fontWeight="600" letterSpacing="1">ONLINE · ALWAYS ON, FREE TIER</text>
        {box(20, 190, 140, "Browser", "Next.js UI")}
        {box(220, 190, 200, "Vercel function", "/api/search · /api/explain", "var(--accent)")}
        {box(500, 190, 180, "Pinecone", "dense + sparse BM25", "var(--dense)")}
        {box(500, 300, 180, "Upstash Redis", "rate limit · cache")}
        {box(220, 330, 200, "Groq → Gemini", "explanations only")}
        {box(720, 190, 160, "GitHub repo", "ranker.json · metrics")}
        {arrow(160, 217, 218, 217)}
        {arrow(420, 210, 498, 210)}
        {arrow(420, 236, 498, 318)}
        {arrow(320, 244, 320, 328)}
        {arrow(800, 94, 800, 188)}
        <path d="M800,244 L800,272 L380,272 L380,248" fill="none" stroke="var(--muted)" strokeWidth={1.5} strokeDasharray="4 3" markerEnd="url(#arr)" />
        {arrow(450, 94, 560, 188)}
        <text x={512} y={136} fontSize="11" fill="var(--muted)">upload (Kaggle)</text>
        <text x={700} y={266} fontSize="11" fill="var(--muted)">auto deploy</text>
        <text x={430} y={203} fontSize="11" fill="var(--muted)">query</text>
        <text x={20} y={290} fontSize="11" fill="var(--muted)" fontFamily="var(--font-geist-mono)">in-process: RRF · 15 features</text>
        <text x={20} y={306} fontSize="11" fill="var(--muted)" fontFamily="var(--font-geist-mono)">LightGBM JSON tree walk (&lt;5 ms)</text>
      </svg>
    </figure>
  );
}
