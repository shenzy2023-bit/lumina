"""
GitHub Repository and File Explorer.
Automatically extracts GitHub links from user prompts, retrieves repo metadata,
README documentation, or source file contents via public endpoints.
"""

from __future__ import annotations

import asyncio
import base64
import logging
import re
from typing import Any, Optional
import requests

logger = logging.getLogger(__name__)

# Matches:
# https://github.com/owner/repo
# https://github.com/owner/repo/blob/branch/path/to/file.ext
# https://github.com/owner/repo/tree/branch/path
GITHUB_URL_PATTERN = re.compile(
    r"https?://github\.com/([a-zA-Z0-9_.-]+)/([a-zA-Z0-9_.-]+)(?:/(?:blob|tree)/([^/\s]+)/([^\s#?]+))?",
    re.IGNORECASE,
)


def extract_github_targets(text: str) -> list[dict[str, str]]:
    """Extract unique GitHub repo or file references from text."""
    if not text:
        return []
    
    matches = GITHUB_URL_PATTERN.findall(text)
    targets = []
    seen = set()

    for match in matches:
        owner, repo, ref, path = match
        repo = repo.removesuffix(".git")
        key = (owner.lower(), repo.lower(), (ref or "").lower(), (path or "").lower())
        if key in seen:
            continue
        seen.add(key)
        targets.append({
            "owner": owner,
            "repo": repo,
            "ref": ref or "HEAD",
            "path": path or "",
        })
    return targets


def _fetch_sync(target: dict[str, str], timeout: float = 3.0) -> Optional[str]:
    """Synchronous network fetch with timeout for executor."""
    owner = target["owner"]
    repo = target["repo"]
    ref = target.get("ref") or "HEAD"
    path = target.get("path") or ""

    headers = {
        "User-Agent": "Lumina-AI-Assistant/1.0",
        "Accept": "application/vnd.github.v3+json",
    }

    try:
        # Case 1: Specific file requested
        if path:
            raw_url = f"https://raw.githubusercontent.com/{owner}/{repo}/{ref}/{path}"
            resp = requests.get(raw_url, headers={"User-Agent": "Lumina-AI-Assistant/1.0"}, timeout=timeout)
            if resp.status_code == 200:
                content = resp.text[:10000]
                return f"[SİSTEM: GITHUB DOSYASI - {owner}/{repo}/{path}]\n```\n{content}\n```"

        # Case 2: Repository info & README requested
        meta_url = f"https://api.github.com/repos/{owner}/{repo}"
        resp = requests.get(meta_url, headers=headers, timeout=timeout)
        if resp.status_code != 200:
            # Fallback direct raw README fetch if API is rate limited
            raw_readme_url = f"https://raw.githubusercontent.com/{owner}/{repo}/HEAD/README.md"
            r_resp = requests.get(raw_readme_url, headers={"User-Agent": "Lumina-AI-Assistant/1.0"}, timeout=timeout)
            if r_resp.status_code == 200:
                return f"[SİSTEM: GITHUB REPO ÖZETİ - {owner}/{repo}]\n{r_resp.text[:6000]}"
            return None

        repo_data = resp.json()
        desc = repo_data.get("description") or "Açıklama yok"
        stars = repo_data.get("stargazers_count", 0)
        forks = repo_data.get("forks_count", 0)
        lang = repo_data.get("language") or "Bilinmiyor"
        default_branch = repo_data.get("default_branch", "main")

        summary_parts = [
            f"[SİSTEM: GITHUB REPO BİLGİSİ - {owner}/{repo}]",
            f"Açıklama: {desc}",
            f"Yıldız: ⭐ {stars} | Fork: 🍴 {forks} | Ana Dil: {lang} | Varsayılan Dal: {default_branch}",
        ]

        # Fetch README
        readme_url = f"https://api.github.com/repos/{owner}/{repo}/readme"
        readme_resp = requests.get(readme_url, headers=headers, timeout=timeout)
        if readme_resp.status_code == 200:
            readme_data = readme_resp.json()
            if readme_data.get("content"):
                try:
                    decoded = base64.b64decode(readme_data["content"]).decode("utf-8", errors="ignore")
                    summary_parts.append(f"\nREADME.md İçeriği:\n{decoded[:6000]}")
                except Exception as b64_err:
                    logger.debug("Failed to decode readme base64: %s", b64_err)
        else:
            # Fallback raw readme
            raw_readme_url = f"https://raw.githubusercontent.com/{owner}/{repo}/{default_branch}/README.md"
            r_resp = requests.get(raw_readme_url, headers={"User-Agent": "Lumina-AI-Assistant/1.0"}, timeout=timeout)
            if r_resp.status_code == 200:
                summary_parts.append(f"\nREADME.md İçeriği:\n{r_resp.text[:6000]}")

        return "\n".join(summary_parts)

    except Exception as exc:
        logger.info("GitHub context fetch skipped for %s/%s: %s", owner, repo, exc)
        return None


async def fetch_github_context(target: dict[str, str], timeout: float = 3.5) -> Optional[str]:
    """Fetch GitHub context asynchronously."""
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(None, _fetch_sync, target, timeout)
