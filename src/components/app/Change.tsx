import { cn } from "@/lib/utils";
import { fmtPct, fmtSigned } from "@/lib/portfolio";

export function Change({ d, dp, className }: { d?: number; dp: number; className?: string }) {
  const up = dp >= 0;
  return (
    <span className={cn("tabular font-medium", up ? "text-gain" : "text-loss", className)}>
      {d !== undefined && <>{fmtSigned(d)} </>}({fmtPct(dp)})
    </span>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      role="status"
      aria-label="Loading"
      className={cn("inline-block h-4 w-4 animate-spin rounded-full border-2 border-primary/30 border-t-primary", className)}
    />
  );
}
