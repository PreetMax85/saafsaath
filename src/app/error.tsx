"use client";
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <div className="mx-auto max-w-md px-4 py-16"><h1>Something broke</h1><p className="my-4">It&apos;s our fault, not yours. Try again, and if it keeps happening come back in a few minutes.</p><button type="button" className="btn btn-go" onClick={reset}>Try again</button></div>;
}
