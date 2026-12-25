import { FileCode2, Loader2, MessageSquare, Send } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { ChatMessage } from "../types/api";
import { SafeMarkdown } from "./SafeMarkdown";

interface ChatPanelProps {
  messages: ChatMessage[];
  activeCitations: string[];
  hasRepo: boolean;
  loading: boolean;
  onAsk: (question: string) => void;
  onSelectCitation: (path: string) => void;
}

export function ChatPanel({
  messages,
  activeCitations,
  hasRepo,
  loading,
  onAsk,
  onSelectCitation,
}: ChatPanelProps) {
  const [input, setInput] = useState("");

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim() || !hasRepo || loading) return;
    onAsk(input.trim());
    setInput("");
  };

  return (
    <section
      style={{
        flex: 1,
        display: "flex",
        flexDirection: "column",
        minHeight: 0,
        background: "var(--bg-panel)",
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: "9px 14px",
          borderBottom: "1px solid var(--border-subtle)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 7, fontWeight: 500 }}>
          <MessageSquare size={14} color="#94A3B8" />
          <span>Codebase Chat</span>
        </div>
        {activeCitations.length > 0 && (
          <span style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "#D4A359" }}>
            {activeCitations.length} citation{activeCitations.length === 1 ? "" : "s"} active
          </span>
        )}
      </div>

      {/* Messages */}
      <div
        style={{
          flex: 1,
          overflowY: "auto",
          padding: 14,
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        {messages.length === 0 ? (
          <div style={{ color: "var(--text-muted)", fontSize: 12, margin: "auto 0", textAlign: "center" }}>
            {hasRepo
              ? "Ask a question about this repository. Cited files will highlight in amber on the graph."
              : "Analyze a public Python GitHub repository to start asking questions."}
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className="rl-enter"
              style={{
                alignSelf: msg.role === "user" ? "flex-end" : "flex-start",
                maxWidth: "92%",
                background: msg.role === "user" ? "#181D29" : "var(--bg-canvas)",
                border: "1px solid var(--border-subtle)",
                borderRadius: 4,
                padding: "8px 11px",
              }}
            >
              <div style={{ color: "var(--text-primary)" }}>
                {msg.role === "assistant" ? (
                  <SafeMarkdown content={msg.content} />
                ) : (
                  <div style={{ fontSize: 12.5, lineHeight: "18px" }}>{msg.content}</div>
                )}
              </div>
              {msg.citations && msg.citations.length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                  {msg.citations.map((path) => (
                    <button
                      key={path}
                      type="button"
                      className="rl-btn"
                      onClick={() => onSelectCitation(path)}
                      style={{
                        fontFamily: "var(--font-mono)",
                        fontSize: 11,
                        color: "#D4A359",
                        background: "var(--accent-citation-bg)",
                        border: "1px solid rgba(212, 163, 89, 0.4)",
                        borderRadius: 4,
                        padding: "2px 7px",
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                      }}
                    >
                      <FileCode2 size={11} />
                      {path}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Input */}
      <form
        onSubmit={handleSubmit}
        style={{
          padding: "10px 14px",
          borderTop: "1px solid var(--border-subtle)",
          display: "flex",
          gap: 8,
        }}
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={!hasRepo || loading}
          placeholder={hasRepo ? "Ask a question about this repo..." : "Analyze a repo first..."}
          style={{
            flex: 1,
            height: 32,
            background: "var(--bg-canvas)",
            border: "1px solid var(--border-subtle)",
            borderRadius: 4,
            padding: "0 10px",
            color: "var(--text-primary)",
            fontSize: 12.5,
            outline: "none",
          }}
        />
        <button
          type="submit"
          className="rl-btn"
          disabled={!hasRepo || loading || !input.trim()}
          style={{
            height: 32,
            padding: "0 12px",
            background: "var(--accent-primary)",
            color: "var(--accent-primary-ink)",
            border: "none",
            borderRadius: 4,
            fontWeight: 600,
            fontSize: 12.5,
            cursor: !hasRepo || loading || !input.trim() ? "not-allowed" : "pointer",
            opacity: !hasRepo || loading || !input.trim() ? 0.5 : 1,
            display: "flex",
            alignItems: "center",
            gap: 5,
          }}
        >
          {loading ? (
            <>
              <Loader2 size={12} className="spin" /> Thinking
            </>
          ) : (
            <>
              Send <Send size={12} />
            </>
          )}
        </button>
      </form>
    </section>
  );
}
