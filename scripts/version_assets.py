"""Give the published page a fresh URL for each changed entry asset."""

from hashlib import sha256
from pathlib import Path
import sys


def version_assets(site):
    index = site / "index.html"
    html = index.read_text(encoding="utf-8")
    for asset in ("style.css", "data/atlas.js", "data/stats.js", "data/profile.js", "good.js", "planner.js", "optimizer.js", "account.js", "app.js"):
        digest = sha256((site / asset).read_bytes()).hexdigest()[:16]
        html = html.replace(f'"{asset}"', f'"{asset}?v={digest}"')
    index.write_text(html, encoding="utf-8")


if __name__ == "__main__":
    version_assets(Path(sys.argv[1]))
