from typing import Literal

from pydantic import BaseModel


class AnalyzeRequest(BaseModel):
    url: str


class GraphNode(BaseModel):
    id: str
    path: str
    name: str
    parent_path: str
    node_type: Literal["folder", "file"]


class GraphEdge(BaseModel):
    id: str
    source: str
    target: str


class FileContent(BaseModel):
    path: str
    line_count: int
    content: str


class AnalyzeResponse(BaseModel):
    repo_id: str
    repo_url: str
    owner: str
    repo: str
    nodes: list[GraphNode]
    edges: list[GraphEdge]
    files: dict[str, FileContent] = {}


class ChatRequest(BaseModel):
    repo_id: str
    question: str


class ChatResponse(BaseModel):
    answer: str
    citations: list[str]


class TourStep(BaseModel):
    order: int
    path: str
    title: str
    what: str
    why: str
    symbols: list[str]


class TourResponse(BaseModel):
    repo_id: str
    cached: bool
    steps: list[TourStep]
