import { ReactNode } from "react";

interface TagProps {
  children: ReactNode;
  icon?: ReactNode;
  className?: string;
}

/**
 * Static, non-interactive detail label on cards/rows — cover, age, music,
 * vibe ("$10 cover", "21+", "Hip-hop"). For anything tappable use Chip.
 */
export default function Tag({ children, icon, className = "" }: TagProps) {
  return (
    <span
      className={`inline-flex items-center gap-1 h-6 px-2 rounded-tag bg-surface-2 border border-line text-[12px] font-medium text-muted whitespace-nowrap ${className}`}
    >
      {icon}
      {children}
    </span>
  );
}
