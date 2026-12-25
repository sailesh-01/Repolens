import type { AnalyzeResponse, TourResponse } from "../types/api";

const API_BASE = (import.meta.env.VITE_API_URL ?? "").replace(/\/+$/, "");

export interface ChatApiResponse {
  answer: string;
  citations: string[];
}

export async function checkHealth(): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/api/health`);
    return res.ok;
  } catch {
    return false;
  }
}

export async function analyzeRepo(url: string): Promise<AnalyzeResponse> {
  const res = await fetch(`${API_BASE}/api/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (typeof data?.detail === "string") {
        detail = data.detail;
      }
    } catch {
      // ignore JSON parse error
    }
    throw new Error(detail);
  }

  return (await res.json()) as AnalyzeResponse;
}

export async function chatWithRepo(
  repoId: string,
  question: string
): Promise<ChatApiResponse> {
  const res = await fetch(`${API_BASE}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ repo_id: repoId, question }),
  });

  if (!res.ok) {
    let detail = `Chat request failed (${res.status})`;
    try {
      const data = await res.json();
      if (typeof data?.detail === "string") {
        detail = data.detail;
      }
    } catch {
      // ignore JSON parse error
    }
    throw new Error(detail);
  }

  return (await res.json()) as ChatApiResponse;
}

export async function fetchGuidedTour(repoId: string): Promise<TourResponse> {
  const res = await fetch(`${API_BASE}/api/repos/${encodeURIComponent(repoId)}/tour`);
  if (!res.ok) {
    throw new Error(`Failed to load guided tour (${res.status})`);
  }
  return (await res.json()) as TourResponse;
}
