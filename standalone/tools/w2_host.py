#!/usr/bin/env python3
"""W2 host-control CLI for AiPi-MagicV1 (AXK-RUN v2 install / status / report).

Experimental desktop acceptance tool for W2; uses axk_link framing on the
USB-CDC host channel.  Requires pyserial for real hardware (WSL Ubuntu has it).

Examples:
  python3 w2_host.py --port /dev/ttyACM0 info
  python3 w2_host.py --port /dev/ttyACM0 report --source power --timeout 5
  python3 w2_host.py --port /dev/ttyACM0 install --file aht20-power.run --period 1000 --activate
  python3 w2_host.py --port /dev/ttyACM0 status
"""
import argparse
import base64
import binascii
import json
import sys
import time
import zlib

# --- axk_link framing (must match AiPi-OS axk_link) -------------------------
SOH, STX, EOT, PAD = 0x01, 0x02, 0x04, 0x1A
BLK_SHORT, BLK_LONG = 128, 1024
LEN_HDR = 2
SHORT_MAX = 882
XFER_MAGIC0, XFER_MAGIC1, XFER_VER = 0xA9, 0x4C, 1
XFER_HDR_LEN = 13
EOT_LEN = 3


def crc16_xmodem(data: bytes) -> int:
    crc = 0
    for b in data:
        crc ^= b << 8
        for _ in range(8):
            crc = ((crc << 1) ^ 0x1021) & 0xFFFF if (crc & 0x8000) else (crc << 1) & 0xFFFF
    return crc


def _block_for(rest: int) -> int:
    return BLK_LONG if rest > SHORT_MAX else BLK_SHORT


def count_blocks(total_len: int) -> int:
    n, rest = 0, total_len
    while rest > 0:
        take = min(rest, _block_for(rest) - LEN_HDR)
        rest -= take
        n += 1
    return n


def build_data_frame(blk: int, payload: bytes, block: int) -> bytes:
    body = len(payload).to_bytes(2, "big") + payload
    body += bytes([PAD]) * (block - len(body))
    crc = crc16_xmodem(body)
    return bytes([SOH if block == BLK_SHORT else STX, blk, (~blk) & 0xFF]) + body + crc.to_bytes(2, "big")


def encode_transfer(xfer_id: int, payload: bytes) -> bytes:
    """Encode one complete header + data blocks + EOT stream."""
    xfer_id &= 0xFFFF
    out = bytearray()
    meta = bytes([XFER_MAGIC0, XFER_MAGIC1, XFER_VER]) + xfer_id.to_bytes(2, "big")
    meta += len(payload).to_bytes(4, "big") + count_blocks(len(payload)).to_bytes(2, "big")
    meta += crc16_xmodem(meta).to_bytes(2, "big")
    out += build_data_frame(1, meta, BLK_SHORT)
    blk = 2
    rest = payload
    while rest:
        block = _block_for(len(rest))
        take = min(len(rest), block - LEN_HDR)
        out += build_data_frame(blk, rest[:take], block)
        rest = rest[take:]
        blk = 1 if blk == 255 else blk + 1
    out += bytes([EOT]) + crc16_xmodem(bytes([EOT])).to_bytes(2, "big")
    return bytes(out)


