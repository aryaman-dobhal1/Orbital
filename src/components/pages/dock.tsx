"use client";

import { useState } from "react";
import { ChevronDown, ExternalLink } from "lucide-react";
import { cn } from "@/lib/cn";

/** The docked panel every globe page uses: a title, one line of context, then the page's tools. */
export function Dock({ title, lead, children, side = "left", wide = false, className }: { title: string; lead?: React.ReactNode; children: React.ReactNode; side?: "left" | "right"; wide?: boolean; className?: string }) {
  const [open, setOpen] = useState(true);
  return (
    <aside
      data-occlude="bottom"
      className={cn(
        "panel pointer-events-auto fixed z-20 flex flex-col",
        "inset-x-2 bottom-[calc(var(--tb,8rem)+0.5rem)] max-h-[44vh] sm:inset-x-auto sm:bottom-auto sm:top-[4.25rem] sm:max-h-[calc(100vh-var(--tb,9.75rem)-5rem)]",
        side === "left" ? "sm:left-3" : "sm:right-3",
        wide ? "sm:w-[26rem]" : "sm:w-[21rem]",
        className,
      )}
      aria-label={title}
    >
      <header className="flex items-start justify-between gap-3 px-4 pb-2.5 pt-3.5">
        <div className="min-w-0">
          <h1 className="display text-[18px] leading-tight text-white">{title}</h1>
          {lead && open && <p className="mt-1 text-[12.5px] leading-relaxed text-silver">{lead}</p>}
        </div>
        <button type="button" className="btn btn-sm btn-ghost shrink-0" aria-expanded={open} aria-label={open ? "Collapse panel" : "Expand panel"} onClick={() => setOpen((v) => !v)}>
          <ChevronDown size={14} className={cn("transition-transform", open && "rotate-180")} />
        </button>
      </header>
      {open && <div className="min-h-0 flex-1 overflow-y-auto pb-2 scroll-thin">{children}</div>}
    </aside>
  );
}

/** A titled block inside a Dock. */
export function Block({ title, aside, children, className }: { title?: string; aside?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("border-t border-line px-4 py-3", className)}>
      {(title || aside) && (
        <div className="mb-2 flex items-center justify-between gap-2">
          {title && <h2 className="text-[12.5px] font-medium text-white/85">{title}</h2>}
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

/** Small print: what a number means, where it comes from, what it can't tell you. */
export function Note({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("text-[11.5px] leading-relaxed text-dim", className)}>{children}</p>;
}

export function Source({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[12px] text-blue hover:text-white">
      {children} <ExternalLink size={11} />
    </a>
  );
}

/** A big figure with its label underneath. */
export function Figure({ value, label, tone = "text-white", small = false }: { value: React.ReactNode; label: React.ReactNode; tone?: string; small?: boolean }) {
  return (
    <div>
      <div className={cn("num font-[350] leading-none", small ? "text-[17px]" : "text-[24px]", tone)}>{value}</div>
      <div className="mt-1 text-[11.5px] leading-snug text-dim">{label}</div>
    </div>
  );
}

/**
 * Reading pages (database, launches, about): a document over the dimmed globe. Scrolls on its own,
 * leaves the top bar visible.
 */
export function Sheet({ children, className, aside }: { children: React.ReactNode; className?: string; aside?: boolean }) {
  return (
    <div className={cn("pointer-events-auto absolute inset-0 top-14 overflow-y-auto scroll-thin transition-[padding] duration-300", aside && "lg:pr-[28rem]")}>
      <div className={cn("mx-auto w-full max-w-[1120px] px-4 pb-24 pt-8 sm:px-8", className)}>{children}</div>
    </div>
  );
}

export function PageHead({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <header className="mb-8 max-w-[44rem]">
      <h1 className="display text-[2.1rem] font-[300] leading-[1.1] text-white sm:text-[2.6rem]" style={{ fontStretch: "122%" }}>
        {title}
      </h1>
      {children && <div className="mt-3 text-[15px] leading-relaxed text-silver">{children}</div>}
    </header>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange, label }: { value: T; options: readonly { k: T; label: string }[]; onChange: (k: T) => void; label: string }) {
  return (
    <div className="inline-flex flex-wrap rounded-full bg-white/[0.04] p-0.5" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.k)} type="button" className={cn("rounded-full px-2.5 py-1 text-[12px] transition-colors", value === o.k ? "bg-white/12 text-white" : "text-silver hover:text-white")} aria-pressed={value === o.k} onClick={() => onChange(o.k)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
