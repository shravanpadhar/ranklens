import type { Metadata } from "next";
import Link from "next/link";
import { ArchitectureDiagram } from "@/components/ArchitectureDiagram";

export const metadata: Metadata = { title: "How it works" };

const GITHUB = process.env.NEXT_PUBLIC_GITHUB_URL || "https://github.com";

const STEPS: [string, string][] = [
  ["Embed", "The query is embedded by multilingual-e5-large through Pinecone Inference (a hosted API), the same model used to embed the corpus on a Kaggle GPU. If embedding fails, search falls back to keyword (BM25) results."],
  ["Dense retrieval", "A Pinecone serverless index (1024-d, cosine) returns the top 100 passages by approximate nearest-neighbour search."],
  ["Sparse retrieval", "The query is tokenized with a shared tokenizer (identical in TypeScript and Python) and hashed with FNV-1a into a sparse vector. Stored passage vectors hold BM25 term-frequency weights; the query vector carries each term's IDF, so a Pinecone sparse dot product is exactly BM25. It returns the top 100."],
  ["Fusion", "The two lists are merged with Reciprocal Rank Fusion (k = 60). RRF needs no score calibration between cosine and BM25."],
  ["Rescoring", "A second batch query filtered to the candidate ids (pid $in [...]) fetches both a dense and a BM25 score for every candidate in the union, so the ranker always sees complete features."],
  ["Learned ranking", "15 features per candidate go through a LightGBM LambdaMART model exported as JSON and evaluated by a small TypeScript tree walker. No ML runtime runs on Vercel."],
  ["Explain", "Approximate per-feature contributions come from the decision paths (Saabas). The optional LLM explanation only rephrases those facts; ranking never depends on it."],
];

const DECISIONS: [string, string][] = [
  ["Two-stage retrieve-then-rank", "Retrieval maximizes recall cheaply over the whole corpus; the ranker maximizes precision on about 100 to 200 candidates. Retrieval recall is the ranker's ceiling, and it is reported."],
  ["Hybrid retrieval", "Dense search catches paraphrases; BM25 catches exact terms, numbers and rare names."],
  ["Feature parity by construction", "Training features are produced by calling the same Pinecone indexes with the same two-batch procedure as the live API, and shared JSON fixtures check that Python and TypeScript compute identical tokens, features and predictions."],
  ["LightGBM instead of a live cross-encoder", "A cross-encoder is more accurate but needs a GPU per query. LambdaMART on 15 features runs in a few milliseconds on CPU. Both are measured; the gap is the price of a free stack."],
  ["The LLM is decoration, not a dependency", "Ranking is deterministic. Explanations fall back from Groq to Gemini to a template, and search keeps working if every LLM is down."],
  ["Least privilege", "All keys are server-only environment variables (Vercel env, Kaggle Secrets, local .env.local); none reach the browser. Passage text for explanations is fetched by id on the server, never trusted from the client."],
];

const LIMITS = [
  "The corpus is a 120k-passage subset built around the query set, which is easier than full MS MARCO (8.8M passages). Absolute numbers are not leaderboard-comparable; relative comparisons hold.",
  "No stemming in v1, so BM25 misses morphological variants (\"boil\" vs \"boiling\"). Dense retrieval partly covers this.",
  "Feature contributions are approximate (Saabas path attribution), not exact SHAP values.",
  "Everything runs on free tiers (Pinecone Starter, Vercel Hobby, Upstash, Groq). When a monthly free quota runs out, the API says so instead of failing silently, and a scheduled GitHub Action checks the index health every three days.",
  "Labels are MS MARCO's sparse is_selected flags: many unlabeled passages are also relevant, which understates every method.",
];

export default function HowItWorks() {
  return (
    <div className="space-y-10">
      <header className="space-y-2">
        <h1 className="text-[28px] font-semibold tracking-tight sm:text-[40px]">How it works</h1>
        <p className="max-w-3xl text-muted">A production-style two-stage search stack, built entirely on free tiers, with every stage measured offline and visible per query online.</p>
      </header>

      <section aria-labelledby="arch" className="space-y-3">
        <h2 id="arch" className="text-[20px] font-semibold">Architecture</h2>
        <ArchitectureDiagram />
      </section>

      <section aria-labelledby="steps" className="space-y-3">
        <h2 id="steps" className="text-[20px] font-semibold">What happens to a query</h2>
        <ol className="space-y-3">
          {STEPS.map(([t, d], i) => (
            <li key={t} className="grid grid-cols-[2rem_1fr] gap-3">
              <span className="font-mono text-[20px] text-accent">{i + 1}</span>
              <div>
                <h3 className="font-medium">{t}</h3>
                <p className="text-[14px] text-muted">{d}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="decisions" className="space-y-3">
        <h2 id="decisions" className="text-[20px] font-semibold">Design decisions</h2>
        <dl className="grid gap-4 md:grid-cols-2">
          {DECISIONS.map(([t, d]) => (
            <div key={t} className="rounded-[10px] border border-line bg-surface p-4">
              <dt className="font-medium">{t}</dt>
              <dd className="mt-1 text-[14px] text-muted">{d}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="limits" className="space-y-3">
        <h2 id="limits" className="text-[20px] font-semibold">Limitations</h2>
        <ul className="list-disc space-y-2 pl-5 text-[14px] text-muted">
          {LIMITS.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="repro" className="space-y-2">
        <h2 id="repro" className="text-[20px] font-semibold">Reproduce it</h2>
        <p className="text-[14px] text-muted">
          Every number on the <Link href="/metrics" className="text-accent underline underline-offset-2">Metrics page</Link> comes from the notebooks in{" "}
          <a href={`${GITHUB}`} className="text-accent underline underline-offset-2" rel="noopener noreferrer">
            the repository
          </a>{" "}
          (folder <code className="font-mono">notebooks/</code>), run on free Kaggle hardware.
        </p>
      </section>
    </div>
  );
}
