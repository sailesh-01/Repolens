import { Handle, Position, useStore, type NodeProps } from "@xyflow/react";
import { ChevronDown, ChevronRight, FileCode2, Folder, FolderOpen, Unlink } from "lucide-react";

export interface FolderNodePayload extends Record<string, unknown> {
  label: string;
  path: string;
  childCount: number;
  expanded: boolean;
  dimmed?: boolean;
  isIsolated?: boolean;
}

export interface FileNodePayload extends Record<string, unknown> {
  label: string;
  path: string;
  lineCount: number;
  selected: boolean;
  connectionRole: "imports" | "importedBy" | null;
  cited: boolean;
  dimmed?: boolean;
}

export function FolderNode({ data }: NodeProps) {
  const payload = data as FolderNodePayload;
  return (
    <div
      className="rl-node-card"
      style={{
        width: 225,
        height: 48,
        background: "#12161F",
        border: `1px solid ${payload.isIsolated ? "#2A3447" : "#1E2533"}`,
        borderStyle: payload.isIsolated ? "dashed" : "solid",
        borderRadius: 4,
        padding: "8px 12px",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 10,
        cursor: "pointer",
        color: "#F8FAFC",
        opacity: payload.dimmed ? 0.25 : 1,
      }}
    >
      <Handle type="target" position={Position.Left} style={{ opacity: 0 }} />
      <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
        {payload.isIsolated ? (
          <Unlink size={14} color="#64748B" />
        ) : (
          <Folder size={15} color="#94A3B8" />
        )}
        <span
          style={{
            fontFamily: "var(--font-mono)",
            fontSize: 12,
            fontWeight: 500,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {payload.isIsolated ? payload.label : `${payload.label}/`}
        </span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
        <span
          className="tabular-nums"
          style={{
            fontFamily: "var(--font-mono)",
            fontSize: 11,
            color: "#64748B",
            background: "#0B0E14",
            border: "1px solid #1E2533",
            borderRadius: 4,
            padding: "1px 6px",
          }}
        >
          {payload.childCount}
        </span>
        <ChevronRight size={14} color="#94A3B8" />
      </div>
      <Handle type="source" position={Position.Right} style={{ opacity: 0 }} />
    </div>
  );
}

export function FolderBoxNode({ data }: NodeProps) {
  const payload = data as FolderNodePayload;
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        background: "rgba(18, 22, 31, 0.55)",
        border: `1px ${payload.isIsolated ? "dashed" : "solid"} #2A3447`,
        borderRadius: 4,
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          height: 30,
          padding: "0 10px",
          borderBottom: "1px solid #2A3447",
          background: "#161B26",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          cursor: "pointer",
          pointerEvents: "auto",
          borderTopLeftRadius: 4,
          borderTopRightRadius: 4,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
          {payload.isIsolated ? (
            <Unlink size={13} color="#94A3B8" />
          ) : (
            <FolderOpen size={14} color="#38BDF8" />
          )}
          <span
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: 12.5,
              fontWeight: 600,
              color: "#F8FAFC",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {payload.isIsolated ? payload.label : `${payload.label}/`}
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
          <span
            className="tabular-nums"
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: 10.5,
              color: "#64748B",
            }}
          >
            {payload.childCount}
          </span>
          <ChevronDown size={13} color="#94A3B8" />
        </div>
      </div>
    </div>
  );
}

export function FileNode({ data }: NodeProps) {
  const payload = data as FileNodePayload;
  const zoom = useStore((s) => s.transform[2]);
  const showLineCount = zoom >= 0.72;
  const borderColor = payload.selected
    ? "#38BDF8"
    : payload.connectionRole === "imports"
      ? "#38BDF8"
      : payload.connectionRole === "importedBy"
        ? "#34D399"
        : payload.cited
          ? "#D4A359"
          : "#1E2533";

  const background = payload.selected
    ? "#182232"
    : payload.connectionRole === "imports"
      ? "#131D2B"
      : payload.connectionRole === "importedBy"
        ? "#11221D"
        : "#12161F";

  const iconColor = payload.selected
    ? "#38BDF8"
    : payload.connectionRole === "imports"
      ? "#38BDF8"
      : payload.connectionRole === "importedBy"
        ? "#34D399"
        : payload.cited
          ? "#D4A359"
          : "#94A3B8";

  return (
    <div
      className="rl-node-card"
      style={{
        width: 240,
        height: 62,
        background,
        border: `1px solid ${borderColor}`,
        borderRadius: 4,
        padding: "8px 12px",
        cursor: "pointer",
        color: "#F8FAFC",
        opacity: payload.dimmed ? 0.22 : 1,
      }}
    >
      <Handle
        type="target"
        position={Position.Left}
        style={{ background: "#334155", border: "none", width: 6, height: 6 }}
      />
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
          <FileCode2 size={14} color={iconColor} style={{ flexShrink: 0 }} />
          <span
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: 14.5,
              fontWeight: 600,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {payload.label}
          </span>
        </div>
        {payload.selected && (
          <span
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: 10,
              color: "#38BDF8",
              background: "rgba(56, 189, 248, 0.12)",
              border: "1px solid rgba(56, 189, 248, 0.35)",
              borderRadius: 4,
              padding: "0 5px",
              whiteSpace: "nowrap",
              flexShrink: 0,
            }}
          >
            selected
          </span>
        )}
        {!payload.selected && payload.connectionRole === "imports" && (
          <span
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: 10,
              color: "#38BDF8",
              background: "rgba(56, 189, 248, 0.12)",
              border: "1px solid rgba(56, 189, 248, 0.3)",
              borderRadius: 4,
              padding: "0 5px",
              whiteSpace: "nowrap",
              flexShrink: 0,
            }}
          >
            imports
          </span>
        )}
        {!payload.selected && payload.connectionRole === "importedBy" && (
          <span
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: 10,
              color: "#34D399",
              background: "rgba(52, 211, 153, 0.12)",
              border: "1px solid rgba(52, 211, 153, 0.3)",
              borderRadius: 4,
              padding: "0 5px",
              whiteSpace: "nowrap",
              flexShrink: 0,
            }}
          >
            caller
          </span>
        )}
        {!payload.selected && !payload.connectionRole && payload.cited && (
          <span
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: 10,
              color: "#D4A359",
              background: "rgba(212, 163, 89, 0.12)",
              border: "1px solid rgba(212, 163, 89, 0.4)",
              borderRadius: 4,
              padding: "0 5px",
              whiteSpace: "nowrap",
              flexShrink: 0,
            }}
          >
            cited
          </span>
        )}
      </div>
      {showLineCount && (
        <div
          className="tabular-nums"
          style={{
            marginTop: 4,
            fontFamily: "var(--font-mono)",
            fontSize: 11,
            color: "#64748B",
          }}
        >
          {payload.lineCount} lines
        </div>
      )}
      <Handle
        type="source"
        position={Position.Right}
        style={{ background: "#334155", border: "none", width: 6, height: 6 }}
      />
    </div>
  );
}