class LinkStream:
    """Incremental axk_link parser; feed bytes, get complete (xfer_id,payload)."""

    def __init__(self):
        self.buf = bytearray()
        self.active = None
        self.corrupt = 0

    def feed(self, data: bytes):
        self.buf.extend(data)
        out = []
        i = 0
        buf = self.buf
        while i < len(buf):
            b = buf[i]
            if b == EOT:
                if i + EOT_LEN > len(buf):
                    break
                if int.from_bytes(buf[i + 1:i + 3], "big") != crc16_xmodem(bytes([EOT])):
                    i += 1
                    self.corrupt += 1
                    continue
                i += EOT_LEN
                if self.active is not None:
                    xid, plen, pblocks, payload = self.active
                    if len(payload) == plen:
                        out.append((xid, bytes(payload)))
                    else:
                        self.corrupt += 1
                self.active = None
                continue
            if b not in (SOH, STX):
                i += 1
                continue
            block = BLK_SHORT if b == SOH else BLK_LONG
            need = 1 + 2 + block + 2
            if i + need > len(buf):
                break
            blk, nblk = buf[i + 1], buf[i + 2]
            body = bytes(buf[i + 3:i + 3 + block])
            crc = int.from_bytes(buf[i + 3 + block:i + 5 + block], "big")
            if (blk ^ nblk) != 0xFF or blk == 0 or crc != crc16_xmodem(body):
                i += 1
                self.corrupt += 1
                continue
            plen = int.from_bytes(body[:2], "big")
            if plen > block - LEN_HDR:
                i += 1
                self.corrupt += 1
                continue
            payload = body[LEN_HDR:LEN_HDR + plen]
            i += need
            if (blk == 1 and plen == XFER_HDR_LEN and payload[0] == XFER_MAGIC0
                    and payload[1] == XFER_MAGIC1 and payload[2] == XFER_VER
                    and int.from_bytes(payload[11:13], "big") == crc16_xmodem(payload[:11])):
                xid = int.from_bytes(payload[3:5], "big")
                xlen = int.from_bytes(payload[5:9], "big")
                xblks = int.from_bytes(payload[9:11], "big")
                self.active = (xid, xlen, xblks, bytearray())
            elif self.active is not None:
                self.active[3].extend(payload)
        del buf[:i]
        return out


# --- W2 host-control messages -------------------------------------------------
def host_json(op, params=None, req_id=1):
    msg = {"axk_host": 1, "id": req_id, "op": op}
    if params is not None:
        msg["params"] = params
    return msg


def report_event(data):
    """Build a capability.report envelope (used by tests / synthetic devices)."""
    return {"axk_host": 1, "event": "capability.report", "data": data}


class ReportAssembler:
    """Reassemble F-11 capability.report chunks; atomic replace per source."""

    def __init__(self):
        self.parts = {}      # (source, report_id) -> {"total":..,"chunks":{seq:(off, bytes)}, ...}
        self.reports = {}    # source -> parsed complete report
        self.errors = []

    def feed(self, msg):
        if not isinstance(msg, dict) or msg.get("event") != "capability.report":
            return False
        d = msg.get("data")
        if not isinstance(d, dict) or d.get("type") != "axk.cap.report" or d.get("ver") != 1:
            return False
        try:
            source, rid = str(d["source"]), int(d["report_id"])
            seq, total, off, total_len = int(d["seq"]), int(d["total"]), int(d["offset"]), int(d["total_len"])
            raw = base64.b64decode(d["chunk"], validate=True)
        except (KeyError, ValueError, TypeError, binascii.Error):
            self.errors.append("bad report chunk shape")
            return False
        if total <= 0 or seq < 0 or seq >= total or total_len <= 0 or off + len(raw) > total_len:
            self.errors.append("report chunk bounds")
            return False
        key = (source, rid)
        st = self.parts.setdefault(key, {"total": total, "total_len": total_len, "chunks": {}})
        if st["total"] != total or st["total_len"] != total_len:
            self.errors.append("report chunk total mismatch")
            self.parts.pop(key, None)
            return False
        st["chunks"].setdefault(seq, (off, raw))
        if len(st["chunks"]) == total:
            blob = bytearray(total_len)
            for seq_i in range(total):
                if seq_i not in st["chunks"]:
                    return False
                o, b = st["chunks"][seq_i]
                blob[o:o + len(b)] = b
            try:
                parsed = json.loads(bytes(blob).decode("utf-8"))
            except (UnicodeDecodeError, ValueError):
                self.errors.append("report is not valid JSON")
                self.parts.pop(key, None)
                return False
            self.reports[source] = {"report": parsed, "report_id": rid, "bytes": len(blob)}
            self.parts.pop(key, None)
            return True
        return False


