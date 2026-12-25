from __future__ import annotations

import os
from pathlib import Path

import tree_sitter_python as tspython
from tree_sitter import Language, Node, Parser

from app.models import FileContent, GraphEdge, GraphNode

_PY_LANGUAGE = Language(tspython.language())
_SKIP_DIRS = {".git", "__pycache__", ".venv", "venv", ".tox", ".mypy_cache", ".pytest_cache", "node_modules"}


def _node_text(node: Node, source: bytes) -> str:
    return source[node.start_byte : node.end_byte].decode("utf-8", errors="replace")


def _extract_imports(source: bytes, parser: Parser) -> list[tuple[int, str, list[tuple[str, str]]]]:
    """
    Statically parse Python source bytes with Tree-sitter.
    Returns a list of (relative_level, module_path, imported_symbols):
      where imported_symbols is a list of (original_name, local_alias_name).
      - `import a.b, c` -> (0, "a.b", []), (0, "c", [])
      - `from pkg.sub import x, y as z` -> (0, "pkg.sub", [("x", "x"), ("y", "z")])
      - `from .helper import run` -> (1, "helper", [("run", "run")])
      - `from .. import utils` -> (2, "", [("utils", "utils")])
    """
    tree = parser.parse(source)
    imports: list[tuple[int, str, list[tuple[str, str]]]] = []

    def walk(node: Node) -> None:
        if node.type == "import_statement":
            for child in node.children:
                if child.type == "dotted_name":
                    imports.append((0, _node_text(child, source), []))
                elif child.type == "aliased_import":
                    name_node = child.child_by_field_name("name")
                    if name_node is not None:
                        imports.append((0, _node_text(name_node, source), []))
            return

        if node.type == "import_from_statement":
            level = 0
            module_name = ""
            imported_symbols: list[tuple[str, str]] = []
            seen_import_kw = False

            for child in node.children:
                if child.type == "import":
                    seen_import_kw = True
                elif child.type == "relative_import":
                    for sub in child.children:
                        if sub.type == "import_prefix":
                            level = _node_text(sub, source).count(".")
                        elif sub.type == "dotted_name":
                            module_name = _node_text(sub, source)
                elif child.type == "dotted_name":
                    text = _node_text(child, source)
                    if not seen_import_kw and not module_name:
                        module_name = text
                    else:
                        imported_symbols.append((text, text))
                elif child.type == "aliased_import":
                    name_node = child.child_by_field_name("name")
                    alias_node = child.child_by_field_name("alias")
                    if name_node is not None:
                        orig = _node_text(name_node, source)
                        alias = _node_text(alias_node, source) if alias_node is not None else orig
                        imported_symbols.append((orig, alias))

            imports.append((level, module_name, imported_symbols))
            return

        for child in node.children:
            walk(child)

    walk(tree.root_node)
    return imports


def _find_package_roots(known_files: set[str]) -> list[str]:
    """
    Detect import roots: repo root "" plus any non-package parent directory
    containing packages (e.g., "src" in src-layout repos).
    """
    roots: list[str] = [""]
    for path in sorted(known_files):
        if path.endswith("/__init__.py"):
            pkg_dir = path[: -len("/__init__.py")]
            parent = pkg_dir.rsplit("/", 1)[0] if "/" in pkg_dir else ""
            if parent and f"{parent}/__init__.py" not in known_files and parent not in roots:
                roots.append(parent)
    return roots


def _resolve_direct_targets(
    current_file: str,
    level: int,
    module_name: str,
    imported_symbols: list[tuple[str, str]],
    known_files: set[str],
    package_roots: list[str],
) -> tuple[list[str], dict[str, list[str]]]:
    """
    Resolve an import statement to known repo-relative .py file paths.
    Returns (resolved_paths, init_symbol_lookups) where init_symbol_lookups maps
    an __init__.py path to the symbol names imported from it.
    """
    candidates: list[str] = []
    init_lookups: dict[str, list[str]] = {}

    def mod_to_paths(mod: str, prefix: str) -> list[str]:
        mod_rel = mod.replace(".", "/") if mod else ""
        joined = "/".join(p for p in (prefix, mod_rel) if p)
        if not joined:
            return []
        return [f"{joined}.py", f"{joined}/__init__.py"]

    if level > 0:
        parts = current_file.split("/")[:-1]
        up = level - 1
        if up > len(parts):
            return [], {}
        base_parts = parts[: len(parts) - up] if up > 0 else parts
        base_prefix = "/".join(base_parts)
        prefixes = [base_prefix]
    else:
        prefixes = package_roots

    for prefix in prefixes:
        if module_name:
            mod_cands = mod_to_paths(module_name, prefix)
            candidates.extend(mod_cands)
            init_cand = f"{prefix + '/' if prefix else ''}{module_name.replace('.', '/')}/__init__.py"
            if init_cand in known_files and imported_symbols:
                init_lookups.setdefault(init_cand, []).extend(orig for orig, _ in imported_symbols)
            for orig, _ in imported_symbols:
                candidates.extend(mod_to_paths(f"{module_name}.{orig}", prefix))
        else:
            for orig, _ in imported_symbols:
                candidates.extend(mod_to_paths(orig, prefix))
            # Relative `from . import SYM` / `from .. import SYM` can reference symbols in __init__.py
            if level > 0 and prefix:
                init_cand = f"{prefix}/__init__.py"
                if init_cand in known_files:
                    candidates.append(init_cand)
                    init_lookups.setdefault(init_cand, []).extend(orig for orig, _ in imported_symbols)

    resolved: list[str] = []
    for cand in candidates:
        if cand in known_files and cand != current_file and cand not in resolved:
            resolved.append(cand)
    return resolved, init_lookups


