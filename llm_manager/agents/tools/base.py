"""Core Tool abstractions for the Luminauto agent runtime."""

from __future__ import annotations

from dataclasses import dataclass
from enum import Enum
from typing import Any, Awaitable, Callable, Dict, Optional


class RiskLevel(str, Enum):
    """How dangerous a tool invocation is.

    ``SAFE`` tools run automatically. ``CONFIRM`` tools only run when the
    user enabled auto-approval, otherwise they are reported back to the model
    as requiring approval.
    """

    SAFE = "safe"
    CONFIRM = "confirm"


@dataclass
class ToolResult:
    ok: bool
    text: str
    data: Optional[Dict[str, Any]] = None


ToolHandler = Callable[..., Awaitable[ToolResult]]


@dataclass
class Tool:
    name: str
    description: str
    parameters: Dict[str, Any]
    handler: ToolHandler
    risk: RiskLevel = RiskLevel.SAFE
    category: str = "general"

    async def run(self, args: Optional[Dict[str, Any]] = None) -> ToolResult:
        payload = dict(args or {})
        try:
            return await self.handler(**payload)
        except TypeError as exc:
            return ToolResult(False, f"Geçersiz araç argümanları: {exc}")
        except Exception as exc:  # pragma: no cover - defensive
            return ToolResult(False, f"Araç hatası: {exc}")

    def schema(self) -> Dict[str, Any]:
        return {
            "name": self.name,
            "description": self.description,
            "parameters": self.parameters,
            "risk": self.risk.value,
            "category": self.category,
        }


def ok(text: str, **data: Any) -> ToolResult:
    return ToolResult(True, text, data or None)


def fail(text: str, **data: Any) -> ToolResult:
    return ToolResult(False, text, data or None)
