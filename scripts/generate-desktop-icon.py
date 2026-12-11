"""Generate the desktop icons and QA preview from the original portrait."""

from math import exp
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter


ROOT = Path(__file__).resolve().parents[1]
PORTRAIT = ROOT / "public" / "assets" / "portraits" / "dafeiyu_normal.webp"
ASSETS = ROOT / "electron" / "assets"
PREVIEW = ROOT / "docs" / "qa" / "playtest-v40-desktop-icon.png"
BASE_SIZE = 512
SCALE = 2
CANVAS_SIZE = (BASE_SIZE * SCALE, BASE_SIZE * SCALE)
ICON_SIZES = (16, 24, 32, 48, 64, 128, 256)


def rounded_mask(box, radius):
    mask = Image.new("L", CANVAS_SIZE)
    ImageDraw.Draw(mask).rounded_rectangle(
        tuple(coordinate * SCALE for coordinate in box),
        radius=radius * SCALE,
        fill=255,
    )
    return mask


def sea_glow():
    # Paint broad light on a small grid, then interpolate before compositing.
    grid_size = 96
    pixels = []
    for row in range(grid_size):
        y = row / (grid_size - 1)
        for column in range(grid_size):
            x = column / (grid_size - 1)
            upper_light = exp(-(((x - 0.33) / 0.46) ** 2 + ((y - 0.25) / 0.43) ** 2))
            side_light = exp(-(((x - 0.83) / 0.39) ** 2 + ((y - 0.62) / 0.40) ** 2))
            lower_haze = exp(-(((x - 0.52) / 0.45) ** 2 + ((y - 0.93) / 0.18) ** 2))
            pixels.append((
                round(13 + 49 * upper_light + 14 * side_light + 10 * lower_haze),
                round(25 + 94 * upper_light + 54 * side_light + 34 * lower_haze),
                round(51 + 100 * upper_light + 79 * side_light + 49 * lower_haze),
            ))

    gradient = Image.new("RGB", (grid_size, grid_size))
    gradient.putdata(pixels)
    return gradient.resize(CANVAS_SIZE, Image.Resampling.BICUBIC).convert("RGBA")


def soft_bottom_fade():
    fade = Image.new("L", (1, BASE_SIZE))
    fade.putdata([
        round(255 * (1 - min(1, max(0, (row - 395) / 99)) ** 1.7))
        for row in range(BASE_SIZE)
    ])
    return fade.resize(CANVAS_SIZE, Image.Resampling.BILINEAR)


def gold_trim():
    gradient = Image.new("RGB", (1, BASE_SIZE))
    bottom = (139, 116, 95)
    top = (247, 226, 183)
    gradient.putdata([
        tuple(round(light + (dark - light) * row / (BASE_SIZE - 1))
              for light, dark in zip(top, bottom))
        for row in range(BASE_SIZE)
    ])
    return gradient.resize(CANVAS_SIZE, Image.Resampling.BILINEAR).convert("RGBA")


def render_icon(portrait, *, compact=False):
    # The smaller frame gives the face and bow more room in a taskbar or tray.
    crop = (111, -39, 815, 665) if compact else (48, -49, 896, 799)
    trim_width = 7 if compact else 4
    art = portrait.crop(crop).resize(CANVAS_SIZE, Image.Resampling.LANCZOS)
    art.putalpha(ImageChops.multiply(art.getchannel("A"), soft_bottom_fade()))

    shadow = rounded_mask((19, 26, 493, 500), 112).filter(ImageFilter.GaussianBlur(8 * SCALE))
    canvas = Image.new("RGBA", CANVAS_SIZE, (8, 21, 43))
    canvas.putalpha(shadow.point(lambda alpha: alpha * 116 // 255))

    frame = Image.new("RGBA", CANVAS_SIZE, (13, 26, 53))
    frame.putalpha(rounded_mask((15, 12, 497, 494), 111))
    canvas.alpha_composite(frame)

    trim = gold_trim()
    trim.putalpha(rounded_mask((19, 16, 493, 490), 107))
    canvas.alpha_composite(trim)

    face = sea_glow()
    face.alpha_composite(art)
    face.putalpha(rounded_mask(
        (19 + trim_width, 16 + trim_width, 493 - trim_width, 490 - trim_width),
        107 - trim_width,
    ))
    canvas.alpha_composite(face)
    return canvas.resize((BASE_SIZE, BASE_SIZE), Image.Resampling.LANCZOS)


def main():
    with Image.open(PORTRAIT) as source:
        portrait = source.convert("RGBA")

    icon = render_icon(portrait)
    compact_icon = render_icon(portrait, compact=True)
    frames = {
        size: (compact_icon if size <= 32 else icon).resize((size, size), Image.Resampling.LANCZOS)
        for size in ICON_SIZES
    }

    ASSETS.mkdir(parents=True, exist_ok=True)
    PREVIEW.parent.mkdir(parents=True, exist_ok=True)
    icon.save(ASSETS / "icon.png", optimize=True)
    icon.save(
        ASSETS / "icon.ico",
        sizes=[(size, size) for size in ICON_SIZES],
        append_images=list(frames.values()),
    )
    frames[32].save(ASSETS / "tray-icon.png", optimize=True)
    frames[256].save(PREVIEW, optimize=True)


if __name__ == "__main__":
    main()
