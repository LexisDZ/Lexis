from __future__ import annotations

import argparse
import json

from app.services.vector_memory import VectorMemory
from app.services.word_service import bootstrap_vector_memory


def main() -> None:
    parser = argparse.ArgumentParser(description="Local MCP-style vector memory search for Lexis.")
    parser.add_argument("query", nargs="?", default="ielts academic evidence")
    parser.add_argument("--kind", choices=["word", "mistake"], default=None)
    parser.add_argument("--limit", type=int, default=5)
    args = parser.parse_args()

    bootstrap_vector_memory()
    results = VectorMemory().search(args.query, kind=args.kind, limit=args.limit)
    print(json.dumps({"data": results}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
