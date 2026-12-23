#!/usr/bin/env python3
"""Build dist/artifact.html: ONE self-contained file for pasting into an artifact host.

Layout of the output (one complete HTML document, which is what the artifact host asks for):
  <head>: charset, viewport, <title>, <meta claude:search> (what the page is, for the host's search),
  <meta viewport-fit-sides>, the small base <style> the host used to wrap around the page, then
  one <style> (css/style.css inlined);
  <body>: the HUD body markup from index.html, the cdnjs three.js <script>, then every
  local script from index.html inlined in order in its own <script> tag.

The recordings in audio/*.mp3 are embedded as base64 (window.CAMPUS_AUDIO_DATA) because the
single file cannot fetch anything.  The same run rewrites audio/manifest.json, the list of
recordings the normal page may request, so a missing file is never fetched.  Re-run it after
adding or removing a recording.

Usage:  python3 tools/build_artifact.py
"""
import base64
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
THREE_URL = "https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"
# what the artifact host's search may show about the page (plain sentences, under 600 characters, no names of real places)
SEARCH = ("Maple Star Elementary is a 3D cartoon elementary school to walk around in the browser. "
          "You walk with the keyboard or an on-screen joystick, look around by dragging, and watch about five hundred "
          "low-poly students and teachers "
          "live a school day: arrival by bus and car, classes, lunch, recess and dismissal. "
          "Bright colours, a clock, a mini-map and school sounds. A school life simulation, walking sim, virtual campus.")
# the base rules the host's old page wrapper carried (kept so the page looks the same as before)
BASE_CSS = (":root{color-scheme:light;box-sizing:border-box;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}"
            "html{scroll-padding-top:env(safe-area-inset-top,0px)}"
            "body{margin:0;padding:0;font:14px -apple-system,BlinkMacSystemFont,sans-serif;background:#fff;color:#000}"
            "img{max-width:100%}[hidden]:not([hidden=until-found i]){display:none!important}")


def read(rel):
    with open(os.path.join(ROOT, rel), encoding="utf-8") as f:
        return f.read()


AUDIO_NAMES = ["classroom", "kids", "cafeteria"]


def audio_files():
    found = {}
    for name in AUDIO_NAMES:
        p = os.path.join(ROOT, "audio", name + ".mp3")
        if os.path.isfile(p):
            with open(p, "rb") as f:
                found[name] = f.read()
    return found


def main():
    audio = audio_files()
    with open(os.path.join(ROOT, "audio", "manifest.json"), "w", encoding="utf-8") as f:
        json.dump({"files": sorted(audio, key=AUDIO_NAMES.index)}, f)
        f.write("\n")
    html = read("index.html")
    body = re.search(r"<body[^>]*>(.*)</body>", html, re.S).group(1)
    # local scripts, in the order index.html loads them
    scripts = re.findall(r'<script\s+src="(js/[^"]+)"></script>', body)
    if not scripts:
        sys.exit("no local scripts found in index.html")
    markup = re.sub(r"<script\b[^>]*></script>", "", body)       # drop all script tags from the markup
    markup = re.sub(r"<!--.*?-->", "", markup, flags=re.S).strip()  # drop HTML comments
    css = read("css/style.css")
    out = []
    out.append("<!DOCTYPE html>")
    out.append('<html lang="en">')
    out.append("<head>")
    out.append('<meta charset="utf-8">')
    out.append('<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">')
    out.append("<title>Maple Star Elementary 3D</title>")
    out.append('<meta name="claude:search" content="%s">' % SEARCH)
    out.append('<meta name="claude:viewport-fit-sides" content="cover">')
    out.append("<style>" + BASE_CSS + "</style>")
    out.append("<style>\n" + css.replace("</style", "<\\/style") + "\n</style>")
    out.append("</head>")
    out.append("<body>")
    out.append(markup)
    out.append('<script src="%s"></script>' % THREE_URL)
    for rel in scripts:
        if rel == "js/audio.js":
            data = {k: base64.b64encode(v).decode("ascii") for k, v in audio.items()}
            out.append("<script>\n// ---- embedded recordings ----\nwindow.CAMPUS_AUDIO_DATA = %s;\n</script>" % json.dumps(data))
        js = read(rel).replace("</script", "<\\/script")
        out.append("<script>\n// ---- %s ----\n%s\n</script>" % (rel, js))
    out.append("</body>")
    out.append("</html>")
    os.makedirs(os.path.join(ROOT, "dist"), exist_ok=True)
    path = os.path.join(ROOT, "dist", "artifact.html")
    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join(out) + "\n")
    print("wrote %s (%d KB, %d scripts, %d recordings)" % (path, os.path.getsize(path) // 1024, len(scripts), len(audio)))


if __name__ == "__main__":
    main()
