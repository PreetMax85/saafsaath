import Link from "next/link";
import { PageHead } from "@/components/page-head";
export default function NotFound() {
  return <><PageHead title="We can't find that">It may have been removed, or the link is wrong.</PageHead><div className="mx-auto max-w-2xl px-4 py-6"><Link href="/" className="btn btn-go">Back to the map</Link></div></>;
}
