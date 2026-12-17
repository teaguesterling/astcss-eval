"""Scorer guards. Tiny fixtures and a stubbed engine: no GPU, no sitting_duck binary.

Each test states the intent it protects (see findings 1-3 of the 2026-12-17 suite review):
  a. a retired pair must leave every count and denominator;
  b. scoring on an engine that is not the pin must stop, loudly;
  c. an exact-string answer on a reference that no longer reproduces is a stale reference,
     and must fail scoring, not score as a silent miss.
"""
import hashlib
import json
import os
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import qualify as Q  # noqa: E402
import verify as V  # noqa: E402


def _digest(nodes):
    return hashlib.sha256(",".join(nodes).encode()).hexdigest()


def _pair(pid, css, nodes):
    return {"id": pid, "tier": 1, "css": css, "fixture": "py-variety", "nl": pid,
            "reference": {"sha256": _digest(nodes)}, "distractors": []}


def _write(path, rows):
    with open(path, "w") as fh:
        for r in rows:
            fh.write(json.dumps(r) + "\n")


@pytest.fixture
def suite(tmp_path, monkeypatch):
    (tmp_path / "pairs").mkdir()
    _write(tmp_path / "pairs" / "accepted-b1.jsonl",
           [_pair("p-live", ".fn", ["1", "2"]), _pair("p-old", ".class", ["9"])])
    _write(tmp_path / "pairs" / "retired.jsonl",
           [{"id": "p-old", "retired": "2026-12-17", "css": ".class", "reason": "stale"}])
    monkeypatch.setattr(Q, "HERE", str(tmp_path))
    monkeypatch.setattr(Q, "PAIRS_DIR", None)
    return tmp_path


def test_retired_pair_leaves_every_count_and_denominator(suite, monkeypatch):
    pairs = Q.load_pairs()
    assert [p["id"] for p in pairs] == ["p-live"]
    # A run made before the retirement still holds an answer for the retired id.
    out = suite / "run"
    out.mkdir()
    _write(out / "responses.jsonl", [
        {"model": "m", "id": "p-live", "prediction": ".fn", "latency_s": 1, "thinking": "-"},
        {"model": "m", "id": "p-old", "prediction": ".class", "latency_s": 1, "thinking": "-"}])
    monkeypatch.setattr(Q.V, "execute", lambda qs: {q[0]: {"nodes": ["1", "2"]} for q in qs})
    summary = Q.rescore(str(out), {p["id"]: p for p in pairs})
    assert summary[0]["n"] == 1 and summary[0]["exec_match"] == 1
    assert "p-old" not in (out / "scores.jsonl").read_text()


def test_engine_that_is_not_the_pin_stops_scoring(tmp_path, monkeypatch):
    ext = tmp_path / "build/release/extension/sitting_duck/sitting_duck.duckdb_extension"
    ext.parent.mkdir(parents=True)
    ext.write_bytes(b"not the pinned extension")
    monkeypatch.setattr(V, "SD", str(tmp_path))          # SITTING_DUCK pointing elsewhere
    monkeypatch.setattr(V, "EXT", str(ext))
    monkeypatch.setenv("ASTCSS_ENGINE_CACHE", "0")
    with pytest.raises(RuntimeError, match="pinned engine mismatch"):
        V.execute([("q0", "py-variety", ".fn")])


def test_exact_answer_on_a_fresh_reference_is_a_match(monkeypatch):
    p = _pair("p1", ".fn", ["1", "2"])
    monkeypatch.setattr(Q.V, "execute", lambda qs: {q[0]: {"nodes": ["1", "2"]} for q in qs})
    (r,) = Q.score([{"model": "m", "id": "p1", "prediction": ".fn"}], {"p1": p})
    assert r["exact"] and r["exec_match"]


def test_exact_answer_on_a_stale_reference_fails_loudly(monkeypatch):
    p = _pair("p1", ".fn", ["1", "2", "3"])             # frozen with 3 nodes; engine now gives 2
    monkeypatch.setattr(Q.V, "execute", lambda qs: {q[0]: {"nodes": ["1", "2"]} for q in qs})
    with pytest.raises(RuntimeError, match="stale reference.*p1"):
        Q.score([{"model": "m", "id": "p1", "prediction": ".fn"}], {"p1": p})
