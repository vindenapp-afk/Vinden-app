"""Rebuild lossless WOFF assets; requires fonttools. Native TTFs stay unchanged."""
from pathlib import Path
from fontTools.ttLib import TTFont

root = Path(__file__).resolve().parents[2]
destination = root / "mobile/assets/fonts"
destination.mkdir(parents=True, exist_ok=True)
for weight, label in [("400Regular", "regular"), ("500Medium", "medium"), ("600SemiBold", "semibold")]:
    source = root / "node_modules/@expo-google-fonts/inter" / weight / f"Inter_{weight}.ttf"
    font = TTFont(source)
    font.flavor = "woff"
    font.save(destination / f"inter-{label}.woff")
license_text = (root / "node_modules/@expo-google-fonts/inter/LICENSE_FONT").read_text(encoding="utf-8")
(destination / "INTER-LICENSE.txt").write_text(
    "\n".join(line.rstrip() for line in license_text.splitlines()) + "\n", encoding="utf-8"
)
