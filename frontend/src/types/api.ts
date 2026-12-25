export interface GraphNodeData {
  id: string;
  path: string;
  name: string;
  parent_path: string;
  node_type: "folder" | "file";
}

export interface GraphEdgeData {
  id: string;
  source: string;
  target: string;
}

export interface FileContentData {
  path: string;
  line_count: number;
  content: string;
}

export interface AnalyzeResponse {
  repo_id: string;
  repo_url: string;
  owner: string;
  repo: string;
  nodes: GraphNodeData[];
  edges: GraphEdgeData[];
  files: Record<string, FileContentData>;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: string[];
}

export interface TourStep {
  order: number;
  path: string;
  title: string;
  what: string;
  why: string;
  symbols: string[];
}

export interface TourResponse {
  repo_id: string;
  cached: boolean;
  steps: TourStep[];
}
