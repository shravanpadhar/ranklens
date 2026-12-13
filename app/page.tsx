import { Suspense } from "react";
import { SearchApp } from "@/components/SearchApp";
import { SkeletonResults } from "@/components/states";

export default function Home() {
  return (
    <Suspense fallback={<SkeletonResults n={3} />}>
      <SearchApp />
    </Suspense>
  );
}
