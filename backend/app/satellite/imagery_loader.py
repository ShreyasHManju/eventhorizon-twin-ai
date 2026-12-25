"""Authentic satellite raster thumbnail loader (never fabricates fake imagery)."""
from io import BytesIO
from typing import Optional, Tuple
import httpx
import numpy as np
from PIL import Image


async def load_scene_array(
    thumbnail_url: Optional[str],
    size: Tuple[int, int] = (128, 128),
) -> Tuple[Optional[np.ndarray], str]:
    """Download an actual STAC/NASA scene preview image; return None if unavailable."""
    if not thumbnail_url or not thumbnail_url.startswith("http"):
        return None, "NO_PUBLIC_THUMBNAIL_URL"

    try:
        async with httpx.AsyncClient(timeout=12.0, follow_redirects=True) as client:
            resp = await client.get(thumbnail_url)
            resp.raise_for_status()
            img = Image.open(BytesIO(resp.content)).convert("RGB").resize(size)
            arr = np.asarray(img, dtype=np.float32) / 255.0
            return arr, "REAL_SCENE_THUMBNAIL"
    except Exception as exc:
        return None, f"DOWNLOAD_FAILED ({type(exc).__name__})"
