"""Per-run approval + cancellation registry for Luminauto (HITL)."""

from __future__ import annotations

import asyncio


class ApprovalBroker:
    def __init__(self) -> None:
        self._events: dict[tuple[str, str], asyncio.Event] = {}
        self._decisions: dict[tuple[str, str], bool] = {}
        self._cancelled: set[str] = set()

    async def wait(self, run_id: str, call_id: str, timeout: float = 300.0) -> bool | None:
        key = (run_id, call_id)
        if key in self._decisions:
            return self._decisions[key]
        event = self._events.setdefault(key, asyncio.Event())
        try:
            await asyncio.wait_for(event.wait(), timeout=timeout)
        except asyncio.TimeoutError:
            return None
        return self._decisions.get(key)

    def resolve(self, run_id: str, call_id: str, approved: bool) -> None:
        key = (run_id, call_id)
        self._decisions[key] = bool(approved)
        self._events.setdefault(key, asyncio.Event()).set()

    def cancel(self, run_id: str) -> None:
        self._cancelled.add(run_id)
        for (rid, _cid), event in list(self._events.items()):
            if rid == run_id:
                self._decisions[(rid, _cid)] = False
                event.set()

    def is_cancelled(self, run_id: str) -> bool:
        return run_id in self._cancelled

    def clear(self, run_id: str) -> None:
        self._cancelled.discard(run_id)
        for key in [k for k in self._events if k[0] == run_id]:
            self._events.pop(key, None)
        for key in [k for k in self._decisions if k[0] == run_id]:
            self._decisions.pop(key, None)


_broker = ApprovalBroker()


def get_approval_broker() -> ApprovalBroker:
    return _broker
