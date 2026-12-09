"use client";

import { memo } from "react";
import type { NodeProps } from "@xyflow/react";
import type { GenerationFlowData } from "@/lib/graph/layout";

export const GenerationNode = memo(function GenerationNode({ data }: NodeProps) {
  const { label, sublabel, isMeLevel } = data as GenerationFlowData;

  return (
    <div
      className={`pointer-events-none flex w-[116px] flex-col rounded-xl border px-2.5 py-1.5 shadow-2xs ${
        isMeLevel
          ? "border-teal-300 bg-teal-50/90 text-teal-900"
          : "border-slate-200/80 bg-white/85 text-slate-600"
      }`}
    >
      <span className="text-[11px] font-bold uppercase tracking-wider">
        {label}
      </span>
      {sublabel && (
        <span className="text-[10px] font-medium opacity-80">{sublabel}</span>
      )}
    </div>
  );
});
