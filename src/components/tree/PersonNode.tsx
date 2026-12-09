"use client";

import { memo } from "react";
import Image from "next/image";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { HelpCircle } from "lucide-react";
import type { PersonFlowData } from "@/lib/graph/layout";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const PersonNode = memo(function PersonNode({
  data,
  selected,
}: NodeProps) {
  const { person, branchColor, isMe, isHighlighted, isDimmed, kinshipBadge } =
    data as PersonFlowData;

  return (
    <div
      className={`group relative flex h-[88px] w-[196px] items-center gap-2.5 rounded-2xl bg-white px-3 py-2.5 shadow-sm transition-all ${
        selected || isHighlighted
          ? "ring-4 ring-teal-500/40 shadow-md scale-[1.03]"
          : "hover:shadow-md"
      } ${person.isPlaceholder ? "border-dashed opacity-90" : ""} ${
        isDimmed ? "opacity-30 grayscale-[40%]" : ""
      }`}
      style={{
        borderWidth: "2.5px",
        borderColor: branchColor,
      }}
    >
      {/* Parent -> child incoming handle */}
      <Handle
        id="top"
        type="target"
        position={Position.Top}
        className="!h-1.5 !w-1.5 !border-0 !opacity-0"
      />
      {/* Left/Right marriage bar handles */}
      <Handle
        id="left"
        type="source"
        position={Position.Left}
        className="!h-1.5 !w-1.5 !border-0 !opacity-0"
      />
      <Handle
        id="right"
        type="source"
        position={Position.Right}
        className="!h-1.5 !w-1.5 !border-0 !opacity-0"
      />

      {isMe && (
        <span className="absolute -top-2.5 left-3 rounded-full bg-teal-700 px-2 py-0.5 text-[10px] font-bold tracking-wide text-white shadow">
          YOU
        </span>
      )}

      {!isMe && kinshipBadge && (
        <span
          className="absolute -top-2.5 right-2 max-w-[184px] truncate rounded-full px-2 py-0.5 text-[10px] font-semibold text-white shadow"
          style={{ backgroundColor: branchColor }}
          title={kinshipBadge}
        >
          {kinshipBadge}
        </span>
      )}

      {person.photoUrl ? (
        <Image
          src={person.photoUrl}
          alt={person.displayName}
          width={44}
          height={44}
          unoptimized
          className="h-11 w-11 shrink-0 rounded-full object-cover ring-2 ring-slate-100"
        />
      ) : person.isPlaceholder ? (
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-dashed border-amber-400 bg-amber-50 text-amber-700">
          <HelpCircle className="h-5 w-5" />
        </div>
      ) : (
        <div
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white shadow-inner"
          style={{ backgroundColor: branchColor }}
        >
          {initials(person.displayName)}
        </div>
      )}

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold leading-tight text-slate-900">
          {person.displayName}
        </p>
        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500">
          {person.isPlaceholder ? (
            <span className="rounded bg-amber-100 px-1.5 py-0.2 text-[10px] font-medium text-amber-800">
              Empty leaf · click to name
            </span>
          ) : person.birthYear ? (
            <span>b. {person.birthYear}</span>
          ) : (
            <span>Year unknown</span>
          )}
        </div>
      </div>

      {/* Solo-parent -> union outgoing handle */}
      <Handle
        id="bottom"
        type="source"
        position={Position.Bottom}
        className="!h-1.5 !w-1.5 !border-0 !opacity-0"
      />
    </div>
  );
});
