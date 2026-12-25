from __future__ import annotations

import logging
import re
from dataclasses import dataclass

import tree_sitter_python as tspython
from tree_sitter import Language, Node, Parser

from app.models import FileContent, GraphEdge

logger = logging.getLogger(__name__)

_PY_LANGUAGE = Language(tspython.language())
_TOKEN_RE = re.compile(r"[A-Za-z0-9_]{3,}")
_STOP_WORDS = {
    "the", "and", "for", "with", "this", "that", "from", "how", "does",
    "what", "where", "when", "why", "are", "was", "were", "have", "has",
    "into", "about", "file", "files", "code", "work", "works", "which",
    "handle", "handles",
}


@dataclass(frozen=True)
class CodeChunk:
    path: str
    symbol: str
    start_line: int
    end_line: int
    text: str


@dataclass(frozen=True)
class RetrievedFileContext:
    path: str
    chunks: list[CodeChunk]


def _extract_query_terms(question: str) -> list[str]:
    base = [
        t.lower()
        for t in _TOKEN_RE.findall(question)
        if t.lower() not in _STOP_WORDS
    ]
    expanded: list[str] = []
    seen: set[str] = set()
    for term in base:
        if term not in seen:
            seen.add(term)
            expanded.append(term)
        # Add simple stem prefixes so e.g. "completion" matches "shell_complete"
        for suffix in ("ation", "tion", "ing", "ers", "es", "ed", "s"):
            if term.endswith(suffix) and len(term) - len(suffix) >= 4:
                stem = term[: -len(suffix)]
                if stem not in seen:
                    seen.add(stem)
                    expanded.append(stem)
                break
    return expanded


def extract_code_chunks(path: str, content: str) -> list[CodeChunk]:
    """Use Tree-sitter to split a Python file into class and function/method chunks."""
    source_bytes = content.encode("utf-8", errors="replace")
    parser = Parser(_PY_LANGUAGE)
    tree = parser.parse(source_bytes)
    chunks: list[CodeChunk] = []

    def walk(node: Node, class_prefix: str = "") -> None:
        if node.type == "class_definition":
            name_node = node.child_by_field_name("name")
            cls_name = (
                source_bytes[name_node.start_byte : name_node.end_byte].decode("utf-8", errors="replace")
                if name_node is not None
                else "class"
            )
            # Add class header + docstring chunk (or full short class)
            text = source_bytes[node.start_byte : node.end_byte].decode("utf-8", errors="replace")
            if len(text) <= 2200:
                chunks.append(
                    CodeChunk(
                        path=path,
                        symbol=cls_name,
                        start_line=node.start_point[0] + 1,
                        end_line=node.end_point[0] + 1,
                        text=text,
                    )
                )
            else:
                # For large classes, extract individual methods so none are truncated
                body = node.child_by_field_name("body")
                if body is not None:
                    for child in body.children:
                        walk(child, class_prefix=f"{cls_name}.")
            return

        if node.type == "function_definition":
            name_node = node.child_by_field_name("name")
            fn_name = (
                source_bytes[name_node.start_byte : name_node.end_byte].decode("utf-8", errors="replace")
                if name_node is not None
                else "function"
            )
            text = source_bytes[node.start_byte : node.end_byte].decode("utf-8", errors="replace")
            chunks.append(
                CodeChunk(
                    path=path,
                    symbol=f"{class_prefix}{fn_name}",
                    start_line=node.start_point[0] + 1,
                    end_line=node.end_point[0] + 1,
                    text=text[:2500],
                )
            )
            return

        for child in node.children:
            walk(child, class_prefix=class_prefix)

    walk(tree.root_node)
    return chunks


def _score_text(text_lower: str, terms: list[str], weight: int) -> int:
    return sum(weight for t in terms if t in text_lower)


def retrieve_context(
    question: str,
    files: dict[str, FileContent],
    edges: list[GraphEdge],
    max_seeds: int = 5,
    max_total: int = 8,
    max_chunks_per_file: int = 3,
) -> list[RetrievedFileContext]:
    """
    Combine keyword search over file paths, AST symbol names, and function/class chunks
    with 1-hop import graph neighbors. Logs retrieved files and chunks.
    """
    if not files:
        return []

    terms = _extract_query_terms(question)
    file_scores: dict[str, int] = {}
    file_chunks_scored: dict[str, list[tuple[int, CodeChunk]]] = {}

    for path, fdata in files.items():
        path_score = _score_text(path.lower(), terms, weight=4)
        chunks = extract_code_chunks(path, fdata.content)
        scored_chunks: list[tuple[int, CodeChunk]] = []
        best_chunk_score = 0

        for ch in chunks:
            sym_score = _score_text(ch.symbol.lower(), terms, weight=5)
            body_score = _score_text(ch.text.lower(), terms, weight=1)
            c_score = sym_score + body_score
            if c_score > best_chunk_score:
                best_chunk_score = c_score
            scored_chunks.append((c_score, ch))

        # Fallback file-level content match in case top-level code outside functions matched
        raw_score = _score_text(fdata.content.lower(), terms, weight=1)
        total_score = path_score + best_chunk_score + (1 if raw_score > 0 and best_chunk_score == 0 else 0)
        if total_score > 0:
            file_scores[path] = total_score

        scored_chunks.sort(key=lambda item: (-item[0], item[1].start_line))
        file_chunks_scored[path] = scored_chunks

    seeds = [
        path for path, _ in sorted(file_scores.items(), key=lambda x: (-x[1], x[0]))[:max_seeds]
    ]

    if not seeds:
        degree: dict[str, int] = {p: 0 for p in files}
        for e in edges:
            if e.source in degree:
                degree[e.source] += 1
            if e.target in degree:
                degree[e.target] += 1
        seeds = [
            p for p, _ in sorted(degree.items(), key=lambda x: (-x[1], x[0]))[:max_seeds]
        ]

    selected_paths: list[str] = []
    seen: set[str] = set()

    def add_path(p: str) -> None:
        if p in files and p not in seen and len(selected_paths) < max_total:
            seen.add(p)
            selected_paths.append(p)

    for s in seeds:
        add_path(s)

    seed_set = set(seeds)
    for e in edges:
        if len(selected_paths) >= max_total:
            break
        if e.source in seed_set:
            add_path(e.target)
        if e.target in seed_set:
            add_path(e.source)

    results: list[RetrievedFileContext] = []
    for path in selected_paths:
        scored = file_chunks_scored.get(path, [])
        matching = [ch for sc, ch in scored if sc > 0][:max_chunks_per_file]
        if not matching:
            if scored:
                matching = [scored[0][1]]
            else:
                snippet = files[path].content[:2000]
                matching = [
                    CodeChunk(
                        path=path,
                        symbol="<module>",
                        start_line=1,
                        end_line=min(files[path].line_count, len(snippet.splitlines()) or 1),
                        text=snippet,
                    )
                ]
        results.append(RetrievedFileContext(path=path, chunks=matching))

    logger.info(
        "Retrieved %d files for question=%r: %s",
        len(results),
        question,
        [
            {
                "path": r.path,
                "chunks": [f"{c.symbol} (L{c.start_line}-{c.end_line})" for c in r.chunks],
            }
            for r in results
        ],
    )
    return results


def select_relevant_files(
    question: str,
    files: dict[str, FileContent],
    edges: list[GraphEdge],
    max_seeds: int = 5,
    max_total: int = 8,
) -> list[str]:
    """Compatibility helper returning just the retrieved file paths."""
    return [
        ctx.path
        for ctx in retrieve_context(
            question, files, edges, max_seeds=max_seeds, max_total=max_total
        )
    ]
