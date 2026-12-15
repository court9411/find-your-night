import Link from "next/link";
import Tag from "@/components/ui/Tag";
import { ACTIVITY_OPTION_LABELS, BUDGET_OPTIONS } from "@/lib/preferenceOptions";

interface Props {
  vibePrefs: string[];
  musicPrefs: string[];
  priceLevels: number[];
  activityInterests?: string[];
}

export default function TasteSummaryCard({ vibePrefs, musicPrefs, priceLevels, activityInterests = [] }: Props) {
  const budgetLabels = BUDGET_OPTIONS.filter((o) => priceLevels.includes(o.value)).map((o) => o.label);
  const activities = activityInterests.map((a) => ACTIVITY_OPTION_LABELS[a] ?? a);
  const groups = [
    { label: "Vibe", items: vibePrefs },
    { label: "Music", items: musicPrefs },
    { label: "Into", items: activities },
    { label: "Budget", items: budgetLabels },
  ].filter((g) => g.items.length > 0);

  return (
    <section className="rounded-card bg-surface border border-line p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-card-title text-foreground">Your taste</h2>
        <Link
          href="/profile/edit"
          className="-my-3 py-3 shrink-0 text-meta font-semibold text-foreground underline underline-offset-4 active:opacity-70"
        >
          {groups.length ? "Edit" : "Set it up"}
        </Link>
      </div>

      {groups.length === 0 ? (
        <p className="mt-1 text-meta text-muted">Tell us your vibe, music and budget to get sharper picks.</p>
      ) : (
        <dl className="mt-2 flex flex-col gap-2">
          {groups.map((g) => (
            <div key={g.label} className="flex items-start gap-3">
              <dt className="w-14 shrink-0 pt-0.5 text-meta text-muted">{g.label}</dt>
              <dd className="flex flex-wrap gap-1.5">
                {g.items.map((item) => (
                  <Tag key={item} className="text-foreground">
                    {item}
                  </Tag>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
