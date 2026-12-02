"""Read one authorized PDF from stdin, return geometry on stdout."""

import errno
import io
from itertools import islice
import json
import logging
import math
import os
from pathlib import Path
import resource
import socket
import subprocess
import sys


MAX_PDF = 16 * 1024 * 1024
MAX_OUTPUT = 8 * 1024 * 1024
MAX_MEMORY = 512 * 1024 * 1024
MAX_PAGES = 100
MAX_DOCUMENT_PAGES = 400


def restrict_python_io():
    runtime = Path(sys.base_prefix).resolve()

    def audit(event, args):
        if event == "open":
            path, _, flags = args
            if (isinstance(path, int) or flags & (os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_TRUNC | os.O_APPEND)
                    or not Path(path).resolve().is_relative_to(runtime)):
                raise PermissionError("io_restricted")
        if event.startswith(("socket.", "subprocess.", "ctypes.", "winreg.")) or event in {
            "os.system", "os.exec", "os.spawn", "os.startfile", "os.chdir", "os.listdir", "os.scandir",
        }:
            raise PermissionError("io_restricted")

    sys.addaudithook(audit)


def self_test():
    def blocked(operation, error, *codes):
        try:
            operation()
        except error as failure:
            return not codes or failure.errno in codes
        return False

    def connect():
        with socket.socket() as probe:
            probe.settimeout(1)
            probe.connect(("192.0.2.1", 443))

    status = Path("/proc/self/status").read_text()
    cgroup = Path("/sys/fs/cgroup")
    return {
        "fileReadDenied": all(blocked(lambda: Path(path).read_bytes(), OSError, errno.ENOENT, errno.EACCES)
            for path in ("/etc/shadow", "/worker/../../mnt/c/Windows/win.ini", "/run/secrets/extractor-probe",
                         "/proc/1/root/host_mnt/c/Windows/win.ini", "/var/run/docker.sock")),
        "fileWriteDenied": blocked(lambda: Path("/tmp/extractor-probe").touch(), OSError, errno.EROFS),
        "networkDenied": socket.if_nameindex() == [(1, "lo")] and blocked(connect, OSError, errno.ENETUNREACH),
        "processDenied": blocked(lambda: subprocess.run([sys.executable, "-I", "-c", "pass"], check=True),
                                 OSError, errno.EAGAIN),
        "memoryDenied": blocked(lambda: bytearray(MAX_MEMORY), MemoryError),
        "kernelLimits": os.getuid() == 65534 and os.getpid() == 1 and "NoNewPrivs:\t1\n" in status
        and "Seccomp:\t2\n" in status and "CapEff:\t0000000000000000\n" in status
        and (cgroup / "memory.max").read_text().strip() == str(MAX_MEMORY)
        and (cgroup / "memory.swap.max").read_text().strip() == "0"
        and (cgroup / "pids.max").read_text().strip() == "1",
    }


def bounds(obj):
    return tuple(round(obj[key], 3) for key in ("x0", "top", "x1", "bottom"))


def inside(box, outer, margin=0):
    return all(outer[i] - margin <= box[i] for i in (0, 1)) and all(
        box[i] <= outer[i] + margin for i in (2, 3)
    )


def valid_box(box):
    return all(math.isfinite(value) and 0 <= value <= 20000 for value in box) and (
        box[2] > box[0] and box[3] > box[1]
    )


