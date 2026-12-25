import { ReactFlowProvider } from "@xyflow/react";
import { useEffect, useMemo, useState } from "react";
import { analyzeRepo, chatWithRepo, checkHealth, fetchGuidedTour } from "./api/client";
import { ChatPanel } from "./components/ChatPanel";
import { FileInspector } from "./components/FileInspector";
import { RepoGraph } from "./components/RepoGraph";
import { UrlBar } from "./components/UrlBar";
import type { AnalyzeResponse, ChatMessage, TourStep } from "./types/api";
import { ISOLATED_FOLDER_ID, groupIsolatedFiles } from "./utils/elkLayout";

export function App() {
  const [backendOnline, setBackendOnline] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [repoData, setRepoData] = useState<AnalyzeResponse | null>(null);
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [citedFiles, setCitedFiles] = useState<Set<string>>(new Set());
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [tourLoading, setTourLoading] = useState(false);
  const [tourSteps, setTourSteps] = useState<TourStep[]>([]);
  const [tourIndex, setTourIndex] = useState(0);
  const [panelOpen, setPanelOpen] = useState(true);

  useEffect(() => {
    checkHealth().then(setBackendOnline);
  }, []);

  const isolatedFilePaths = useMemo(() => {
    if (!repoData) return new Set<string>();
    return groupIsolatedFiles(repoData.nodes, repoData.edges).isolatedFilePaths;
  }, [repoData]);

  const expandAncestors = (filePath: string) => {
    if (isolatedFilePaths.has(filePath)) {
      setExpandedFolders((prev) => {
        if (prev.has(ISOLATED_FOLDER_ID)) return prev;
        return new Set(prev).add(ISOLATED_FOLDER_ID);
      });
      return;
    }
    const parts = filePath.split("/");
    if (parts.length <= 1) return;
    setExpandedFolders((prev) => {
      const toAdd: string[] = [];
      for (let i = 1; i < parts.length; i++) {
        const ancestor = parts.slice(0, i).join("/");
        if (!prev.has(ancestor)) toAdd.push(ancestor);
      }
      if (toAdd.length === 0) return prev;
      const next = new Set(prev);
      toAdd.forEach((a) => next.add(a));
      return next;
    });
  };

  const handleSelectFile = (filePath: string | null) => {
    if (filePath) {
      expandAncestors(filePath);
      setPanelOpen(true);
    }
    setSelectedFile(filePath);
  };

  const handleAnalyze = async (url: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await analyzeRepo(url);
      setRepoData(data);
      // Folders collapsed by default
      setExpandedFolders(new Set());
      setSelectedFile(null);
      setCitedFiles(new Set());
      setMessages([]);
      setTourSteps([]);
      setTourOpen(false);
      setTourIndex(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to analyze repository");
    } finally {
      setLoading(false);
    }
  };

  const handleToggleTour = async () => {
    if (!repoData) return;
    if (tourOpen) {
      setTourOpen(false);
      return;
    }
    setTourOpen(true);
    if (tourSteps.length > 0) {
      if (tourSteps[tourIndex]) {
        handleSelectFile(tourSteps[tourIndex].path);
      }
      return;
    }
    setTourLoading(true);
    try {
      const res = await fetchGuidedTour(repoData.repo_id);
      setTourSteps(res.steps);
      setTourIndex(0);
      if (res.steps[0]) {
        handleSelectFile(res.steps[0].path);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load guided tour");
      setTourOpen(false);
    } finally {
      setTourLoading(false);
    }
  };

  const importsForSelected = useMemo(() => {
    if (!repoData || !selectedFile) return [];
    return repoData.edges.filter((e) => e.source === selectedFile).map((e) => e.target);
  }, [repoData, selectedFile]);

  const importedBySelected = useMemo(() => {
    if (!repoData || !selectedFile) return [];
    return repoData.edges.filter((e) => e.target === selectedFile).map((e) => e.source);
  }, [repoData, selectedFile]);

  const handleAsk = async (question: string) => {
    if (!repoData) return;
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: question,
    };
    setMessages((prev) => [...prev, userMsg]);
    setChatLoading(true);

    try {
      const res = await chatWithRepo(repoData.repo_id, question);
      res.citations.forEach(expandAncestors);
      setCitedFiles(new Set(res.citations));
      const assistantMsg: ChatMessage = {
        id: `a-${Date.now() + 1}`,
        role: "assistant",
        content: res.answer,
        citations: res.citations,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      const errMsg: ChatMessage = {
        id: `a-${Date.now() + 1}`,
        role: "assistant",
        content: err instanceof Error ? err.message : "Failed to get answer from LLM.",
      };
      setMessages((prev) => [...prev, errMsg]);
    } finally {
      setChatLoading(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100dvh", overflow: "hidden" }}>
      <UrlBar
        initialUrl="https://github.com/pallets/click"
        loading={loading}
        error={error}
        fileCount={repoData ? Object.keys(repoData.files).length : null}
        edgeCount={repoData ? repoData.edges.length : null}
        backendOnline={backendOnline}
        tourOpen={tourOpen}
        tourCount={tourSteps.length}
        hasRepo={Boolean(repoData)}
        panelOpen={panelOpen}
        onAnalyze={handleAnalyze}
        onToggleTour={handleToggleTour}
        onTogglePanel={() => setPanelOpen((p) => !p)}
      />

      <main style={{ flex: 1, display: "flex", minHeight: 0 }}>
        {/* Left: Interactive Graph Canvas (70% when panel open, 100% when collapsed) */}
        <div
          style={{
            flex: 1,
            minWidth: 0,
            height: "100%",
            borderRight: panelOpen ? "1px solid var(--border-subtle)" : "none",
          }}
        >
          <ReactFlowProvider>
            <RepoGraph
              rawNodes={repoData?.nodes ?? []}
              rawEdges={repoData?.edges ?? []}
              files={repoData?.files ?? {}}
              loading={loading}
              error={error}
              hasRepo={Boolean(repoData)}
              expandedFolders={expandedFolders}
              selectedFile={selectedFile}
              citedFiles={citedFiles}
              tourOpen={tourOpen}
              tourLoading={tourLoading}
              tourSteps={tourSteps}
              tourIndex={tourIndex}
              onToggleFolder={(folderPath) => {
                setExpandedFolders((prev) => {
                  const next = new Set(prev);
                  if (next.has(folderPath)) next.delete(folderPath);
                  else next.add(folderPath);
                  return next;
                });
              }}
              onCollapseAll={() => setExpandedFolders(new Set())}
              onSelectFile={handleSelectFile}
              onTourStepChange={(idx) => {
                setTourIndex(idx);
                if (tourSteps[idx]) {
                  handleSelectFile(tourSteps[idx].path);
                }
              }}
              onCloseTour={() => setTourOpen(false)}
              onQuickAnalyze={handleAnalyze}
              onDismissError={() => setError(null)}
            />
          </ReactFlowProvider>
        </div>

        {/* Right: Collapsible Code Viewer + Chat Panel */}
        {panelOpen && (
          <aside className="rl-side-panel">
            <FileInspector
              filePath={selectedFile}
              fileData={selectedFile && repoData ? (repoData.files[selectedFile] ?? null) : null}
              imports={importsForSelected}
              importedBy={importedBySelected}
              onSelectFile={handleSelectFile}
            />
            <ChatPanel
              messages={messages}
              activeCitations={[...citedFiles]}
              hasRepo={Boolean(repoData)}
              loading={chatLoading}
              onAsk={handleAsk}
              onSelectCitation={handleSelectFile}
            />
          </aside>
        )}
      </main>
    </div>
  );
}
export default App;
