"""Rebuild lossless WOFF assets; requires fonttools. Native TTFs stay unchanged."""
from pathlib import Path
from fontTools.ttLib import TTFont

root = Path(__file__).resolve().parents[2]
destination = root / "apps/mobile/assets/fonts"
destination.mkdir(parents=True, exist_ok=True)
for weight, label in [("400Regular", "regular"), ("500Medium", "medium"), ("600SemiBold", "semibold"), ("700Bold", "bold")]:
    source = root / "node_modules/@expo-google-fonts/inter" / weight / f"Inter_{weight}.ttf"
    font = TTFont(source)
    font.recalcTimestamp = False
    font.flavor = "woff"
    font.save(destination / f"inter-{label}.woff")
    web_destination = root / "apps/web/src/assets/fonts"
    web_destination.mkdir(parents=True, exist_ok=True)
    font.save(web_destination / f"inter-{label}.woff")
license_text = (root / "node_modules/@expo-google-fonts/inter/LICENSE_FONT").read_text(encoding="utf-8")
(destination / "INTER-LICENSE.txt").write_text(
    "\n".join(line.rstrip() for line in license_text.splitlines()) + "\n", encoding="utf-8"
)
