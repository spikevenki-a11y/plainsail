import { Suspense } from "react";
import Link from "next/link";
import { Lock, SearchX } from "lucide-react";
import * as data from "@/lib/data";
import { requireMember } from "@/lib/session";
import { ItemDetailView } from "@/components/app/item-detail";
import { EmptyState } from "@/components/ui/display";
import { buttonStyles } from "@/components/ui/button";
import { PageSkeleton } from "@/components/app/skeletons";

type Props = { params: Promise<{ itemKey: string }> };
export default function Page(props: Props) {
  return <main id="main" className="min-h-0 flex-1 overflow-y-auto"><Suspense fallback={<PageSkeleton />}><Item {...props} /></Suspense></main>;
}
async function Item({ params }: Props) {
  const [{ itemKey }, { user }] = await Promise.all([params, requireMember()]);
  const d = await data.getItemDetail(user.id, decodeURIComponent(itemKey));
  if (d === "not_found")
    return <EmptyState icon={<SearchX />} title={`${itemKey.toUpperCase()} doesn't exist`} body="It may have been deleted, or the key is mistyped." action={<Link href="/" className={buttonStyles({ variant: "primary" })}>Go home</Link>} />;
  if (d === "forbidden") return <EmptyState icon={<Lock />} title="You don't have access to this item" body="It's in a project you're not a member of. Ask a project admin to add you." />;
  return <ItemDetailView detail={d} variant="page" />;
}
