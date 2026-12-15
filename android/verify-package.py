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
                "game/rules.js", "game/nav.js", "game/engine.js", "game/atlas.js", "game/ui.js", "game/helm.js", "game/effects.js", "game/sound.js", "game/miniatures.js", "game/sea3d.js",
                "assets/cover.svg", "assets/deepwater.svg", "assets/icons.svg", "assets/mark.svg")
    for sub in ("site","online"):
        for n in required:
            assert "assets/"+sub+"/"+n in names, "Missing resource: "+sub+"/"+n
    assert "assets/site/sw.js" not in names
    assert "assets/site/manifest.webmanifest" not in names
    assert "assets/online/sw.js" not in names and "assets/online/manifest.webmanifest" not in names
    online=f.read("assets/online/index.html").decode()
    assert 'data-android-online' in online and 'src="/__tideline_deck__/app.js"' in online
    assert 'fetch("/api"+path' in f.read("assets/online/game/ui.js").decode()
    assert b"navigator.serviceWorker.register" not in f.read("assets/online/app.js")
    index = f.read("assets/site/index.html").decode()
    assert 'data-android-bundle' in index and 'src="/app.js"' in index
    for address in re.findall(r'(?:href|src)="([^"]+)"', index):
        if "#" in address and not address.startswith("/"): continue
        if '#' in address: address=address.split("#")[0]
        assert address.startswith("/") and "assets/site"+address in names, "Unexpected asset request: "+address
    assert not any(n.endswith((".jks",".keystore",".env",".sqlite")) for n in names)
    assert b"navigator.serviceWorker.register" not in f.read("assets/site/app.js")
print(f"APK offline assets validated. SHA256={hashlib.sha256(apk.read_bytes()).hexdigest()}")
