#!/usr/bin/env python3
import hashlib
import re
import sys
from pathlib import Path
from zipfile import ZipFile

apk = Path(sys.argv[1])
with ZipFile(apk) as f:
    assert f.testzip() is None, "Archive checksum failed."
    names = set(f.namelist())
    assert len(names) == len(f.namelist()), "Duplicate APK entries."
    assert {"AndroidManifest.xml", "resources.arsc", "classes.dex"} <= names
    data = f.read("classes.dex")
    assert data[:4] == b"dex\n" and b"io/github/susuny001/tideline/MainActivity" in data
    assert b"https://haizhan.traesite.cn" in data, "Published game address absent from APK."
    required = ("index.html", "styles.css", "app.js", "android-ui.js", "android-ui.css",
                "game/rules.js", "game/nav.js", "game/engine.js", "game/atlas.js", "game/ui.js",
                "assets/cover.svg", "assets/icons.svg", "assets/mark.svg")
    for n in required:
        assert "assets/site/"+n in names, "Missing resource: "+n
    assert "assets/site/sw.js" not in names
    assert "assets/site/manifest.webmanifest" not in names
    index = f.read("assets/site/index.html").decode()
    assert 'data-android-bundle' in index and 'src="/app.js"' in index
    for address in re.findall(r'(?:href|src)="([^"]+)"', index):
        if "#" in address and not address.startswith("/"): continue
        if '#' in address: address=address.split("#")[0]
        assert address.startswith("/") and "assets/site"+address in names, "Unexpected asset request: "+address
    assert not any(n.endswith((".jks",".keystore",".env",".sqlite")) for n in names)
    assert b"navigator.serviceWorker.register" not in f.read("assets/site/app.js")
print(f"APK offline assets validated. SHA256={hashlib.sha256(apk.read_bytes()).hexdigest()}")
