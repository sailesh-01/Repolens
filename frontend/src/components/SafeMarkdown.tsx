import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

export function SafeMarkdown({ content }: { content: string }) {
  return (
    <div style={{ fontSize: 12.5, lineHeight: "18px", minWidth: 0 }}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          p: ({ children }) => <p style={{ margin: "4px 0" }}>{children}</p>,
          h1: ({ children }) => (
            <div style={{ fontWeight: 600, fontSize: 13.5, color: "#F8FAFC", margin: "8px 0 4px" }}>
              {children}
            </div>
          ),
          h2: ({ children }) => (
            <div style={{ fontWeight: 600, fontSize: 13, color: "#F8FAFC", margin: "7px 0 3px" }}>
              {children}
            </div>
          ),
          h3: ({ children }) => (
            <div style={{ fontWeight: 600, fontSize: 12.5, color: "#F8FAFC", margin: "6px 0 2px" }}>
              {children}
            </div>
          ),
          ul: ({ children }) => (
            <ul style={{ margin: "4px 0", paddingLeft: 18 }}>{children}</ul>
          ),
          ol: ({ children }) => (
            <ol style={{ margin: "4px 0", paddingLeft: 18 }}>{children}</ol>
          ),
          li: ({ children }) => <li style={{ marginBottom: 2 }}>{children}</li>,
          strong: ({ children }) => (
            <strong style={{ fontWeight: 600, color: "#F8FAFC" }}>{children}</strong>
          ),
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: "#38BDF8", textDecoration: "underline" }}
            >
              {children}
            </a>
          ),
          pre: ({ children }) => (
            <pre
              style={{
                margin: "6px 0",
                padding: "8px 10px",
                background: "#0B0E14",
                border: "1px solid var(--border-subtle)",
                borderRadius: 4,
                fontFamily: "var(--font-mono)",
                fontSize: 11.5,
                lineHeight: "17px",
                overflowX: "auto",
                color: "#E2E8F0",
              }}
            >
              {children}
            </pre>
          ),
          code: ({ className, children }) => {
            const isBlock = Boolean(className);
            if (isBlock) {
              return <code style={{ fontFamily: "inherit" }}>{children}</code>;
            }
            return (
              <code
                style={{
                  fontFamily: "var(--font-mono)",
                  fontSize: "0.9em",
                  background: "rgba(56, 189, 248, 0.09)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: 3,
                  padding: "0 4px",
                  color: "#E2E8F0",
                }}
              >
                {children}
              </code>
            );
          },
          table: ({ children }) => (
            <div
              style={{
                width: "100%",
                maxWidth: "100%",
                overflowX: "auto",
                margin: "6px 0",
                border: "1px solid var(--border-subtle)",
                borderRadius: 4,
                background: "#0B0E14",
              }}
            >
              <table
                style={{
                  width: "max-content",
                  minWidth: "100%",
                  borderCollapse: "collapse",
                  fontSize: 11.5,
                  lineHeight: "16px",
                }}
              >
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead style={{ background: "#161B26" }}>{children}</thead>
          ),
          th: ({ children }) => (
            <th
              style={{
                textAlign: "left",
                padding: "6px 8px",
                fontWeight: 600,
                color: "#F8FAFC",
                borderBottom: "1px solid var(--border-strong)",
                borderRight: "1px solid var(--border-subtle)",
                whiteSpace: "nowrap",
              }}
            >
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td
              style={{
                padding: "5px 8px",
                color: "#CBD5E1",
                borderBottom: "1px solid var(--border-subtle)",
                borderRight: "1px solid var(--border-subtle)",
                verticalAlign: "top",
              }}
            >
              {children}
            </td>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
