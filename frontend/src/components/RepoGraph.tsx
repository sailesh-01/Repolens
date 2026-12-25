import {
  Background,
  BackgroundVariant,
  MarkerType,
  ReactFlow,
  useNodesState,
  useReactFlow,
  type Edge,
  type Node,
} from "@xyflow/react";
import {
  AlertTriangle,
  FoldVertical,
  GitBranch,
  Loader2,
  Maximize2,
  Minus,
  Plus,
  Search,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { FileContentData, GraphEdgeData, GraphNodeData, TourStep } from "../types/api";
import { computeElkPositions, groupIsolatedFiles } from "../utils/elkLayout";
import { FileNode, FolderBoxNode, FolderNode } from "./CustomNodes";

const nodeTypes = {
  folder: FolderNode,
  folderBox: FolderBoxNode,
  file: FileNode,
};

const SAMPLE_REPOS = [
  "https://github.com/pallets/click",
  "https://github.com/psf/requests",
  "https://github.com/tiangolo/fastapi",
];

interface RepoGraphProps {
  rawNodes: GraphNodeData[];
  rawEdges: GraphEdgeData[];
  files: Record<string, FileContentData>;
  loading: boolean;
  error: string | null;
  hasRepo: boolean;
  expandedFolders: Set<string>;
  selectedFile: string | null;
  citedFiles: Set<string>;
  tourOpen: boolean;
  tourLoading: boolean;
  tourSteps: TourStep[];
  tourIndex: number;
  onToggleFolder: (folderPath: string) => void;
  onCollapseAll: () => void;
  onSelectFile: (filePath: string | null) => void;
  onTourStepChange: (nextIndex: number) => void;
  onCloseTour: () => void;
  onQuickAnalyze: (url: string) => void;
  onDismissError: () => void;
}

export function RepoGraph({
  rawNodes,
  rawEdges,
  files,
  loading,
  error,
  hasRepo,
  expandedFolders,
  selectedFile,
  citedFiles,
  tourOpen,
  tourLoading,
  tourSteps,
  tourIndex,
  onToggleFolder,
  onCollapseAll,
  onSelectFile,
  onTourStepChange,
  onCloseTour,
  onQuickAnalyze,
  onDismissError,
}: RepoGraphProps) {
  const { zoomIn, zoomOut, fitView } = useReactFlow();
  const [flowNodes, setFlowNodes, onNodesChange] = useNodesState<Node>([]);
  const [layoutVersion, setLayoutVersion] = useState(0);
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);

  const { effectiveNodes, childCounts } = useMemo(
    () => groupIsolatedFiles(rawNodes, rawEdges),
    [rawNodes, rawEdges]
  );

  const { importsSet, importedBySet } = useMemo(() => {
    const imp = new Set<string>();
    const impBy = new Set<string>();
    if (selectedFile) {
      for (const e of rawEdges) {
        if (e.source === selectedFile) imp.add(e.target);
        if (e.target === selectedFile) impBy.add(e.source);
      }
    }
    return { importsSet: imp, importedBySet: impBy };
  }, [rawEdges, selectedFile]);

  // Re-run ELK left-to-right hierarchical layout ONLY when structure or folder expansion changes
  useEffect(() => {
    let cancelled = false;
    if (effectiveNodes.length === 0) {
      setFlowNodes([]);
      return;
    }

    computeElkPositions({
      effectiveNodes,
      rawEdges,
      childCounts,
      files,
      expandedFolders,
    })
      .then((nodes) => {
        if (!cancelled) {
          setFlowNodes(nodes);
          setLayoutVersion((v) => v + 1);
        }
      })
      .catch((err) => {
        console.error("ELK layout failed:", err);
      });

    return () => {
      cancelled = true;
    };
  }, [effectiveNodes, rawEdges, childCounts, files, expandedFolders, setFlowNodes]);

  // Update node visual highlight/dimming data in-place without replacing node identities on hover
  useEffect(() => {
    const hasSelection = Boolean(selectedFile);
    const hasCitations = citedFiles.size > 0;
    setFlowNodes((prev) =>
      prev.map((n) => {
        if (n.type === "folder" || n.type === "folderBox") {
          const dimmed = (hasSelection || hasCitations) && n.type === "folder";
          if (n.data.dimmed === dimmed) return n;
          return { ...n, data: { ...n.data, dimmed } };
        }
        const isSelected = selectedFile === n.id;
        const isImports = importsSet.has(n.id);
        const isImportedBy = importedBySet.has(n.id);
        const isCited = citedFiles.has(n.id);
        const dimmed = hasSelection
          ? !isSelected && !isImports && !isImportedBy
          : hasCitations && !isCited;
        const connectionRole = isImports ? "imports" : isImportedBy ? "importedBy" : null;

        if (
          n.data.selected === isSelected &&
          n.data.connectionRole === connectionRole &&
          n.data.cited === isCited &&
          n.data.dimmed === dimmed
        ) {
          return n;
        }

        return {
          ...n,
          data: {
            ...n.data,
            selected: isSelected,
            connectionRole,
            cited: isCited,
            dimmed,
          },
        };
      })
    );
  }, [selectedFile, importsSet, importedBySet, citedFiles, layoutVersion, setFlowNodes]);

  // Zoom to the selected file and its connected group AFTER ELK layout settles
  useEffect(() => {
    if (flowNodes.length === 0) return;
    const timer = setTimeout(() => {
      if (selectedFile) {
        const visibleIds = new Set(flowNodes.map((n) => n.id));
        const groupNodes = [selectedFile, ...importsSet, ...importedBySet]
          .filter((id) => visibleIds.has(id))
          .map((id) => ({ id }));
        if (groupNodes.length > 0) {
          fitView({ nodes: groupNodes, padding: 0.32, duration: 220 });
          return;
        }
      }
      fitView({ padding: 0.06, minZoom: 0.55, duration: 220 });
    }, 80);
    return () => clearTimeout(timer);
  }, [selectedFile, layoutVersion]);

  const flowEdges: Edge[] = useMemo(() => {
    const visibleIds = new Set(flowNodes.map((n) => n.id));
    return rawEdges
      .filter((e) => visibleIds.has(e.source) && visibleIds.has(e.target))
      .map((e) => {
        const isOutgoing = selectedFile !== null && e.source === selectedFile;
        const isIncoming = selectedFile !== null && e.target === selectedFile;
        const isHovered =
          hoveredNode !== null && (e.source === hoveredNode || e.target === hoveredNode);
        const isCitedBetween = citedFiles.has(e.source) && citedFiles.has(e.target);

        let stroke = "#64748B";
        let opacity = selectedFile || citedFiles.size > 0 ? 0.06 : 0.44;
        let strokeWidth = 1.5;

        if (isOutgoing) {
          stroke = "#38BDF8"; // sky blue: imports
          opacity = 1;
          strokeWidth = 2;
        } else if (isIncoming) {
          stroke = "#34D399"; // emerald: imported by
          opacity = 1;
          strokeWidth = 2;
        } else if (isHovered) {
          stroke = "#CBD5E1";
          opacity = 0.95;
          strokeWidth = 1.85;
        } else if (!selectedFile && isCitedBetween) {
          stroke = "#D4A359";
          opacity = 0.95;
          strokeWidth = 2;
        }

        return {
          id: e.id,
          source: e.source,
          target: e.target,
          animated: isOutgoing || isIncoming,
          markerEnd: {
            type: MarkerType.ArrowClosed,
            width: 15,
            height: 15,
            color: stroke,
          },
          style: {
            stroke,
            strokeWidth,
            opacity,
          },
        };
      });
  }, [flowNodes, rawEdges, selectedFile, hoveredNode, citedFiles]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return Object.keys(files)
      .filter((p) => p.toLowerCase().includes(q))
      .sort()
      .slice(0, 8);
  }, [files, searchQuery]);

  const activeTourStep = tourSteps[tourIndex];

  return (
    <div style={{ position: "relative", width: "100%", height: "100%", background: "var(--bg-canvas)" }}>
      {/* Loading State */}
      {loading && (
        <div
          className="rl-enter"
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 20,
            background: "rgba(11, 14, 20, 0.86)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
          }}
        >
          <div
            style={{
              width: 380,
              background: "var(--bg-panel)",
              border: "1px solid var(--border-strong)",
              borderRadius: 4,
              padding: 18,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Loader2 size={16} color="#38BDF8" className="spin" />
              <span style={{ fontWeight: 600, fontSize: 13.5 }}>Analyzing repository</span>
            </div>
            <p style={{ color: "var(--text-secondary)", fontSize: 12, margin: "8px 0 12px" }}>
              Shallow-cloning into an isolated temp folder, enforcing the 100 MB limit, and parsing Python imports with Tree-sitter.
            </p>
            <div
              style={{
                height: 3,
                width: "100%",
                background: "var(--bg-canvas)",
                borderRadius: 2,
                overflow: "hidden",
              }}
            >
              <div
                className="rl-progress-bar"
                style={{
                  width: "35%",
                  height: "100%",
                  background: "var(--accent-primary)",
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Error State */}
      {!loading && error && (
        <div
          className="rl-enter"
          role="alert"
          style={{
            position: "absolute",
            top: 16,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 15,
            width: "min(520px, calc(100% - 32px))",
            background: "var(--bg-elevated)",
            border: "1px solid rgba(248, 113, 113, 0.45)",
            borderRadius: 4,
            padding: "12px 14px",
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", gap: 10 }}>
            <AlertTriangle size={16} color="#F87171" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <div style={{ fontWeight: 600, color: "#FCA5A5", fontSize: 12.5 }}>
                Repository analysis failed
              </div>
              <div style={{ color: "var(--text-secondary)", fontSize: 12, marginTop: 2 }}>
                {error}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="rl-btn"
            onClick={onDismissError}
            style={{
              height: 26,
              padding: "0 10px",
              background: "var(--bg-panel)",
              color: "var(--text-primary)",
              border: "1px solid var(--border-subtle)",
              borderRadius: 4,
              fontSize: 12,
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Empty States or Graph */}
      {!hasRepo ? (
        <div
          style={{
            height: "100%",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            color: "var(--text-muted)",
            padding: 32,
            textAlign: "center",
          }}
        >
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 4,
              background: "var(--bg-panel)",
              border: "1px solid var(--border-subtle)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              marginBottom: 12,
            }}
          >
            <GitBranch size={18} color="#38BDF8" />
          </div>
          <div style={{ fontSize: 15, fontWeight: 600, color: "var(--text-primary)" }}>
            Explore a public Python repository
          </div>
          <div style={{ fontSize: 12.5, marginTop: 6, maxWidth: 440, color: "var(--text-secondary)" }}>
            Paste any public GitHub URL above (100 MB max). Folders start collapsed; click any folder to expand and any file to inspect its code and connections.
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 8, marginTop: 16 }}>
            {SAMPLE_REPOS.map((sample) => (
              <button
                key={sample}
                type="button"
                className="rl-btn"
                onClick={() => onQuickAnalyze(sample)}
                style={{
                  fontFamily: "var(--font-mono)",
                  fontSize: 11.5,
                  color: "var(--text-primary)",
                  background: "var(--bg-panel)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: 4,
                  padding: "5px 10px",
                  cursor: "pointer",
                }}
              >
                {sample.replace("https://github.com/", "")}
              </button>
            ))}
          </div>
        </div>
      ) : rawNodes.length === 0 ? (
        <div
          style={{
            height: "100%",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: 32,
            textAlign: "center",
          }}
        >
          <div style={{ fontSize: 14, fontWeight: 600, color: "var(--text-primary)" }}>
            No Python (.py) files found
          </div>
          <div style={{ fontSize: 12.5, marginTop: 6, maxWidth: 400, color: "var(--text-secondary)" }}>
            RepoLens v1 supports Python repositories only. Try another public repository with `.py` source files.
          </div>
        </div>
      ) : (
        <ReactFlow
          nodes={flowNodes}
          edges={flowEdges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          nodesDraggable={false}
          panOnDrag
          zoomOnScroll
          minZoom={0.15}
          maxZoom={1.8}
          onPaneClick={() => onSelectFile(null)}
          onNodeMouseEnter={(_evt, node) => {
            if (node.type === "file") setHoveredNode(node.id);
          }}
          onNodeMouseLeave={() => setHoveredNode(null)}
          onNodeClick={(_evt, node) => {
            if (node.type === "folder" || node.type === "folderBox") {
              onToggleFolder(node.id);
            } else {
              onSelectFile(node.id);
            }
          }}
        >
          <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="#1E2533" />
        </ReactFlow>
      )}

      {/* Top-left File Search */}
      {rawNodes.length > 0 && (
        <div
          style={{
            position: "absolute",
            top: 14,
            left: 14,
            zIndex: 10,
            width: 260,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              height: 30,
              background: "var(--bg-panel)",
              border: "1px solid var(--border-subtle)",
              borderRadius: 4,
              padding: "0 8px",
            }}
          >
            <Search size={13} color="#64748B" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              placeholder="Search .py files..."
              aria-label="Search repository files"
              style={{
                flex: 1,
                background: "transparent",
                border: "none",
                color: "var(--text-primary)",
                fontFamily: "var(--font-mono)",
                fontSize: 11.5,
                outline: "none",
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setSearchOpen(false);
                }}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "#64748B",
                  cursor: "pointer",
                  padding: 0,
                  display: "flex",
                }}
              >
                <X size={12} />
              </button>
            )}
          </div>

          {searchOpen && searchResults.length > 0 && (
            <div
              className="rl-enter"
              style={{
                marginTop: 4,
                background: "var(--bg-elevated)",
                border: "1px solid var(--border-strong)",
                borderRadius: 4,
                maxHeight: 220,
                overflowY: "auto",
              }}
            >
              {searchResults.map((path) => (
                <button
                  key={path}
                  type="button"
                  onClick={() => {
                    onSelectFile(path);
                    setSearchQuery(path);
                    setSearchOpen(false);
                  }}
                  style={{
                    width: "100%",
                    textAlign: "left",
                    padding: "6px 10px",
                    background: "transparent",
                    border: "none",
                    borderBottom: "1px solid var(--border-subtle)",
                    color: "var(--text-primary)",
                    fontFamily: "var(--font-mono)",
                    fontSize: 11.5,
                    cursor: "pointer",
                    display: "block",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {path}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Top-right Import Direction Legend */}
      {rawNodes.length > 0 && (
        <div
          className="rl-enter"
          style={{
            position: "absolute",
            top: 14,
            right: 14,
            zIndex: 10,
            background: "var(--bg-panel)",
            border: "1px solid var(--border-subtle)",
            borderRadius: 4,
            padding: "5px 10px",
            display: "flex",
            alignItems: "center",
            gap: 12,
            fontFamily: "var(--font-mono)",
            fontSize: 11,
          }}
        >
          {selectedFile ? (
            <>
              <span style={{ color: "#38BDF8" }}>──▶ Imports ({importsSet.size})</span>
              <span style={{ color: "#34D399" }}>◀── Imported by ({importedBySet.size})</span>
              <button
                type="button"
                onClick={() => onSelectFile(null)}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "#94A3B8",
                  cursor: "pointer",
                  padding: 0,
                  fontSize: 11,
                }}
              >
                Clear
              </button>
            </>
          ) : (
            <span style={{ color: "#94A3B8" }}>File ──▶ Imports</span>
          )}
        </div>
      )}

      {/* Bottom-left graph controls */}
      {rawNodes.length > 0 && (
        <div
          style={{
            position: "absolute",
            left: 14,
            bottom: 14,
            zIndex: 25,
            display: "flex",
            flexWrap: "wrap",
            maxWidth: "calc(100% - 28px)",
            background: "var(--bg-panel)",
            border: "1px solid var(--border-subtle)",
            borderRadius: 4,
            overflow: "hidden",
          }}
        >
          <button
            type="button"
            className="rl-btn"
            title="Zoom in"
            onClick={() => zoomIn()}
            style={{
              width: 32,
              height: 30,
              background: "transparent",
              color: "var(--text-secondary)",
              border: "none",
              borderRight: "1px solid var(--border-subtle)",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Plus size={14} />
          </button>
          <button
            type="button"
            className="rl-btn"
            title="Zoom out"
            onClick={() => zoomOut()}
            style={{
              width: 32,
              height: 30,
              background: "transparent",
              color: "var(--text-secondary)",
              border: "none",
              borderRight: "1px solid var(--border-subtle)",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Minus size={14} />
          </button>
          <button
            type="button"
            className="rl-btn"
            title="Fit entire graph to view"
            onClick={() => fitView({ padding: 0.06, minZoom: 0.22, duration: 250 })}
            style={{
              height: 30,
              padding: "0 10px",
              background: "transparent",
              color: "var(--text-primary)",
              border: "none",
              borderRight: "1px solid var(--border-subtle)",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 5,
              fontSize: 11.5,
            }}
          >
            <Maximize2 size={13} />
            Fit view
          </button>
          <button
            type="button"
            className="rl-btn"
            title="Collapse all folders"
            onClick={onCollapseAll}
            style={{
              width: 32,
              height: 30,
              background: "transparent",
              color: "var(--text-secondary)",
              border: "none",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <FoldVertical size={14} />
          </button>
        </div>
      )}

      {/* Bottom-right Guided Tour card */}
      {tourOpen && (tourLoading || activeTourStep) && (
        <div
          className="rl-enter"
          style={{
            position: "absolute",
            right: 16,
            bottom: 16,
            zIndex: 25,
            width: 340,
            background: "var(--bg-elevated)",
            border: "1px solid var(--border-strong)",
            borderRadius: 4,
            padding: 12,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <span className="tabular-nums" style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "#38BDF8", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {tourLoading
                ? "Generating Guided Tour..."
                : `Step ${tourIndex + 1} of ${tourSteps.length} · ${activeTourStep.path}`}
            </span>
            <button
              type="button"
              onClick={onCloseTour}
              aria-label="Close Guided Tour"
              title="Close tour"
              style={{
                background: "transparent",
                border: "none",
                color: "var(--text-secondary)",
                cursor: "pointer",
                padding: 2,
                display: "flex",
                flexShrink: 0,
              }}
            >
              <X size={14} />
            </button>
          </div>
          {tourLoading ? (
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10, color: "var(--text-secondary)", fontSize: 12 }}>
              <Loader2 size={14} className="spin" color="#38BDF8" />
              <span>Analyzing entry points and key modules...</span>
            </div>
          ) : (
            activeTourStep && (
              <>
                <div style={{ fontWeight: 600, fontSize: 13, marginTop: 5, color: "#F8FAFC" }}>
                  {activeTourStep.title}
                </div>
                <div style={{ color: "var(--text-primary)", fontSize: 12, marginTop: 5, lineHeight: "17px" }}>
                  {activeTourStep.what}
                </div>
                <div style={{ color: "var(--text-secondary)", fontSize: 12, marginTop: 4, lineHeight: "17px" }}>
                  {activeTourStep.why}
                </div>
                {activeTourStep.symbols.length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 8 }}>
                    {activeTourStep.symbols.map((sym) => (
                      <span
                        key={sym}
                        style={{
                          fontFamily: "var(--font-mono)",
                          fontSize: 10.5,
                          color: "#38BDF8",
                          background: "rgba(56, 189, 248, 0.1)",
                          border: "1px solid rgba(56, 189, 248, 0.3)",
                          borderRadius: 4,
                          padding: "1px 6px",
                        }}
                      >
                        {sym}
                      </span>
                    ))}
                  </div>
                )}
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 10 }}>
                  <button
                    type="button"
                    className="rl-btn"
                    disabled={tourIndex === 0}
                    onClick={() => onTourStepChange(tourIndex - 1)}
                    style={{
                      height: 26,
                      padding: "0 10px",
                      background: "var(--bg-panel)",
                      color: "var(--text-primary)",
                      border: "1px solid var(--border-subtle)",
                      borderRadius: 4,
                      fontSize: 12,
                      cursor: tourIndex === 0 ? "not-allowed" : "pointer",
                      opacity: tourIndex === 0 ? 0.45 : 1,
                    }}
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    className="rl-btn"
                    disabled={tourIndex >= tourSteps.length - 1}
                    onClick={() => onTourStepChange(tourIndex + 1)}
                    style={{
                      height: 26,
                      padding: "0 10px",
                      background: "var(--accent-primary)",
                      color: "var(--accent-primary-ink)",
                      border: "none",
                      borderRadius: 4,
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: tourIndex >= tourSteps.length - 1 ? "not-allowed" : "pointer",
                      opacity: tourIndex >= tourSteps.length - 1 ? 0.45 : 1,
                    }}
                  >
                    Next
                  </button>
                </div>
              </>
            )
          )}
        </div>
      )}
    </div>
  );
}
