"use client";

import Chip from "@/components/ui/Chip";

export default function ChipGroup({
  label,
  options,
  selected,
  onChange,
  labels,
}: {
  label: string;
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
  // Optional display-label override per option value — lets `options` stay
  // the raw stored value (e.g. "live_music") while the chip shows something
  // readable ("Live Music").
  labels?: Record<string, string>;
}) {
  function toggle(opt: string) {
    onChange(
      selected.includes(opt)
        ? selected.filter((s) => s !== opt)
        : [...selected, opt]
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-muted font-semibold uppercase tracking-wider">{label}</p>
      <div className="flex flex-wrap gap-2">
        {options.map((opt) => (
          <Chip key={opt} active={selected.includes(opt)} onClick={() => toggle(opt)}>
            {labels?.[opt] ?? opt}
          </Chip>
        ))}
      </div>
    </div>
  );
}
