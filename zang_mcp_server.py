"""Private stdio MCP server for a trusted local ZANG checkout.

Use the Python MCP SDK v1: pip install 'mcp>=1,<2'.
Run: python zang_mcp_server.py. Configure the MCP client to launch that command.
The build tool executes this checkout's npm build script.
"""

import json
import os
import re
import stat
import subprocess
import tempfile
import threading
from pathlib import Path, PurePosixPath, PureWindowsPath
from zipfile import ZIP_DEFLATED, ZipFile

from mcp.server.fastmcp import FastMCP

PROJECT_ROOT = Path(__file__).resolve().parent
NOTES_FILENAME = "zang_dev_notes.json"
mcp = FastMCP("ZANG-Dev-Tools")

_IGNORED = {
    "node_modules", ".git", "dist", "dist-ssr", "build", ".vercel",
    "__pycache__", ".venv", "venv", ".pytest_cache", ".mypy_cache",
    ".ruff_cache", ".ssh", ".aws", ".gnupg", ".supabase", ".netrc",
    ".npmrc", ".pypirc", ".git-credentials", ".ds_store", ".coverage",
}
_CODE_EXTENSIONS = {".ts", ".tsx", ".js", ".jsx", ".json", ".sql", ".css", ".html", ".md", ".toml"}
_PRIVATE_EXTENSIONS = {".pem", ".key", ".p12", ".pfx", ".keystore", ".jks"}
_PRIVATE_STEMS = {"credentials", "secrets", "service-account", "service_account", "id_rsa", "id_ed25519"}
_MAX_TEXT_BYTES = 1_048_576
_MAX_SEARCH_RESULTS = 100
_NOTES_LOCK = threading.Lock()


def _blocked(name: str) -> bool:
    name = name.rstrip(" .").casefold()
    path = PurePosixPath(name)
    return (
        not name
        or name in _IGNORED
        or name.startswith((".env", ".zang-mcp-"))
        or path.suffix in _PRIVATE_EXTENSIONS
        or path.stem in _PRIVATE_STEMS
    )


def _is_link(path: Path) -> bool:
    return path.is_symlink() or getattr(path, "is_junction", lambda: False)()


def _safe_path(file_path: str) -> Path:
    """Resolve a relative path while rejecting protected paths and links."""
    windows_path = PureWindowsPath(file_path)
    normalized = PurePosixPath(file_path.replace("\\", "/"))
    if windows_path.anchor or normalized.is_absolute() or not normalized.parts:
        raise ValueError("A repository-relative path is required")

    candidate = PROJECT_ROOT
    for part in normalized.parts:
        if part == ".." or ":" in part or PureWindowsPath(part).is_reserved() or _blocked(part):
            raise ValueError("Path is outside the allowed repository files")
        candidate = candidate / part
        if _is_link(candidate):
            raise ValueError("Symbolic links and junctions are excluded")

    resolved = candidate.resolve()
    if not resolved.is_relative_to(PROJECT_ROOT) or resolved == PROJECT_ROOT:
        raise ValueError("Path is outside the repository")
    if any(_blocked(part) for part in resolved.relative_to(PROJECT_ROOT).parts):
        raise ValueError("Protected path")
    return resolved


def _walk(directory: Path, *, max_depth: int | None = None, depth: int = 1):
    if max_depth is not None and depth > max_depth:
        return
    for path in sorted(directory.iterdir(), key=lambda entry: entry.name.casefold()):
        if _blocked(path.name) or path.name.casefold() == NOTES_FILENAME or _is_link(path):
            continue
        if path.is_dir():
            yield path, True, depth
            yield from _walk(path, max_depth=max_depth, depth=depth + 1)
        elif path.is_file():
            yield path, False, depth


