"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import type { UnionFlowData } from "@/lib/graph/layout";

export const UnionNode = memo(function UnionNode({ data }: NodeProps) {
  const { union, branchColor } = data as UnionFlowData;

  return (
    <div
      className="flex h-[18px] w-[18px] items-center justify-center rounded-full border-2 bg-white shadow-xs"
      style={{ borderColor: branchColor }}
      title={
        union.startYear
          ? `${union.unionType} (${union.startYear})`
          : union.unionType
      }
    >
      <Handle
        id="top"
        type="target"
        position={Position.Top}
        className="!h-1.5 !w-1.5 !border-0 !opacity-0"
      />
      <Handle
        id="left"
        type="target"
        position={Position.Left}
        className="!h-1.5 !w-1.5 !border-0 !opacity-0"
      />
      <Handle
        id="right"
        type="target"
        position={Position.Right}
        className="!h-1.5 !w-1.5 !border-0 !opacity-0"
      />
      <div
        className="h-2 w-2 rounded-full"
        style={{ backgroundColor: branchColor }}
      />
      <Handle
        id="bottom"
        type="source"
        position={Position.Bottom}
        className="!h-1.5 !w-1.5 !border-0 !opacity-0"
      />
    </div>
  );
});
