from dataclasses import dataclass
from typing import Literal


@dataclass(frozen=True, slots=True)
class Principal:
    id: str
    role: Literal["owner", "user"]
