/**
 * Loading state for the top rail ("Happening tonight"): a section-header bar
 * plus cards with the same shape as HappeningCard (image, title, two meta
 * lines, tags), pulsing. Replaces the old plain dark boxes, which read as
 * broken black cards rather than "loading".
 */
export default function HappeningSkeleton({ cards = 2 }: { cards?: number }) {
  return (
    <section aria-busy aria-label="Loading tonight's events" className="flex flex-col gap-3">
      <div className="mx-gutter h-5 w-44 rounded-full bg-surface animate-pulse" />
      <div className="flex gap-3 overflow-hidden px-gutter pb-1" aria-hidden>
        {Array.from({ length: cards }, (_, i) => (
          <div key={i} className="flex-none w-56 rounded-card bg-surface border border-line overflow-hidden">
            <div className="w-full h-36 bg-surface-2 animate-pulse" />
            <div className="p-3 flex flex-col gap-2">
              <div className="h-4 w-4/5 rounded bg-surface-2 animate-pulse" />
              <div className="h-3 w-3/5 rounded bg-surface-2 animate-pulse" />
              <div className="h-3 w-2/5 rounded bg-surface-2 animate-pulse" />
              <div className="mt-1 flex gap-1.5">
                <div className="h-[22px] w-12 rounded-full bg-surface-2 animate-pulse" />
                <div className="h-[22px] w-16 rounded-full bg-surface-2 animate-pulse" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
