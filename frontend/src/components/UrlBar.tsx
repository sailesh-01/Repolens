import { Compass, GitBranch, Loader2, PanelRightClose, PanelRightOpen, RefreshCw } from "lucide-react";
import { useState, type FormEvent } from "react";

interface UrlBarProps {
  initialUrl: string;
  loading: boolean;
  error: string | null;
  fileCount: number | null;
  edgeCount: number | null;
  backendOnline: boolean;
  tourOpen: boolean;
  tourCount: number;
  hasRepo: boolean;
  panelOpen: boolean;
  onAnalyze: (url: string) => void;
  onToggleTour: () => void;
  onTogglePanel: () => void;
}

export function UrlBar({
  initialUrl,
  loading,
  error,
  fileCount,
  edgeCount,
  backendOnline,
  tourOpen,
  tourCount,
  hasRepo,
  panelOpen,
  onAnalyze,
  onToggleTour,
  onTogglePanel,
}: UrlBarProps) {
  const [url, setUrl] = useState(initialUrl);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!url.trim() || loading) return;
    onAnalyze(url.trim());
  };

  return (
    <header
      style={{
        height: 56,
        background: "var(--bg-panel)",
        borderBottom: "1px solid var(--border-subtle)",
        padding: "0 16px",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 16,
        flexShrink: 0,
      }}
    >
      {/* Left: Brand */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
        <div
          style={{
            width: 28,
            height: 28,
            borderRadius: 4,
            background: "rgba(56, 189, 248, 0.12)",
            border: "1px solid rgba(56, 189, 248, 0.35)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <GitBranch size={15} color="#38BDF8" />
        </div>
        <span style={{ fontSize: 15, fontWeight: 600, letterSpacing: "-0.015em" }}>
          RepoLens
        </span>
        <span
          title={backendOnline ? "FastAPI backend connected" : "Backend unreachable"}
          style={{
            width: 7,
            height: 7,
            borderRadius: "50%",
            background: backendOnline ? "#22C55E" : "#EF4444",
          }}
        />
      </div>

      {/* Center: URL Input */}
      <form
        onSubmit={handleSubmit}
        style={{
          flex: 1,
          maxWidth: 620,
          display: "flex",
          alignItems: "center",
          gap: 8,
        }}
      >
        <input
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://github.com/owner/repo"
          aria-label="Public GitHub Repository URL"
          style={{
            flex: 1,
            height: 32,
            background: "var(--bg-canvas)",
            border: `1px solid ${error ? "var(--danger)" : "var(--border-subtle)"}`,
            borderRadius: 4,
            padding: "0 10px",
            color: "var(--text-primary)",
            fontFamily: "var(--font-mono)",
            fontSize: 12,
            outline: "none",
          }}
        />
        <button
          type="submit"
          disabled={loading}
          style={{
            height: 32,
            padding: "0 14px",
            background: "var(--accent-primary)",
            color: "var(--accent-primary-ink)",
            border: "none",
            borderRadius: 4,
            fontWeight: 600,
            fontSize: 13,
            cursor: loading ? "wait" : "pointer",
            display: "flex",
            alignItems: "center",
            gap: 6,
            opacity: loading ? 0.8 : 1,
          }}
        >
          {loading && <Loader2 size={14} className="spin" />}
          {loading ? "Analyzing..." : "Analyze"}
        </button>
        <button
          type="button"
          onClick={() => url.trim() && !loading && onAnalyze(url.trim())}
          title="Re-analyze repository"
          disabled={loading}
          style={{
            width: 32,
            height: 32,
            background: "var(--bg-canvas)",
            color: "var(--text-secondary)",
            border: "1px solid var(--border-subtle)",
            borderRadius: 4,
            cursor: loading ? "not-allowed" : "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <RefreshCw size={14} />
        </button>
      </form>

      {/* Right: Stats & Guided Tour */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
        {error ? (
          <span
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: 11,
              color: "#FCA5A5",
              background: "rgba(239, 68, 68, 0.12)",
              border: "1px solid rgba(239, 68, 68, 0.3)",
              borderRadius: 4,
              padding: "3px 8px",
              maxWidth: 260,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
            title={error}
          >
            {error}
          </span>
        ) : (
          fileCount !== null && (
            <span
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: 11,
                color: "var(--text-secondary)",
                background: "var(--bg-canvas)",
                border: "1px solid var(--border-subtle)",
                borderRadius: 4,
                padding: "3px 8px",
              }}
            >
              {fileCount} files · {edgeCount ?? 0} imports
            </span>
          )
        )}

        <button
          type="button"
          onClick={onToggleTour}
          disabled={!hasRepo}
          style={{
            height: 30,
            padding: "0 10px",
            background: tourOpen ? "rgba(56, 189, 248, 0.12)" : "var(--bg-canvas)",
            color: tourOpen ? "#38BDF8" : "var(--text-primary)",
            border: `1px solid ${tourOpen ? "rgba(56, 189, 248, 0.45)" : "var(--border-subtle)"}`,
            borderRadius: 4,
            fontSize: 12,
            fontWeight: 500,
            cursor: !hasRepo ? "not-allowed" : "pointer",
            display: "flex",
            alignItems: "center",
            gap: 6,
            opacity: !hasRepo ? 0.5 : 1,
          }}
        >
          <Compass size={14} />
          Guided Tour {tourCount > 0 ? `(${tourCount})` : ""}
        </button>

        <button
          type="button"
          className="rl-btn"
          onClick={onTogglePanel}
          title={panelOpen ? "Maximize graph (hide side panel)" : "Show code & chat panel"}
          style={{
            height: 30,
            padding: "0 10px",
            background: "var(--bg-canvas)",
            color: "var(--text-primary)",
            border: "1px solid var(--border-subtle)",
            borderRadius: 4,
            fontSize: 12,
            fontWeight: 500,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          {panelOpen ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
          {panelOpen ? "Hide Panel" : "Code & Chat"}
        </button>
      </div>
    </header>
  );
}
