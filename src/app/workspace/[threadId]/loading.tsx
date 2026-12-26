export default function WorkspaceBatchLoading() {
  return (
    <div
      className="min-h-screen bg-cream text-ink"
      role="status"
      aria-live="polite"
      aria-label="Memuat hasil pengecekan toko"
    >
      <div className="h-16 border-b border-border-soft bg-cream" />
      <main className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6">
        <div className="grid gap-6 border-b border-border-soft pb-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            <div className="h-4 w-40 rounded-lg bg-cream-soft motion-safe:animate-pulse" />
            <div className="h-14 w-80 max-w-full rounded-2xl bg-cream-soft motion-safe:animate-pulse" />
            <div className="grid grid-cols-3 gap-4 pt-2">
              <div className="h-12 rounded-xl bg-cream-soft motion-safe:animate-pulse" />
              <div className="h-12 rounded-xl bg-cream-soft motion-safe:animate-pulse" />
              <div className="h-12 rounded-xl bg-cream-soft motion-safe:animate-pulse" />
            </div>
          </div>
          <div className="h-40 rounded-3xl bg-cream-soft motion-safe:animate-pulse lg:col-span-4" />
        </div>

        <div className="h-24 rounded-3xl bg-cream-soft motion-safe:animate-pulse" />

        <div className="grid gap-4 md:grid-cols-3">
          <div className="h-36 rounded-2xl bg-cream-soft motion-safe:animate-pulse" />
          <div className="h-36 rounded-2xl bg-cream-soft motion-safe:animate-pulse" />
          <div className="h-36 rounded-2xl bg-cream-soft motion-safe:animate-pulse" />
        </div>

        <div className="space-y-3">
          <div className="h-12 w-full rounded-2xl bg-cream-soft motion-safe:animate-pulse" />
          <div className="h-16 w-full rounded-2xl bg-cream-soft motion-safe:animate-pulse" />
          <div className="h-16 w-full rounded-2xl bg-cream-soft motion-safe:animate-pulse" />
        </div>
      </main>
    </div>
  );
}
