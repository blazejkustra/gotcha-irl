#!/usr/bin/env bash
# Needs a Python with fontTools (pip install fonttools) as $PYTHON, default python3.
set -euo pipefail

COMMIT=ff5f6bca9517e1875f133deba6cc680c1212a936
BASE="https://raw.githubusercontent.com/google/fonts/$COMMIT/ofl"
PYTHON="${PYTHON:-python3}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/assets/fonts"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

fetch() {
  curl -sSfL -o "$2" "$BASE/$1"
}

mkdir -p "$OUT/licenses"

for weight in Regular SemiBold Bold; do
  fetch "ibmplexmono/IBMPlexMono-$weight.ttf" "$OUT/IBMPlexMono-$weight.ttf"
done
fetch ibmplexmono/OFL.txt "$OUT/licenses/IBMPlexMono-OFL.txt"

fetch "pixelifysans/PixelifySans%5Bwght%5D.ttf" "$WORK/PixelifySans-VF.ttf"
fetch pixelifysans/OFL.txt "$OUT/licenses/PixelifySans-OFL.txt"

"$PYTHON" -I - "$WORK/PixelifySans-VF.ttf" "$OUT" <<'PY'
import sys
from fontTools.ttLib import TTFont
from fontTools.subset import Options, Subsetter
from fontTools.varLib.instancer import instantiateVariableFont

BROKEN_LIGATURES = {"liga", "dlig"}


def without_ligatures(font):
    features = {record.FeatureTag for record in font["GSUB"].table.FeatureList.FeatureRecord}
    options = Options()
    options.layout_features = sorted(features - BROKEN_LIGATURES)
    options.glyph_names = True
    options.notdef_outline = True
    options.name_IDs = ["*"]
    options.name_languages = ["*"]
    subsetter = Subsetter(options)
    subsetter.populate(glyphs=font.getGlyphOrder())
    subsetter.subset(font)
    return font


source, out = sys.argv[1], sys.argv[2]
for style, weight in (("Regular", 400), ("Bold", 700)):
    font = instantiateVariableFont(TTFont(source), {"wght": weight}, updateFontNames=True)
    without_ligatures(font).save(f"{out}/PixelifySans-{style}.ttf")
PY

ls -l "$OUT" "$OUT/licenses"
