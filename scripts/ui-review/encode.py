"""Encode whole review images, retaining the original PNG in its source run."""

import hashlib
import io
import json
import os
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageCms, features


def encode(item: dict, directory: Path) -> dict:
    raw = Path(item["path"]).read_bytes()
    source_hash = hashlib.sha256(raw).hexdigest()
    if item.get("expectedHash") and source_hash != item["expectedHash"]:
        raise ValueError("The legacy PNG does not match its saved hash.")
    with Image.open(io.BytesIO(raw), formats=["PNG"]) as png:
        width, height = png.size
        viewport = item["viewport"]
        ratio = item.get("pixelRatio", 1 if item["app"] == "saul" else None)
        if viewport and item["app"] == "ez":
            scale = width / viewport["width"]
            if scale >= 1 and height == round(viewport["height"] * scale):
                ratio = scale
            else:
                viewport = None
        if viewport and item.get("expectedHash") and item["app"] == "saul":
            if width != viewport["width"] or height < viewport["height"]:
                viewport = None
        factor = min(1 / (ratio or 1), 1400 / width, 16383 / height)
        size = (max(1, round(width * factor)), max(1, round(height * factor)))
        mode = "RGBA" if "A" in png.getbands() or "transparency" in png.info else "RGB"
        pixels = png.convert(mode)
        if profile := png.info.get("icc_profile"):
            pixels = ImageCms.profileToProfile(
                pixels, io.BytesIO(profile), ImageCms.createProfile("sRGB"), outputMode=mode
            )
        if size != png.size:
            pixels = pixels.resize(size, Image.Resampling.LANCZOS)
        data = io.BytesIO()
        pixels.save(data, format="WEBP", lossless=True, method=4)
    encoded = data.getvalue()
    image = hashlib.sha256(encoded).hexdigest()
    path = directory / f"{image}.webp"
    if not path.exists():
        # Publish only fully written blobs, so a killed process cannot poison the cache.
        with tempfile.NamedTemporaryFile(dir=directory, prefix=".encoding-", delete=False) as output:
            try:
                output.write(encoded)
                output.close()
                os.replace(output.name, path)
            finally:
                Path(output.name).unlink(missing_ok=True)
    return {
        "image": image,
        "bytes": len(encoded),
        "width": size[0],
        "height": size[1],
        "sourceHash": source_hash,
        "sourcePixels": {"width": width, "height": height},
        "viewport": viewport,
        "pixelRatio": ratio,
    }


def main() -> None:
    if not features.check("webp"):
        sys.exit("Screenshot review requires Pillow with WebP support.")
    if len(sys.argv) == 1:
        return
    request, directory = map(Path, sys.argv[1:])
    items = json.loads(request.read_text())
    results = []
    for item in items:
        try:
            results.append(encode(item, directory))
        except (OSError, ValueError, ImageCms.PyCMSError) as error:
            results.append({"error": str(error)})
    print(json.dumps(results))


if __name__ == "__main__":
    main()
