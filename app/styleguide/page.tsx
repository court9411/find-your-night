"use client";

// TEMPORARY — redesign Task 2 eyeball page. Delete before the redesign ships.
// Not linked from anywhere; open /styleguide directly.

import { useState } from "react";
import { Music, Ticket } from "lucide-react";
import Chip from "@/components/ui/Chip";
import CrowdPill from "@/components/ui/CrowdPill";
import SectionHeader from "@/components/ui/SectionHeader";
import Tag from "@/components/ui/Tag";
import { SaveButtonView } from "@/components/SaveButton";

const SWATCHES: { name: string; token: string; hex: string }[] = [
  { name: "bg", token: "--bg", hex: "#09090F" },
  { name: "surface", token: "--surface", hex: "#14141D" },
  { name: "surface-2", token: "--surface-2", hex: "#1C1C28" },
  { name: "border", token: "--border", hex: "#262633" },
  { name: "text", token: "--text", hex: "#FFFFFF" },
  { name: "secondary", token: "--text-secondary", hex: "#B9B9C7" },
  { name: "green", token: "--green", hex: "#2EE66B" },
  { name: "pink", token: "--pink", hex: "#FF4FD8" },
  { name: "packed", token: "--crowd-packed", hex: "#FF3B57" },
  { name: "busy", token: "--crowd-busy", hex: "#FF9F1C" },
  { name: "filling up", token: "--crowd-filling", hex: "#2EE66B" },
  { name: "empty", token: "--crowd-empty", hex: "#8A8A9A" },
];

const TIME_CHIPS = ["Now", "Tonight", "Weekend"];

function Block({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <p className="px-gutter text-[11px] font-semibold uppercase tracking-[0.15em] text-muted">{label}</p>
      {children}
    </section>
  );
}

export default function StyleguidePage() {
  const [time, setTime] = useState("Tonight");
  const [saved, setSaved] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  function toggleSave() {
    setSaved((s) => {
      if (!s) {
        setJustSaved(true);
        setTimeout(() => setJustSaved(false), 1200);
      }
      return !s;
    });
  }

  return (
    <main className="flex flex-col gap-8 py-10 pb-24 max-w-md mx-auto">
      <div className="px-gutter">
        <p className="text-meta text-muted">Temporary · redesign Task 2</p>
        <h1 className="text-title">
          Tonight in <span className="font-script text-neon-pink font-normal">Cincinnati</span>
        </h1>
      </div>

      <Block label="Type scale">
        <div className="px-gutter flex flex-col gap-2">
          <p className="text-title">Page title 31/850</p>
          <p className="text-section">Section heading 19</p>
          <p className="text-card-title">Card title 15</p>
          <p className="text-meta text-muted">Meta 12.5 · OTR · 0.4 mi · Open till 2 AM</p>
          <p className="text-[15px]">Body copy at 15px — readable on dark, outdoors brightness.</p>
        </div>
      </Block>

      <Block label="Colors">
        <div className="px-gutter grid grid-cols-3 gap-2">
          {SWATCHES.map((s) => (
            <div key={s.name} className="rounded-thumb border border-line overflow-hidden">
              <div className="h-12" style={{ background: `rgb(var(${s.token}))` }} />
              <div className="p-2">
                <p className="text-[12px] font-semibold">{s.name}</p>
                <p className="text-[11px] text-muted">{s.hex}</p>
              </div>
            </div>
          ))}
        </div>
      </Block>

      <Block label="Chip">
        <div className="px-gutter flex flex-wrap gap-2">
          {TIME_CHIPS.map((c) => (
            <Chip key={c} active={time === c} onClick={() => setTime(c)}>
              {c}
            </Chip>
          ))}
        </div>
      </Block>

      <Block label="CrowdPill">
        <div className="px-gutter flex flex-wrap gap-2">
          <CrowdPill level="packed" minutesAgo={8} />
          <CrowdPill level="busy" minutesAgo={23} />
          <CrowdPill level="filling_up" minutesAgo={64} />
          <CrowdPill level="empty" minutesAgo={0} />
          <CrowdPill level="busy" />
          <CrowdPill level="packed" minutesAgo={140} />
          <CrowdPill level={null} />
        </div>
        <p className="px-gutter text-meta text-muted">
          Last two: a 140-minute-old report and no report — both say &ldquo;No recent reports&rdquo;.
        </p>
        <div className="mx-gutter relative h-40 rounded-card overflow-hidden bg-gradient-to-br from-[#3b1d5e] via-[#7a2457] to-[#e0684b]">
          <CrowdPill level="packed" minutesAgo={8} overlay className="absolute top-2.5 left-2.5" />
          <p className="absolute bottom-3 left-3 text-card-title">Overlay variant, on a flyer</p>
        </div>
      </Block>

      <Block label="SectionHeader">
        <SectionHeader title="The Lineup" seeMoreHref="/styleguide" />
        <SectionHeader title="Eat & drink first" />
      </Block>

      <Block label="Tag">
        <div className="px-gutter flex flex-wrap gap-2">
          <Tag icon={<Ticket size={12} aria-hidden />}>$10 cover</Tag>
          <Tag>21+</Tag>
          <Tag icon={<Music size={12} aria-hidden />}>Hip-hop</Tag>
          <Tag>Free</Tag>
        </div>
      </Block>

      <Block label="SaveButton (tap it)">
        <div className="px-gutter flex items-center gap-4">
          <SaveButtonView
            saved={saved}
            loading={false}
            justSaved={justSaved}
            showAuthModal={false}
            toggle={toggleSave}
            handleAuthed={() => {}}
            closeAuthModal={() => {}}
          />
          <span className="text-meta text-muted">{saved ? "Saved — filled pink" : "Not saved — outline"}</span>
        </div>
      </Block>

      <Block label="Together: a row">
        <div className="mx-gutter flex gap-3 p-3 rounded-card bg-surface border border-line">
          <div className="w-16 h-[76px] rounded-thumb shrink-0 bg-gradient-to-br from-[#1e3a8a] to-[#9d174d]" />
          <div className="flex-1 min-w-0 flex flex-col gap-1">
            <p className="text-card-title truncate">R&amp;B Night (sample)</p>
            <p className="text-meta text-muted">Tonight 10 PM–2 AM · OTR · 2.1 mi</p>
            <div className="flex flex-wrap gap-1.5 mt-0.5">
              <Tag>$10 cover</Tag>
              <Tag>21+</Tag>
              <Tag>R&amp;B</Tag>
            </div>
          </div>
          <SaveButtonView
            saved={saved}
            loading={false}
            justSaved={false}
            showAuthModal={false}
            toggle={toggleSave}
            handleAuthed={() => {}}
            closeAuthModal={() => {}}
          />
        </div>
      </Block>
    </main>
  );
}