class HostClient:
    def __init__(self, serial_obj, verbose=False):
        self.ser = serial_obj
        self.stream = LinkStream()
        self.verbose = verbose
        self.next_req = 1
        self.next_xfer = 0x2000
        self.events = []
        self.reports = ReportAssembler()

    def close(self):
        try:
            self.ser.close()
        except Exception:
            pass

    def _send(self, payload, xfer_id):
        data = encode_transfer(xfer_id, payload)
        written = self.ser.write(data)
        if written is not None and written != len(data):
            raise IOError("short write")
        if self.verbose:
            print("[tx] xfer=0x%04x payload=%dB" % (xfer_id, len(payload)), file=sys.stderr)

    def _receive_until(self, pred, timeout):
        end = time.monotonic() + timeout
        while time.monotonic() < end:
            chunk = self.ser.read(4096)
            if chunk:
                for xid, payload in self.stream.feed(chunk):
                    if not payload or payload[0] != 0x02:
                        continue
                    try:
                        msg = json.loads(payload[1:].decode("utf-8"))
                    except (UnicodeDecodeError, ValueError):
                        continue
                    if isinstance(msg, dict) and "event" in msg:
                        self.events.append(msg)
                        self.reports.feed(msg)
                    if pred(msg):
                        return msg
            else:
                time.sleep(0.01)
        return None

    def request(self, op, params=None, timeout=3.0):
        rid = self.next_req
        self.next_req += 1
        msg = host_json(op, params, rid)
        xid = self.next_xfer
        self.next_xfer = (self.next_xfer + 1) & 0xFFFF
        if self.next_xfer in (0, 0x6000):
            self.next_xfer = 0x2000
        self._send(bytes([0x02]) + json.dumps(msg, separators=(",", ":"), ensure_ascii=False).encode("utf-8"), xid)
        return self._receive_until(
            lambda m: isinstance(m, dict) and m.get("id") == rid and "event" not in m, timeout
        )

    def send_run(self, run_bytes, transfer_id, timeout=3.0):
        self._send(bytes([0x01]) + run_bytes, transfer_id)
        return self._receive_until(
            lambda m: isinstance(m, dict) and m.get("event") == "program.result"
            and m.get("data", {}).get("transfer_id") == transfer_id, timeout
        )


def open_serial(port, baud):
    try:
        import serial  # type: ignore
    except ImportError as e:
        raise SystemExit("pyserial missing: python3 -m pip install pyserial") from e
    return serial.Serial(port, baudrate=baud, timeout=0.02, write_timeout=2)


def _print(obj):
    print(json.dumps(obj, ensure_ascii=False, indent=2))


def cmd_install(client, args):
    run = open(args.file, "rb").read()
    crc = zlib.crc32(run) & 0xFFFFFFFF
    tid = args.transfer_id
    print("run len=%d crc32=%d (%#x) file=%s" % (len(run), crc, crc, args.file))
    resp = client.request("program.prepare", {
        "transfer_id": tid, "file_len": len(run), "file_crc32": crc,
        "runfile_version": 2, "period_ms": args.period,
    })
    _print({"prepare": resp})
    if not resp or not resp.get("ok"):
        return 2
    res = client.send_run(run, tid)
    _print({"program.result": res})
    if not res or not res.get("data", {}).get("ok"):
        return 3
    d = res["data"]
    if args.activate:
        a = client.request("program.activate", {"slot": d["slot"], "seq": d["seq"], "crc": d["crc"]})
        _print({"activate": a})
        if not a or not a.get("ok"):
            return 4
        if args.reboot:
            r = client.request("device.reboot", None, timeout=1.5)
            _print({"reboot": r})
    return 0


