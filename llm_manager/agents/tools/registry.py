"""Tool registry for the Luminauto agent runtime."""

from __future__ import annotations

from typing import Dict, List, Optional

from llm_manager.agents.tools.base import Tool, ToolResult
from llm_manager.agents.tools.builtin import build_default_tools


class ToolRegistry:
    """A thread-safe-enough singleton registry of available tools."""

    _instance: Optional["ToolRegistry"] = None

    def __init__(self) -> None:
        self._tools: Dict[str, Tool] = {}

    @classmethod
    def get_instance(cls) -> "ToolRegistry":
        if cls._instance is None:
            cls._instance = build_default_registry()
        return cls._instance

    def register(self, tool: Tool) -> None:
        self._tools[tool.name] = tool

    def unregister(self, name: str) -> None:
        self._tools.pop(name, None)

    def get(self, name: str) -> Optional[Tool]:
        return self._tools.get(name)

    def all(self) -> List[Tool]:
        return list(self._tools.values())

    def names(self) -> List[str]:
        return list(self._tools.keys())

    def list_schemas(self) -> List[dict]:
        return [tool.schema() for tool in self._tools.values()]

    def catalog_prompt(self) -> str:
        """Human/model readable catalog injected into the agent system prompt."""
        blocks = []
        for tool in self._tools.values():
            props = tool.parameters.get("properties", {})
            args = ", ".join(
                f"{key}: {spec.get('type', 'any')}" for key, spec in props.items()
            ) or "argüman yok"
            blocks.append(f"- {tool.name}({args}): {tool.description}")
        return "\n".join(blocks)

    async def run(self, name: str, args: Optional[dict] = None) -> ToolResult:
        tool = self.get(name)
        if tool is None:
            return ToolResult(False, f"Bilinmeyen araç: {name}")
        return await tool.run(args)


def build_default_registry() -> ToolRegistry:
    registry = ToolRegistry()
    for tool in build_default_tools():
        registry.register(tool)
    return registry


_registry: Optional[ToolRegistry] = None


def default_registry() -> ToolRegistry:
    global _registry
    if _registry is None:
        _registry = build_default_registry()
    return _registry