def read_region(page, region, index):
    page_box = page.bbox
    relative = region["bounds"]
    width, height = page.width, page.height
    box = (
        page_box[0] + width * relative[0], page_box[1] + height * relative[1],
        page_box[0] + width * relative[2], page_box[1] + height * relative[3],
    )
    view = page.within_bbox(box, strict=False)
    events = []
    tables = view.find_tables() if region["kind"] == "questions" else []
    for table in tables:
        events.append({"kind": "table", "bounds": table.bbox, "cells": table.extract()})
    table_boxes = [table.bbox for table in tables]
    outside_tables = view.filter(lambda obj: not any(inside(bounds(obj), table, 1) for table in table_boxes))
    for line in outside_tables.extract_text_lines(return_chars=True, expand_ligatures=False):
        glyphs = line["chars"]
        # Baseline shifts, rotations and unmapped CIDs need comparison with the source.
        uncertain = any(not g["upright"] for g in glyphs) or (
            max((g["size"] for g in glyphs), default=0) -
            min((g["size"] for g in glyphs), default=0) > 1
        ) or (
            max((g["bottom"] for g in glyphs), default=0) -
            min((g["bottom"] for g in glyphs), default=0) > 2
        )
        event = {"kind": "text", "bounds": bounds(line), "text": line["text"], "uncertain": uncertain}
        if uncertain:
            event["glyphs"] = [{"text": g["text"], "bounds": bounds(g)} for g in glyphs]
        if valid_box(event["bounds"]):
            events.append(event)
    if region["kind"] == "questions":
        for item in (*outside_tables.images, *outside_tables.rects, *outside_tables.curves, *outside_tables.lines):
            x0, top, x1, bottom = bounds(item)
            graphic = (x0, top, max(x1, x0 + 0.01), max(bottom, top + 0.01))
            if valid_box(graphic):
                events.append({"kind": "figure", "bounds": graphic})
    events.sort(key=lambda event: (event["bounds"][1], event["bounds"][0]))
    return {"index": index, "kind": region["kind"], "events": events}


def extract(pdfplumber, data, profile):
    first, last = profile["first"], profile["last"]
    if not 1 <= first <= last <= MAX_DOCUMENT_PAGES or last - first >= MAX_PAGES:
        raise ValueError("invalid_range")
    with pdfplumber.open(io.BytesIO(data), pages=range(first, last + 1)) as pdf:
        if pdf.doc.encryption:
            raise ValueError("invalid_pdf")
        pages = []
        total = 0
        for page in pdf.pages:
            number = page.page_number
            try:
                if not valid_box(page.bbox) or len(page.chars) > 30000 or len(page.edges) > 2000:
                    raise ValueError("page_limit")
                regions = profile["pages"].get(str(number), profile["regions"])
                # Detect glyphs clipped between columns. Margin exclusions are intentional.
                output = {"page": number, "regions": [
                    read_region(page, region, index) if region["kind"] != "answers" or profile["readKeys"]
                    else {"index": index, "kind": "answers", "events": []}
                    for index, region in enumerate(regions)
                ]}
                for char in page.chars:
                    glyph = bounds(char)
                    for region in regions if len(regions) > 1 else []:
                        x0, y0, x1, y1 = region["bounds"]
                        left, top = page.bbox[:2]
                        if top + y0 * page.height <= glyph[1] and glyph[3] <= top + y1 * page.height and (
                            glyph[0] < left + x0 * page.width < glyph[2] or
                            glyph[0] < left + x1 * page.width < glyph[2]
                        ):
                            output["clipped"] = True
            except (MemoryError, PermissionError):
                raise
            except Exception:
                output = {"page": number, "error": "page_error"}
            finally:
                page.close()
            encoded = json.dumps(output, ensure_ascii=True, allow_nan=False, separators=(",", ":")).encode("ascii")
            total += len(encoded) + 1
            if total > MAX_OUTPUT:
                raise ValueError("output_limit")
            pages.append(encoded)
        return b"[" + b",".join(pages) + b"]"


def main():
    resource.setrlimit(resource.RLIMIT_AS, (MAX_MEMORY, MAX_MEMORY))
    if sys.argv[1:] == ["--self-test"]:
        sys.stdout.buffer.write(json.dumps(self_test()).encode("ascii"))
        return
    import pdfplumber
    from pdfminer.pdfpage import PDFPage

    logging.disable(logging.CRITICAL)
    restrict_python_io()
    profile = json.loads(sys.stdin.buffer.readline(65537))

    data = sys.stdin.buffer.read(MAX_PDF + 1)
    if len(data) > MAX_PDF or not data.startswith(b"%PDF-"):
        raise ValueError("invalid_pdf")
    if profile.get("count") is True:
        with pdfplumber.open(io.BytesIO(data), pages=()) as pdf:
            if pdf.doc.encryption:
                raise ValueError("invalid_pdf")
            count = sum(1 for _ in islice(PDFPage.create_pages(pdf.doc), MAX_DOCUMENT_PAGES + 1))
        sys.stdout.buffer.write(str(count).encode("ascii"))
        return
    sys.stdout.buffer.write(extract(pdfplumber, data, profile))


if __name__ == "__main__":
    try:
        main()
    except Exception:
        # Do not emit parser exceptions, paths or fragments to the terminal.
        sys.exit(1)
