import Link from "next/link";
export default function NotFound() {
  return <div className="mx-auto max-w-md px-4 py-16"><h1>We can&apos;t find that</h1><p className="my-4">It may have been removed, or the link is wrong.</p><Link href="/" className="btn btn-go">Back to the map</Link></div>;
}
