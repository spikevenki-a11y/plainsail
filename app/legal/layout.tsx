import Link from "next/link";
export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <main id="main" className="mx-auto w-full max-w-[720px] px-4 py-10 sm:px-6">
      <Link href="/" className="text-sm text-fg-accent hover:underline">← Back to the app</Link>
      <p className="mt-4 rounded-sm bg-warning-subtle px-3 py-2 text-sm text-fg-warning">Draft. Have a lawyer review this before launch, and fill in the bracketed parts.</p>
      <article className="mt-6 flex flex-col gap-4 text-md [&_h1]:text-xl [&_h1]:font-semibold [&_h2]:mt-4 [&_h2]:text-lg [&_h2]:font-semibold [&_ul]:list-disc [&_ul]:pl-6">{children}</article>
    </main>
  );
}
