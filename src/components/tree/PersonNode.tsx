"use client";

import { memo } from "react";
import Image from "next/image";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { HelpCircle } from "lucide-react";
import type { PersonFlowData } from "@/lib/graph/layout";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const PersonNode = memo(function PersonNode({
  data,
  selected,
}: NodeProps) {
  const {
    person,
    resolvedName,
    isUnnamed,
    branchColor,
    lineageSide,
    isMe,
    isHighlighted,
    isDimmed,
    kinshipBadge,
    duplicateHint,
  } = data as PersonFlowData;
  const displayTitle = resolvedName || person.displayName || "Unnamed Relative";
  const showDashed = Boolean(person.isPlaceholder || isUnnamed);
  const cardBgClass =
    lineageSide === "paternal"
      ? "bg-[#EFF6FF]"
      : lineageSide === "maternal"
        ? "bg-[#FFF1F2]"
        : "bg-white";

  return (
    <div
      className={`group relative flex h-[88px] w-[196px] items-center gap-2.5 rounded-2xl ${cardBgClass} px-3 py-2.5 shadow-sm transition-all ${
        selected || isHighlighted
          ? "ring-4 ring-teal-500/40 shadow-md scale-[1.03]"
          : "hover:shadow-md"
      } ${showDashed ? "border-dashed opacity-95" : ""} ${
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
          alt={displayTitle}
          width={44}
          height={44}
          unoptimized
          className="h-11 w-11 shrink-0 rounded-full object-cover ring-2 ring-slate-100"
        />
      ) : showDashed ? (
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-dashed border-amber-400 bg-amber-50 text-amber-700">
          <HelpCircle className="h-5 w-5" />
        </div>
      ) : (
        <div
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white shadow-inner"
          style={{ backgroundColor: branchColor }}
        >
          {initials(displayTitle)}
        </div>
      )}

      <div className="min-w-0 flex-1">
        <p
          className={`${
            showDashed
              ? "line-clamp-2 text-[13px] leading-snug"
              : "truncate text-sm leading-tight"
          } font-semibold text-slate-900`}
          title={displayTitle}
        >
          {displayTitle}
        </p>
        {duplicateHint && (
          <p
            className="truncate text-[10px] font-medium text-teal-800"
            title={duplicateHint}
          >
            {duplicateHint}
          </p>
        )}
        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500">
          {showDashed ? (
            <span className="truncate rounded bg-amber-100 px-1.5 py-0.2 text-[10px] font-medium text-amber-800">
              {isUnnamed ? "Blank · click to edit" : "Empty · click to name"}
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

      {lineageSide === "paternal" && (
        <span className="absolute -bottom-2 right-3 rounded-full bg-blue-700 px-1.5 py-0.2 text-[9px] font-semibold text-white shadow-2xs">
          Dad&apos;s side
        </span>
      )}
      {lineageSide === "maternal" && (
        <span className="absolute -bottom-2 right-3 rounded-full bg-rose-700 px-1.5 py-0.2 text-[9px] font-semibold text-white shadow-2xs">
          Mom&apos;s side
        </span>
      )}
    </div>
  );
});
