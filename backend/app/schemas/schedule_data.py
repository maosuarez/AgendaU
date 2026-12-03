"""Size-limited schedule_data for saved and shared schedules."""
import json
from typing import Annotated

from pydantic import AfterValidator

# A real ScheduleResponse is ~3-6 KB; 64 KiB leaves ample headroom.
MAX_SCHEDULE_DATA_BYTES = 64 * 1024


def _limit_size(value: dict) -> dict:
    size = len(json.dumps(value, separators=(",", ":"), ensure_ascii=False).encode("utf-8"))
    if size > MAX_SCHEDULE_DATA_BYTES:
        raise ValueError(f"schedule_data must be at most {MAX_SCHEDULE_DATA_BYTES // 1024} KiB")
    return value


# Request-side type: rejects oversized payloads with 422 before the handler runs.
ScheduleData = Annotated[dict, AfterValidator(_limit_size)]
