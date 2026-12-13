import Link from "next/link";

export default function NotFound() {
  return (
    <div className="space-y-4">
      <h1 className="text-[28px] font-semibold">Page not found.</h1>
      <p className="text-muted">
        Try the <Link href="/" className="text-accent underline underline-offset-2">search page</Link> instead.
      </p>
    </div>
  );
}
