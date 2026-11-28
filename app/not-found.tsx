import Link from "next/link";

export default function NotFound() {
  return (
    <main id="main" className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-lg font-semibold">We couldn’t find that page</h1>
      <p className="text-fg-muted">Check the address, or start from home.</p>
      <Link href="/" className="font-semibold text-fg-accent hover:underline">Go home</Link>
    </main>
  );
}
