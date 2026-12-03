import type { ReactNode } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { GLOSSARY, type GlossaryKey } from "@/lib/glossary";
import { cn } from "@/lib/utils";

/** A word with a dotted underline that explains itself on hover or tap. */
export function Term({ k, children, className }: { k: GlossaryKey; children?: ReactNode; className?: string }) {
  return (
    <Tooltip delayDuration={150}>
      <TooltipTrigger asChild>
        <span
          tabIndex={0}
          className={cn("cursor-help underline decoration-muted-foreground/50 decoration-dotted underline-offset-4 outline-hidden focus-visible:decoration-primary", className)}
        >
          {children ?? k}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-64 text-xs leading-relaxed normal-case tracking-normal">{GLOSSARY[k]}</TooltipContent>
    </Tooltip>
  );
}
