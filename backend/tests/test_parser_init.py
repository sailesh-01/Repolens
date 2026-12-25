from pathlib import Path

from app.services.parser_python import parse_python_repo


def test_resolves_absolute_relative_and_reexported_init_imports(tmp_path: Path):
    # Create a src-layout Python package with __init__.py re-exports
    src_pkg = tmp_path / "src" / "mypkg"
    sub_pkg = src_pkg / "sub"
    tests_dir = tmp_path / "tests"
    sub_pkg.mkdir(parents=True)
    tests_dir.mkdir(parents=True)

    (src_pkg / "__init__.py").write_text(
        'PKG_VERSION = "1.0"\nfrom .core import Engine\n',
        encoding="utf-8",
    )
    (src_pkg / "core.py").write_text(
        "class Engine:\n    pass\n",
        encoding="utf-8",
    )
    (sub_pkg / "__init__.py").write_text("", encoding="utf-8")
    (sub_pkg / "worker.py").write_text(
        "from .. import PKG_VERSION\n",
        encoding="utf-8",
    )
    (tests_dir / "test_app.py").write_text(
        "import mypkg\nfrom mypkg import Engine\n",
        encoding="utf-8",
    )

    _, edges, _ = parse_python_repo(tmp_path)
    edge_pairs = {(e.source, e.target) for e in edges}

    # 1. Re-export inside src/mypkg/__init__.py -> src/mypkg/core.py
    assert ("src/mypkg/__init__.py", "src/mypkg/core.py") in edge_pairs

    # 2. Absolute import through src/ layout: tests/test_app.py -> src/mypkg/__init__.py
    assert ("tests/test_app.py", "src/mypkg/__init__.py") in edge_pairs

    # 3. Re-exported symbol import: tests/test_app.py (from mypkg import Engine) -> src/mypkg/core.py
    assert ("tests/test_app.py", "src/mypkg/core.py") in edge_pairs

    # 4. Relative import of symbol in parent __init__.py: src/mypkg/sub/worker.py -> src/mypkg/__init__.py
    assert ("src/mypkg/sub/worker.py", "src/mypkg/__init__.py") in edge_pairs