def parse_python_repo(
    repo_root: Path,
) -> tuple[list[GraphNode], list[GraphEdge], dict[str, FileContent]]:
    """
    Walk repo_root without following symlinks, parse .py files with Tree-sitter,
    and return folder/file nodes and import edges. Never executes repo code.
    """
    resolved_root = repo_root.resolve()
    py_files: list[str] = []
    folders: set[str] = set()

    for dirpath, dirnames, filenames in os.walk(repo_root, followlinks=False):
        current_dir = Path(dirpath)
        safe_dirnames: list[str] = []
        for d in sorted(dirnames):
            if d in _SKIP_DIRS:
                continue
            cand_dir = current_dir / d
            if cand_dir.is_symlink():
                continue
            try:
                if not cand_dir.resolve().is_relative_to(resolved_root):
                    continue
            except OSError:
                continue
            safe_dirnames.append(d)
        dirnames[:] = safe_dirnames

        for fname in sorted(filenames):
            if not fname.endswith(".py"):
                continue
            fpath = current_dir / fname
            if fpath.is_symlink():
                continue
            try:
                if not fpath.resolve().is_relative_to(resolved_root):
                    continue
            except OSError:
                continue

            rel_path = fpath.relative_to(repo_root).as_posix()
            py_files.append(rel_path)

            parent = Path(rel_path).parent
            while str(parent) != ".":
                folders.add(parent.as_posix())
                parent = parent.parent

    nodes: list[GraphNode] = []
    for folder in sorted(folders):
        p = Path(folder)
        parent_path = "" if str(p.parent) == "." else p.parent.as_posix()
        nodes.append(
            GraphNode(
                id=folder,
                path=folder,
                name=p.name,
                parent_path=parent_path,
                node_type="folder",
            )
        )

    for py_file in sorted(py_files):
        p = Path(py_file)
        parent_path = "" if str(p.parent) == "." else p.parent.as_posix()
        nodes.append(
            GraphNode(
                id=py_file,
                path=py_file,
                name=p.name,
                parent_path=parent_path,
                node_type="file",
            )
        )

    known_files = set(py_files)
    package_roots = _find_package_roots(known_files)
    files: dict[str, FileContent] = {}
    parsed_imports: dict[str, list[tuple[int, str, list[tuple[str, str]]]]] = {}
    parser = Parser(_PY_LANGUAGE)

    # Pass 1: Read files and extract AST imports
    for py_file in sorted(py_files):
        fpath = repo_root / py_file
        try:
            file_size = fpath.lstat().st_size
        except OSError:
            continue
        if file_size > 2 * 1024 * 1024:
            with open(fpath, "rb") as f:
                source_bytes = f.read(200_000)
        else:
            source_bytes = fpath.read_bytes()
        text = source_bytes.decode("utf-8", errors="replace")
        files[py_file] = FileContent(
            path=py_file,
            line_count=len(text.splitlines()),
            content=text[:200_000],
        )
        parsed_imports[py_file] = _extract_imports(source_bytes, parser)

    # Pass 2: Build __init__.py re-export table: init_path -> {local_symbol: set[target_file]}
    reexports: dict[str, dict[str, set[str]]] = {}
    for py_file, imp_list in parsed_imports.items():
        if not py_file.endswith("/__init__.py") and py_file != "__init__.py":
            continue
        sym_map = reexports.setdefault(py_file, {})
        for level, module_name, imported_symbols in imp_list:
            direct_targets, _ = _resolve_direct_targets(
                current_file=py_file,
                level=level,
                module_name=module_name,
                imported_symbols=imported_symbols,
                known_files=known_files,
                package_roots=package_roots,
            )
            for orig, alias in imported_symbols:
                for target in direct_targets:
                    sym_map.setdefault(alias, set()).add(target)

    def follow_reexports(init_path: str, symbol: str, visited: set[tuple[str, str]]) -> list[str]:
        key = (init_path, symbol)
        if key in visited:
            return []
        visited.add(key)
        out: list[str] = []
        for target in sorted(reexports.get(init_path, {}).get(symbol, ())):
            out.append(target)
            if target.endswith("/__init__.py") or target == "__init__.py":
                out.extend(follow_reexports(target, symbol, visited))
        return out

    # Pass 3: Resolve all imports including transitive __init__.py re-exports
    edges: list[GraphEdge] = []
    seen_edges: set[tuple[str, str]] = set()

    for py_file in sorted(parsed_imports.keys()):
        for level, module_name, imported_symbols in parsed_imports[py_file]:
            direct_targets, init_lookups = _resolve_direct_targets(
                current_file=py_file,
                level=level,
                module_name=module_name,
                imported_symbols=imported_symbols,
                known_files=known_files,
                package_roots=package_roots,
            )
            all_targets = list(direct_targets)
            for init_path, syms in init_lookups.items():
                for sym in syms:
                    for re_target in follow_reexports(init_path, sym, set()):
                        if re_target != py_file and re_target not in all_targets:
                            all_targets.append(re_target)

            for target in all_targets:
                pair = (py_file, target)
                if pair not in seen_edges:
                    seen_edges.add(pair)
                    edges.append(
                        GraphEdge(
                            id=f"{py_file}->{target}",
                            source=py_file,
                            target=target,
                        )
                    )

    return nodes, edges, files
