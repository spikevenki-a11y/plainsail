import Link from "next/link";
import { SearchX } from "lucide-react";
import { EmptyState } from "@/components/ui/display";
import { buttonStyles } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main id="main" className="flex flex-1 items-center justify-center">
      <EmptyState icon={<SearchX />} title="We couldn’t find that page" body="The project or item may have been renamed or deleted, or the link has a typo."
        action={<Link href="/projects" className={buttonStyles({ variant: "primary" })}>See all projects</Link>} />
    </main>
  );
}