def _read_text(path: Path) -> str:
    if not path.is_file():
        raise ValueError("Expected a regular file")
    with path.open("rb") as file:
        content = file.read(_MAX_TEXT_BYTES + 1)
    if len(content) > _MAX_TEXT_BYTES:
        raise ValueError("File exceeds the 1 MiB text limit")
    if b"\x00" in content:
        raise ValueError("Binary files cannot be read as text")
    return content.decode("utf-8")


def _write_text(path: Path, content: str) -> None:
    data = content.encode("utf-8")
    if len(data) > _MAX_TEXT_BYTES or b"\x00" in data:
        raise ValueError("Only UTF-8 text up to 1 MiB can be written")
    if path.exists() and not path.is_file():
        raise ValueError("Expected a regular file")
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary_path = tempfile.mkstemp(prefix=".zang-mcp-", dir=path.parent)
    temporary = Path(temporary_path)
    try:
        with os.fdopen(fd, "wb") as file:
            file.write(data)
        if path.exists() and os.name != "nt":
            temporary.chmod(stat.S_IMODE(path.stat().st_mode))
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)


@mcp.tool()
def get_project_structure(max_depth: int = 3) -> str:
    """Show the directory tree, excluding generated directories and private files."""
    if not 0 <= max_depth <= 12:
        raise ValueError("max_depth must be between 0 and 12")
    lines = [PROJECT_ROOT.name + "/"]
    for index, (path, is_directory, depth) in enumerate(_walk(PROJECT_ROOT, max_depth=max_depth)):
        if index == 2000:
            lines.append("… (tree truncated)")
            break
        lines.append("  " * depth + path.name + ("/" if is_directory else ""))
    return "\n".join(lines)


@mcp.tool()
def read_file(file_path: str) -> str:
    """Read a supported text file within the repository."""
    return _read_text(_safe_path(file_path))


@mcp.tool()
def write_file(file_path: str, content: str) -> str:
    """Replace or create a text file within the repository."""
    path = _safe_path(file_path)
    _write_text(path, content)
    return path.relative_to(PROJECT_ROOT).as_posix()


_SECRET_LINE = re.compile(
    r"-----BEGIN [A-Z ]*PRIVATE KEY-----|"
    r"\b(?:sk-(?:proj-)?[a-zA-Z0-9_-]{20,}|(?:sk|rk)_(?:live|test)_[a-zA-Z0-9]{12,}|"
    r"gh[pousr]_[a-zA-Z0-9]{20,}|github_pat_[a-zA-Z0-9_]{20,}|"
    r"sb_(?:secret|publishable)_[a-zA-Z0-9_-]{12,}|"
    r"eyJ[a-zA-Z0-9_-]+\.eyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+)"
)


@mcp.tool()
def search_in_code(query: str) -> list[str]:
    """Find up to 100 literal, case-insensitive matches in source files."""
    if not query.strip() or len(query) > 256:
        raise ValueError("Supply a non-empty query of at most 256 characters")
    needle = query.casefold()
    matches: list[str] = []
    for path, is_directory, _ in _walk(PROJECT_ROOT):
        if is_directory or path.suffix.casefold() not in _CODE_EXTENSIONS:
            continue
        try:
            content = _read_text(_safe_path(path.relative_to(PROJECT_ROOT).as_posix()))
        except (OSError, ValueError):
            continue
        # Never return matching lines from files containing recognizable credentials.
        if _SECRET_LINE.search(content):
            continue
        for line_number, line in enumerate(content.splitlines(), 1):
            if needle in line.casefold():
                matches.append(f"{path.relative_to(PROJECT_ROOT).as_posix()}:{line_number}: {line.strip()[:400]}")
                if len(matches) == _MAX_SEARCH_RESULTS:
                    return matches
    return matches


