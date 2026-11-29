import { CopyButton } from "../copy-button";

export function CodeBlock({
  code,
  title,
  language,
}: {
  code: string;
  title?: string;
  language?: string;
}) {
  return (
    <div className="my-4 overflow-hidden rounded-lg border bg-night">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-3 py-2">
        <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-white/45">
          {title ?? language ?? "code"}
        </span>
        <CopyButton
          value={code}
          size="sm"
          variant="ghost"
          className="text-white/60 hover:bg-white/10 hover:text-white"
        />
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-[11px] leading-relaxed text-white">
        <code>{code}</code>
      </pre>
    </div>
  );
}