def cmd_report(client, args):
    params = {} if args.source is None else {"source": args.source}
    resp = client.request("capability.report.request", params)
    _print({"report.request": resp})
    end = time.monotonic() + args.timeout
    while time.monotonic() < end:
        client._receive_until(lambda m: False, min(0.2, max(0.0, end - time.monotonic())))
        targets = ([args.source] if args.source else ["power", "CH1", "CH2", "CH3", "CH4", "CH5", "CH6"])
        if all(t in client.reports.reports for t in targets):
            break
    for src in sorted(client.reports.reports):
        rep = client.reports.reports[src]
        r = rep["report"]
        print("%s: report_id=%d bytes=%d caps=%s" % (
            src, rep["report_id"], rep["bytes"], len(r.get("caps", [])) if isinstance(r, dict) else "?"))
    if client.reports.errors:
        print("report errors:", client.reports.errors[:5], file=sys.stderr)
    if args.save:
        with open(args.save, "w", encoding="utf-8") as fh:
            json.dump({s: v["report"] for s, v in client.reports.reports.items()}, fh, ensure_ascii=False, indent=2)
        print("saved", args.save)
    return 0 if client.reports.reports else 5


def build_parser():
    ap = argparse.ArgumentParser(description="AiPi-MagicV1 W2 host-control client")
    ap.add_argument("--port", default="/dev/ttyACM0")
    ap.add_argument("--baud", type=int, default=115200)
    ap.add_argument("--verbose", action="store_true")
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("info", "status", "reboot"):
        p = sub.add_parser(name)
        p.add_argument("--timeout", type=float, default=3.0)
    p = sub.add_parser("install")
    p.add_argument("--file", required=True)
    p.add_argument("--period", type=int, default=1000)
    p.add_argument("--transfer-id", type=int, default=7)
    p.add_argument("--activate", action="store_true")
    p.add_argument("--reboot", action="store_true")
    p = sub.add_parser("report")
    p.add_argument("--source", choices=["power", "CH1", "CH2", "CH3", "CH4", "CH5", "CH6"])
    p.add_argument("--timeout", type=float, default=5.0)
    p.add_argument("--save")
    p = sub.add_parser("invoke")
    p.add_argument("--source", required=True)
    p.add_argument("--plugin", type=int, required=True)
    p.add_argument("--cap", type=int, required=True)
    p.add_argument("--value", type=int, required=True)
    p.add_argument("--timeout", type=float, default=3.0)
    p = sub.add_parser("activate")
    p.add_argument("--slot", type=int, required=True)
    p.add_argument("--seq", type=int, required=True)
    p.add_argument("--crc", type=int, required=True)
    p = sub.add_parser("raw")
    p.add_argument("--json", required=True)
    return ap


def main(argv=None):
    args = build_parser().parse_args(argv)
    if args.cmd == "raw":
        msg = json.loads(args.json)
        # raw still uses a real serial connection below
    ser = open_serial(args.port, args.baud)
    client = HostClient(ser, verbose=args.verbose)
    try:
        if args.cmd == "install":
            return cmd_install(client, args)
        if args.cmd == "report":
            return cmd_report(client, args)
        if args.cmd == "info":
            _print(client.request("program.info", None, args.timeout)); return 0
        if args.cmd == "status":
            _print(client.request("run.status", None, args.timeout)); return 0
        if args.cmd == "reboot":
            _print(client.request("device.reboot", None, args.timeout)); return 0
        if args.cmd == "invoke":
            _print(client.request("cap.invoke", {
                "source": args.source, "plugin_id": args.plugin,
                "cap_id": args.cap, "value": args.value,
            }, args.timeout)); return 0
        if args.cmd == "activate":
            _print(client.request("program.activate", {
                "slot": args.slot, "seq": args.seq, "crc": args.crc,
            }, 3.0)); return 0
        if args.cmd == "raw":
            # raw message with the caller-provided id
            rid = int(msg.get("id", 0))
            client._send(bytes([0x02]) + json.dumps(msg, separators=(",", ":"), ensure_ascii=False).encode("utf-8"), 0x2001)
            _print(client._receive_until(lambda m: isinstance(m, dict) and m.get("id") == rid, 5.0))
            return 0
    finally:
        client.close()
    return 1


if __name__ == "__main__":
    sys.exit(main())