@mcp.tool()
def run_typecheck_and_build() -> dict:
    """Run the checkout's npm build script and return its exit code and output."""
    npm = "npm.cmd" if os.name == "nt" else "npm"
    command = [npm, "run", "build"]
    try:
        completed = subprocess.run(
            command, cwd=PROJECT_ROOT, capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=180, check=False,
        )
    except subprocess.TimeoutExpired:
        return {"command": command, "ok": False, "error": "Build timed out after 180 seconds"}
    except FileNotFoundError:
        return {"command": command, "ok": False, "error": "npm was not found on PATH"}
    return {
        "command": command,
        "ok": completed.returncode == 0,
        "exit_code": completed.returncode,
        "stdout": _SECRET_LINE.sub("[redacted]", completed.stdout)[-12000:],
        "stderr": _SECRET_LINE.sub("[redacted]", completed.stderr)[-12000:],
    }


@mcp.tool()
def check_supabase_status() -> dict:
    """List SQL migrations and Edge Function entrypoints in this checkout."""
    migrations = _safe_path("supabase/migrations")
    functions = _safe_path("supabase/functions")
    return {
        "migrations": [
            path.name for path, is_directory, _ in _walk(migrations, max_depth=1)
            if not is_directory and path.suffix == ".sql"
        ] if migrations.is_dir() else [],
        "edge_functions": [
            path.name for path, is_directory, _ in _walk(functions, max_depth=1)
            if is_directory and not path.name.startswith("_")
            and not _is_link(path / "index.ts") and (path / "index.ts").is_file()
        ] if functions.is_dir() else [],
    }


def _load_notes() -> dict[str, str]:
    path = _safe_path(NOTES_FILENAME)
    if not path.exists():
        return {}
    notes = json.loads(_read_text(path))
    if not isinstance(notes, dict) or not all(isinstance(value, str) for value in notes.values()):
        raise ValueError("Invalid development notes file")
    return notes


@mcp.tool()
def add_dev_note(title: str, text: str) -> str:
    """Save a local note by title. Reusing a title updates that note."""
    title = title.strip()
    if not title or len(title) > 200:
        raise ValueError("Note title must contain 1 to 200 characters")
    with _NOTES_LOCK:
        notes = _load_notes()
        notes[title] = text
        _write_text(_safe_path(NOTES_FILENAME), json.dumps(notes, ensure_ascii=False, indent=2) + "\n")
    return title


@mcp.tool()
def list_dev_notes() -> list[str]:
    """List local note titles."""
    with _NOTES_LOCK:
        return sorted(_load_notes(), key=str.casefold)


@mcp.tool()
def get_dev_note(title: str) -> str | None:
    """Read a local note, returning null if the title was not found."""
    with _NOTES_LOCK:
        return _load_notes().get(title.strip())


@mcp.tool()
def create_release_zip(version: str = "rc") -> str:
    """Write a new local ZIP next to the repository, excluding private and generated files."""
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,63}", version) or ".." in version:
        raise ValueError("Version must be a simple name of up to 64 characters")
    archive = PROJECT_ROOT.parent / f"zang-app-{version}.zip"
    with archive.open("xb") as output:
        try:
            with ZipFile(output, "w", compression=ZIP_DEFLATED) as zip_file:
                for path, is_directory, _ in _walk(PROJECT_ROOT):
                    if not is_directory and path.suffix.casefold() != ".zip":
                        relative = path.relative_to(PROJECT_ROOT).as_posix()
                        zip_file.write(_safe_path(relative), relative)
        except BaseException:
            output.close()
            archive.unlink(missing_ok=True)
            raise
    return str(archive)


@mcp.tool()
def get_current_status() -> dict:
    """Count TypeScript files, SQL migrations, and local development notes."""
    return {
        "typescript_files": sum(
            1 for path, is_directory, _ in _walk(PROJECT_ROOT)
            if not is_directory and path.suffix.casefold() in {".ts", ".tsx"}
        ),
        "supabase_migrations": len(check_supabase_status()["migrations"]),
        "dev_notes": len(list_dev_notes()),
    }


if __name__ == "__main__":
    if os.environ.get("VERCEL"):
        raise SystemExit("ZANG-Dev-Tools runs only in a local checkout.")
    mcp.run(transport="stdio")
