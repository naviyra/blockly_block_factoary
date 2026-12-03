"""Draws the app icons in public/icons. Run again only to change the icon."""
from PIL import Image, ImageDraw

PETROL, AMBER = (15, 91, 110), (242, 167, 27)
# The block outline from the favicon, on a 24-unit grid.
SHAPE = [(3, 4), (21, 4), (21, 18), (12, 18), (10, 21), (7, 21), (5, 18), (3, 18)]

def icon(size, safe):
    # Draw large and shrink, for smooth edges.
    big = size * 4
    img = Image.new('RGB', (big, big), PETROL)
    # Maskable icons may be cropped to a circle, so keep the shape in the middle 80%.
    scale = big * safe / 24
    offset = big * (1 - safe) / 2
    ImageDraw.Draw(img).polygon([(offset + x * scale, offset + (y + 0.5) * scale) for x, y in SHAPE], fill=AMBER)
    return img.resize((size, size), Image.LANCZOS)

for size in (192, 512):
    icon(size, 0.86).save(f'public/icons/icon-{size}.png', optimize=True)
    icon(size, 0.62).save(f'public/icons/maskable-{size}.png', optimize=True)
icon(180, 0.8).save('public/icons/apple-touch-icon.png', optimize=True)
