"""Draw Plainsail's placeholder icon set and social image from styles/tokens.json.
   python3 scripts/make-brand-assets.py
Writes app/icon.svg, app/favicon.ico, app/apple-icon.png, public/app-icon-1024.png (no transparency, for iOS),
app/opengraph-image.png (1200x630). Replace with the designer's files when they arrive (brief: replica/brand.md)."""
import json, os
from PIL import Image, ImageDraw, ImageFont

T = json.load(open("styles/tokens.json"))["color"]
INK, SAIL, WHITE, SURFACE, MUTED, TEXT = T["brand-ink"], T["brand-sail"], T["on-accent"], T["surface"], T["text-muted"], T["text"]
FONT = "/usr/share/fonts/opentype/inter/Inter-SemiBold.otf"
FONT_R = "/usr/share/fonts/opentype/inter/Inter-Regular.otf"

SVG = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
<rect width="32" height="32" rx="7" fill="{INK}"/>
<path d="M11 6.5 L11 21 L23.5 21 Z" fill="{SAIL}"/>
<rect x="7" y="23.5" width="18" height="2" rx="1" fill="{WHITE}" fill-opacity="0.85"/>
</svg>
'''

def mark(size, rounded=True):
    s = size / 32
    img = Image.new("RGBA" if rounded else "RGB", (size, size), (0, 0, 0, 0) if rounded else INK)
    d = ImageDraw.Draw(img)
    if rounded: d.rounded_rectangle([0, 0, size - 1, size - 1], radius=7 * s, fill=INK)
    d.polygon([(11 * s, 6.5 * s), (11 * s, 21 * s), (23.5 * s, 21 * s)], fill=SAIL)
    d.rounded_rectangle([7 * s, 23.5 * s, 25 * s, 25.5 * s], radius=1 * s, fill=WHITE)
    return img

os.makedirs("public", exist_ok=True)
open("app/icon.svg", "w").write(SVG)
mark(256).save("app/favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
mark(180, rounded=False).save("app/apple-icon.png")           # iOS rounds the corners itself
mark(1024, rounded=False).save("public/app-icon-1024.png")    # store icon: square, no transparency

og = Image.new("RGB", (1200, 630), SURFACE)
d = ImageDraw.Draw(og)
og.paste(mark(160), (96, 150), mark(160))
d.text((96, 350), "Plainsail", font=ImageFont.truetype(FONT, 84), fill=TEXT)
d.text((96, 455), "Plan, track and ship without the drag.", font=ImageFont.truetype(FONT_R, 40), fill=MUTED)
d.rectangle([0, 610, 1200, 630], fill=INK)
og.save("app/opengraph-image.png")
print("brand assets written")
