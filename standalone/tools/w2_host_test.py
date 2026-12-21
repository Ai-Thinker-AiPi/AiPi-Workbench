#!/usr/bin/env python3
"""Pure host tests for standalone/tools/w2_host.py (no hardware/serial needed)."""
import base64
import hashlib
import json
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import w2_host as W  # noqa: E402

# SHA-256 of the three reference axk_link vectors from AiPi-OS tools/link (2026-12-21).
VECTORS = [
    (7, b"hello", 269, "8b6f015815352f892f59e0004fa2c7f9829374b3b015d22c410e57d1ea558084"),
    (4660, bytes(range(200)), 402, "9d10be683e719401b6940c96a15d1c16d770796210553942e3dd6f3c8b042a3c"),
    (11, b"", 136, "ed7729da2b08ff6bce55b3fb51d83d4fe4e5b5303786721e6c3cc1334ec53ecd"),
]


def test_codec():
    for xid, payload, size, sha in VECTORS:
        b = W.encode_transfer(xid, payload)
        assert len(b) == size and hashlib.sha256(b).hexdigest() == sha, (xid, len(b))
    # chunked parse, including 2-block payload and backpressure-ish byte-by-byte input
    for xid, payload, _, _ in VECTORS:
        s = W.LinkStream()
        got = []
        data = W.encode_transfer(xid, payload)
        for i in range(0, len(data), 17):
            got += s.feed(data[i:i + 17])
        assert got == [(xid, payload)], (xid, len(got))
    print("PASS codec: reference vectors + chunked parse")


def test_report_assembler():
    raw = json.dumps({"type": "axk.cap.report", "ver": 1, "plugin": {"name": "power"},
                      "caps": [{"plugin_id": 1, "cap_id": i} for i in range(1, 9)],
                      "count": 8, "pad": "x" * 4500}, ensure_ascii=False).encode("utf-8")
    chunks = [raw[i:i + 2048] for i in range(0, len(raw), 2048)]
    total = len(chunks)
    a = W.ReportAssembler()
    # out of order, one duplicate, ensure atomic completion
    order = [2, 0, 1, 0]
    for seq in order:
        d = {"type": "axk.cap.report", "ver": 1, "report_id": 7, "source": "power",
             "seq": seq, "total": total, "offset": seq * 2048,
             "total_len": len(raw), "chunk": base64.b64encode(chunks[seq]).decode()}
        a.feed(W.report_event(d))
    assert "power" in a.reports, a.errors
    assert a.reports["power"]["report"]["count"] == 8 and a.reports["power"]["bytes"] == len(raw)
    # new report for same source only replaces when complete
    b = W.ReportAssembler()
    d0 = {"type": "axk.cap.report", "ver": 1, "report_id": 1, "source": "power", "seq": 0,
          "total": 2, "offset": 0, "total_len": 20, "chunk": base64.b64encode(b'{"type":"x"}').decode()}
    b.feed(W.report_event(d0))
    assert not b.reports
    # malformed chunk ignored
    bad = dict(d0, seq=1, total=2, total_len=3, offset=0, chunk="%%%")
    b.feed(W.report_event(bad))
    assert not b.reports
    print("PASS report assembler: 3-chunk out-of-order/duplicate reassembly; incomplete rejected")


class FakeSerial:
    def __init__(self):
        self.rx = bytearray()
        self.tx = bytearray()

    def write(self, data):
        self.tx.extend(data)
        return len(data)

    def read(self, n):
        out = bytes(self.rx[:n])
        del self.rx[:n]
        return out

    def close(self):
        pass


def json_reply(obj, xid=0x6000):
    return W.encode_transfer(xid, bytes([0x02]) + json.dumps(obj, separators=(",", ":")).encode())


def test_client_request():
    ser = FakeSerial()
    ser.rx.extend(json_reply({"axk_host": 1, "id": 1, "ok": True, "result": {"active": None}}))
    c = W.HostClient(ser)
    r = c.request("program.info")
    assert r["ok"] and r["id"] == 1, r
    # verify our outgoing bytes decode as one 0x02 JSON request
    s = W.LinkStream()
    got = s.feed(bytes(ser.tx))
    assert len(got) == 1
    req = json.loads(got[0][1][1:].decode())
    assert req["op"] == "program.info" and req["id"] == 1
    print("PASS client request/reply over axk_link framing")


if __name__ == "__main__":
    test_codec()
    test_report_assembler()
    test_client_request()
    print("W2 host tests: all passed")
