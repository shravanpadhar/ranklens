import type { Metadata } from "next";
import { Suspense } from "react";
import { CompareColumns } from "@/components/CompareColumns";

export const metadata: Metadata = { title: "Compare modes" };

export default function ComparePage() {
  return (
    <Suspense>
      <CompareColumns />
    </Suspense>
  );
}
