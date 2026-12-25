import { ArrowDownLeft, ArrowUpRight, FileCode2 } from "lucide-react";
import { useEffect, useState } from "react";
import type { FileContentData } from "../types/api";

const MAX_VISIBLE_REFS = 5;

interface FileInspectorProps {
  filePath: string | null;
  fileData: FileContentData | null;
  imports: string[];
  importedBy: string[];
  onSelectFile: (path: string) => void;
}

export function FileInspector({
  filePath,
  fileData,
  imports,
  importedBy,
  onSelectFile,
}: FileInspectorProps) {
  const [showAllImports, setShowAllImports] = useState(false);
  const [showAllImportedBy, setShowAllImportedBy] = useState(false);

  useEffect(() => {
    setShowAllImports(false);
    setShowAllImportedBy(false);
  }, [filePath]);

  if (!filePath || !fileData) {
    return (
      <div
        style={{
          padding: "10px 14px",
          borderBottom: "1px solid var(--border-subtle)",
          display: "flex",
          alignItems: "center",
          gap: 8,
          color: "var(--text-muted)",
          background: "var(--bg-panel)",
          flexShrink: 0,
        }}
      >
        <FileCode2 size={14} style={{ opacity: 0.7, flexShrink: 0 }} />
        <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
          Click any file node in the graph to inspect its code and imports.
        </span>
      </div>
    );
  }

  const lines = fileData.content.split("\n");

  return (
    <section
      style={{
        height: "55%",
        borderBottom: "1px solid var(--border-subtle)",
        display: "flex",
        flexDirection: "column",
        minHeight: 0,
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: "10px 14px",
          borderBottom: "1px solid var(--border-subtle)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          background: "var(--bg-panel)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
          <FileCode2 size={15} color="#38BDF8" />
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
            {filePath}
          </span>
          <span style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--text-muted)" }}>
            · {fileData.line_count} lines
          </span>
        </div>
        <span
          style={{
            fontFamily: "var(--font-mono)",
            fontSize: 11,
            color: "var(--text-secondary)",
            background: "var(--bg-canvas)",
            border: "1px solid var(--border-subtle)",
            borderRadius: 4,
            padding: "1px 6px",
          }}
        >
          Python
        </span>
      </div>

      {/* Imports & Imported By */}
      <div
        style={{
          padding: "8px 14px",
          borderBottom: "1px solid var(--border-subtle)",
          background: "#10141C",
          display: "flex",
          flexDirection: "column",
          gap: 6,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
          <span
            style={{
              fontSize: 11,
              color: "var(--text-muted)",
              display: "inline-flex",
              alignItems: "center",
              gap: 3,
              minWidth: 78,
            }}
          >
            <ArrowUpRight size={12} /> Imports:
          </span>
          {imports.length === 0 ? (
            <span style={{ fontSize: 11, color: "var(--text-muted)" }}>None (internal)</span>
          ) : (
            <>
              {(showAllImports ? imports : imports.slice(0, MAX_VISIBLE_REFS)).map((imp) => (
                <button
                  key={imp}
                  type="button"
                  className="rl-btn"
                  onClick={() => onSelectFile(imp)}
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: 11,
                    color: "#38BDF8",
                    background: "rgba(56, 189, 248, 0.12)",
                    border: "1px solid rgba(56, 189, 248, 0.35)",
                    borderRadius: 4,
                    padding: "1px 6px",
                    cursor: "pointer",
                  }}
                >
                  {imp}
                </button>
              ))}
              {imports.length > MAX_VISIBLE_REFS && (
                <button
                  type="button"
                  className="rl-btn"
                  onClick={() => setShowAllImports((v) => !v)}
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: 11,
                    color: "var(--text-secondary)",
                    background: "var(--bg-canvas)",
                    border: "1px solid var(--border-subtle)",
                    borderRadius: 4,
                    padding: "1px 6px",
                    cursor: "pointer",
                  }}
                >
                  {showAllImports ? "Show less" : `+${imports.length - MAX_VISIBLE_REFS} more`}
                </button>
              )}
            </>
          )}
        </div>
        <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
          <span
            style={{
              fontSize: 11,
              color: "var(--text-muted)",
              display: "inline-flex",
              alignItems: "center",
              gap: 3,
              minWidth: 78,
            }}
          >
            <ArrowDownLeft size={12} /> Imported by:
          </span>
          {importedBy.length === 0 ? (
            <span style={{ fontSize: 11, color: "var(--text-muted)" }}>None</span>
          ) : (
            <>
              {(showAllImportedBy ? importedBy : importedBy.slice(0, MAX_VISIBLE_REFS)).map((src) => (
                <button
                  key={src}
                  type="button"
                  className="rl-btn"
                  onClick={() => onSelectFile(src)}
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: 11,
                    color: "#34D399",
                    background: "rgba(52, 211, 153, 0.12)",
                    border: "1px solid rgba(52, 211, 153, 0.35)",
                    borderRadius: 4,
                    padding: "1px 6px",
                    cursor: "pointer",
                  }}
                >
                  {src}
                </button>
              ))}
              {importedBy.length > MAX_VISIBLE_REFS && (
                <button
                  type="button"
                  className="rl-btn"
                  onClick={() => setShowAllImportedBy((v) => !v)}
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: 11,
                    color: "var(--text-secondary)",
                    background: "var(--bg-canvas)",
                    border: "1px solid var(--border-subtle)",
                    borderRadius: 4,
                    padding: "1px 6px",
                    cursor: "pointer",
                  }}
                >
                  {showAllImportedBy ? "Show less" : `+${importedBy.length - MAX_VISIBLE_REFS} more`}
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Code Viewer */}
      <div
        style={{
          flex: 1,
          overflow: "auto",
          background: "var(--bg-canvas)",
          padding: "10px 0",
          fontFamily: "var(--font-mono)",
          fontSize: 12,
          lineHeight: "19px",
        }}
      >
        {lines.map((line, idx) => (
          <div
            key={idx}
            style={{
              display: "flex",
              padding: "0 14px",
            }}
          >
            <span
              style={{
                width: 42,
                flexShrink: 0,
                color: "var(--text-muted)",
                userSelect: "none",
                textAlign: "right",
                paddingRight: 14,
              }}
            >
              {idx + 1}
            </span>
            <pre
              style={{
                margin: 0,
                whiteSpace: "pre",
                color: "#E2E8F0",
                fontFamily: "inherit",
              }}
            >
              {line || " "}
            </pre>
          </div>
        ))}
      </div>
    </section>
  );
}
