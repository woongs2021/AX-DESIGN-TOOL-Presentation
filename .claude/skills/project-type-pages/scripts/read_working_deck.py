#!/usr/bin/env python3
"""One project's working deck as a browser saved it (localStorage), compared with deck.json. Read-only.

Run from the repo root:
  python3 -I .claude/skills/project-type-pages/scripts/read_working_deck.py "project 2" [--dir <leveldb dir>]
The default dir is VS Code's integrated browser. Only the *.log files are read, from copies: a deck that LevelDB has
compacted into *.ldb is not found until that browser saves again (clicking a page saves it).
"""
import json
import shutil
import struct
import sys
import tempfile
from pathlib import Path

DEFAULT_DIR = Path.home() / "Library/Application Support/Code/Partitions/vscode-browser/Local Storage/leveldb"


def records(data):
    """LevelDB log records: 32 KiB blocks of [crc u32][length u16][type u8][data]."""
    block, pos, buf = 32768, 0, b""
    while pos + 7 <= len(data):
        left = block - pos % block
        if left < 7:
            pos += left
            continue
        length, kind = struct.unpack_from("<HB", data, pos + 4)
        chunk = data[pos + 7 : pos + 7 + length]
        pos += 7 + length
        if kind == 1:
            yield chunk
        elif kind == 2:
            buf = chunk
        elif kind == 3:
            buf += chunk
        elif kind == 4:
            yield buf + chunk
            buf = b""


def varint(data, pos):
    shift = result = 0
    while True:
        byte = data[pos]
        pos += 1
        result |= (byte & 0x7F) << shift
        if not byte & 0x80:
            return result, pos
        shift += 7


def writes(batch):
    """(key, value) for each write in a WriteBatch; value is None for a delete."""
    pos = 12
    for _ in range(struct.unpack_from("<I", batch, 8)[0]):
        tag = batch[pos]
        pos += 1
        size, pos = varint(batch, pos)
        key = batch[pos : pos + size]
        pos += size
        if tag == 1:
            size, pos = varint(batch, pos)
            yield key, batch[pos : pos + size]
            pos += size
        else:
            yield key, None


def text(value):
    """Chromium keeps a localStorage string as 0x00 + UTF-16LE or 0x01 + Latin-1."""
    return value[1:].decode("utf-16-le") if value[0] == 0 else value[1:].decode("latin-1")


args = sys.argv[1:]
store = DEFAULT_DIR
if "--dir" in args:
    at = args.index("--dir")
    store = Path(args[at + 1]).expanduser()
    del args[at : at + 2]
if len(args) != 1:
    sys.exit(__doc__)
project = Path("presentation") / args[0]
meta = json.loads((project / "project.json").read_text("utf-8"))
disk = {page["id"]: page for page in json.loads((project / "deck.json").read_text("utf-8"))["pages"]}
suffix = f"ax-project-deck:{meta['id']}".encode()

latest = {}
with tempfile.TemporaryDirectory() as tmp:
    for log in sorted(store.glob("*.log")):
        copy = Path(tmp) / log.name
        shutil.copyfile(log, copy)
        for batch in records(copy.read_bytes()):
            for key, value in writes(batch):
                if key.endswith(suffix):
                    end = key.find(b"\x00")
                    latest[key[1:end].decode("latin-1") if end > 0 else "?"] = value

if not latest:
    sys.exit(f"{store}의 .log에 {meta['id']} 작업본이 없습니다(없거나 .ldb로 압축됨). 그 브라우저에서 페이지를 한 번 누르면 다시 기록됩니다.")
for origin, value in latest.items():
    print(f"\n{origin}  {meta['id']}")
    if value is None:
        print("  작업본이 지워졌습니다. 다음에 열면 deck.json을 씁니다.")
        continue
    working = json.loads(text(value))
    print(f"  stamp {working.get('defaults')}  pages {len(working['pages'])} (deck.json {len(disk)})")
    for at, page in enumerate(working["pages"], 1):
        base = disk.get(page["id"])
        if base is None:
            print(f"  #{at} {page['id']}  deck.json에 없음 (브라우저에서만 만든 페이지)")
            continue
        if json.dumps(page, sort_keys=True) == json.dumps(base, sort_keys=True):
            print(f"  #{at} {page['id']}  = deck.json")
            continue
        state = sorted(k for k in set(page["state"]) | set(base["state"]) if page["state"].get(k) != base["state"].get(k))
        top = [k for k in ("type", "tone", "role", "name") if page.get(k) != base.get(k)]
        print(f"  #{at} {page['id']}  다름: state {state}{f'  page {top}' if top else ''}")
        if "background" in state:
            print(f"      브라우저:  {json.dumps(page['state'].get('background'), ensure_ascii=False)}")
            print(f"      deck.json: {json.dumps(base['state'].get('background'), ensure_ascii=False)}")
    kept = {page["id"] for page in working["pages"]}
    only_disk = [page_id for page_id in disk if page_id not in kept]
    if only_disk:
        print(f"  deck.json에만 있는 페이지: {only_disk}")
