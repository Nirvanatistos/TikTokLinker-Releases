"""Fetch the four Spanish FoD cabinets from the official Microsoft client ISO."""

import io
import re
import sys
from functools import lru_cache
from pathlib import Path
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "iso-tools"))
import pycdlib

ISO = (
    "https://software-static.download.prss.microsoft.com/dbazure/"
    "888969d5-f34g-4e03-ac9d-1f9786c66749/"
    "26100.1.240331-1435.ge_release_amd64fre_CLIENT_LOF_PACKAGES_OEM.iso"
)
CHUNK_SIZE = 1024 * 1024
PACKAGE = re.compile(
    r"Microsoft-Windows-LanguageFeatures-(?:Basic|TextToSpeech)-es-(?:es|mx)"
    r"-Package~31bf3856ad364e35~amd64~~\.cab",
    re.IGNORECASE,
)


class RemoteIso(io.RawIOBase):
    def __init__(self):
        super().__init__()
        with urlopen(Request(ISO, method="HEAD"), timeout=30) as response:
            self.size = int(response.headers["Content-Length"])
        self.position = 0

    def tell(self):
        return self.position

    def seek(self, offset, whence=io.SEEK_SET):
        start = {io.SEEK_SET: 0, io.SEEK_CUR: self.position, io.SEEK_END: self.size}
        position = start[whence] + offset
        if position < 0:
            raise ValueError("Negative ISO offset")
        self.position = position
        return position

    @lru_cache(maxsize=16)
    def chunk(self, start):
        end = min(start + CHUNK_SIZE, self.size) - 1
        request = Request(ISO, headers={"Range": f"bytes={start}-{end}"})
        with urlopen(request, timeout=45) as response:
            if response.status != 206 or response.headers["Content-Range"] != f"bytes {start}-{end}/{self.size}":
                raise OSError("Microsoft CDN did not return the requested ISO range")
            return response.read()

    def read(self, size=-1):
        remaining = max(0, self.size - self.position)
        size = remaining if size < 0 else min(size, remaining)
        buffer = bytearray()
        while len(buffer) < size:
            chunk_start = self.position - self.position % CHUNK_SIZE
            offset = self.position - chunk_start
            chunk = self.chunk(chunk_start)
            part = chunk[offset:offset + size - len(buffer)]
            if not part:
                raise OSError("Unexpected end of ISO range")
            buffer.extend(part)
            self.position += len(part)
        return bytes(buffer)


def main():
    iso = pycdlib.PyCdlib()
    with RemoteIso() as source:
        iso.open_fp(source)
        namespace = "udf_path" if iso.has_udf() else "joliet_path"
        files = []
        for directory, _, names in iso.walk(**{namespace: "/"}):
            for name in names:
                if PACKAGE.fullmatch(name):
                    files.append((directory.rstrip("/") + "/" + name, name))
        if len(files) != 4:
            raise RuntimeError(f"Expected four Spanish FoD packages, found {len(files)}")

        target = HERE / "windows-voices"
        target.mkdir(exist_ok=True)
        for internal_path, name in files:
            temporary = target / (name + ".part")
            print(f"Extracting {name}", flush=True)
            iso.get_file_from_iso(str(temporary), **{namespace: internal_path})
            temporary.replace(target / name)
        iso.close()


if __name__ == "__main__":
    main()
