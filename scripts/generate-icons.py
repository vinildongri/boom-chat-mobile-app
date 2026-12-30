import os
from PIL import Image, ImageDraw

SRC_IMAGE = (
    "/home/vinil-dongri/.gemini/antigravity/brain/"
    "72672cae-6d1c-4fb2-ac2a-7d48aeac4ea9/.user_uploaded/"
    "media_1798633014672_20fb73f0.jpg"
)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS_DIR = os.path.join(ROOT, "assets")
RES_DIR = os.path.join(ROOT, "android", "app", "src", "main", "res")

MIPMAPS = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192,
}


def make_rounded_square(img: Image.Image, size: int, radius_ratio: float) -> Image.Image:
    supersample = size * 4
    resized = img.resize((size, size), Image.Resampling.LANCZOS).convert("RGBA")
    mask = Image.new("L", (supersample, supersample), 0)
    draw = ImageDraw.Draw(mask)
    radius = int(supersample * radius_ratio)
    draw.rounded_rectangle(
        [(0, 0), (supersample - 1, supersample - 1)],
        radius=radius,
        fill=255,
    )
    mask = mask.resize((size, size), Image.Resampling.LANCZOS)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(resized, (0, 0), mask)
    return out


def make_circle(img: Image.Image, size: int) -> Image.Image:
    supersample = size * 4
    # Zoom in slightly so the dark green rounded corners fill the circle cleanly
    crop_pad = int(img.width * 0.05)
    inner = img.crop((crop_pad, crop_pad, img.width - crop_pad, img.height - crop_pad))
    resized = inner.resize((size, size), Image.Resampling.LANCZOS).convert("RGBA")
    mask = Image.new("L", (supersample, supersample), 0)
    draw = ImageDraw.Draw(mask)
    draw.ellipse([(0, 0), (supersample - 1, supersample - 1)], fill=255)
    mask = mask.resize((size, size), Image.Resampling.LANCZOS)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(resized, (0, 0), mask)
    return out


def main() -> None:
    os.makedirs(ASSETS_DIR, exist_ok=True)
    im = Image.open(SRC_IMAGE).convert("RGB")
    # Exact inner BoomChat squircle bounds (excludes text label & sparkle watermark)
    cropped = im.crop((204, 204, 819, 819))

    # 1. Save high-res 512x512 icon for in-app branding (AuthScreen / Splash)
    app_icon = make_rounded_square(cropped, 512, 0.22)
    app_icon_path = os.path.join(ASSETS_DIR, "boomchat_icon.png")
    app_icon.save(app_icon_path, "PNG")
    print(f"Saved {app_icon_path}")

    # 2. Save Android launcher icons for all densities
    for folder, size in MIPMAPS.items():
        out_dir = os.path.join(RES_DIR, folder)
        os.makedirs(out_dir, exist_ok=True)

        sq_icon = make_rounded_square(cropped, size, 0.22)
        sq_path = os.path.join(out_dir, "ic_launcher.png")
        sq_icon.save(sq_path, "PNG")

        rnd_icon = make_circle(cropped, size)
        rnd_path = os.path.join(out_dir, "ic_launcher_round.png")
        rnd_icon.save(rnd_path, "PNG")

        print(f"Saved {folder} ({size}x{size})")


if __name__ == "__main__":
    main()
