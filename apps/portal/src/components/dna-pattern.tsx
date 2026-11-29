import { useId } from "react";
import { cn } from "../lib/utils";

const rows = [
  "ATGCATTATCTGCTCTTCGCGTTGAAGAAGTATGGATT",
  "ATGTTCATTATCTATGCTATGCAAGAAATCTTAGACATGTCAT",
  "ATCGTCGTCTGAGTTCATCAAGGAACCCTGTCTCATCTGT",
  "AATGTGACATCACTTCGCGTTGAAGAAGTATG",
];

export function DnaPattern({
  tone = "light",
  className,
}: {
  tone?: "light" | "dark";
  className?: string;
}) {
  const rawId = useId();
  const id = rawId.replace(/:/g, "");

  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className={cn("pointer-events-none absolute inset-0 h-full w-full select-none", className)}
    >
      <defs>
        <pattern id={id} width="560" height="88" patternUnits="userSpaceOnUse">
          {rows.map((row, index) => (
            <text
              key={row}
              x={index % 2 === 0 ? 0 : -22}
              y={index * 22 + 14}
              fill={tone === "dark" ? "#f8f8f6" : "#8a8984"}
              fontFamily="'Geist Mono Variable', 'Geist Mono', monospace"
              fontSize="10"
              letterSpacing="5"
            >
              {row}
            </text>
          ))}
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}
