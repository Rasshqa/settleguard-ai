export default function WorkspaceEntryLoading() {
  return (
    <div
      className="min-h-screen bg-cream text-ink"
      role="status"
      aria-live="polite"
      aria-label="Memuat halaman unggah laporan"
    >
      <div className="h-16 border-b border-border-soft bg-cream" />
      <main className="mx-auto max-w-5xl space-y-8 px-4 py-10 sm:px-6">
        <div className="space-y-3">
          <div className="h-9 w-72 max-w-full rounded-xl bg-cream-soft motion-safe:animate-pulse" />
          <div className="h-5 w-96 max-w-full rounded-lg bg-cream-soft motion-safe:animate-pulse" />
        </div>
        <div className="grid gap-4 border-y border-border-soft py-5 sm:grid-cols-3">
          <div className="h-10 rounded-xl bg-cream-soft motion-safe:animate-pulse" />
          <div className="h-10 rounded-xl bg-cream-soft motion-safe:animate-pulse" />
          <div className="h-10 rounded-xl bg-cream-soft motion-safe:animate-pulse" />
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="h-44 rounded-3xl bg-cream-soft motion-safe:animate-pulse" />
          <div className="h-44 rounded-3xl bg-cream-soft motion-safe:animate-pulse" />
        </div>
        <div className="h-72 rounded-3xl bg-cream-soft motion-safe:animate-pulse" />
      </main>
    </div>
  );
}
