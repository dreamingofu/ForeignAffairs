"""Bake Meridian's local cartography. Only needed when changing regions or map style.

    uv run --with numpy --with pillow --with scipy scripts/bake_maps.py [region ...|world]

Sources: Mapzen/AWS terrain tiles (elevation), NASA GIBS Blue Marble (colour),
Natural Earth (coastlines and lakes). See README for attribution.
"""
import io, json, math, sys, urllib.request
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, gaussian_filter, zoom as resize

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public/maps"
CACHE = ROOT / "node_modules/.cache/meridian-tiles"
CACHE.mkdir(parents=True, exist_ok=True)
DEM = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
BLUE = ("https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/"
        "default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg")
NE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_{}.geojson"


def fetch(url):
    path = CACHE / url.split("//")[1].replace("/", "_")
    if not path.exists():
        for attempt in range(3):
            try:
                path.write_bytes(urllib.request.urlopen(url, timeout=30).read())
                break
            except OSError:
                if attempt == 2:
                    raise
    return path.read_bytes()


def project(lat, lng, z):
    n = 256 * 2 ** z
    s = math.sin(math.radians(lat))
    return (lng + 180) / 360 * n, (0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * n


def unproject(x, y, z):
    n = 256 * 2 ** z
    return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / n)))), x / n * 360 - 180


def mosaic(url, z, x0, y0, w, h):
    """RGB pixels of the window starting at global pixel x0,y0."""
    tx0, ty0, tx1, ty1 = x0 // 256, y0 // 256, (x0 + w - 1) // 256, (y0 + h - 1) // 256
    n = 2 ** z
    jobs = [(x, y) for y in range(max(ty0, 0), min(ty1, n - 1) + 1) for x in range(tx0, tx1 + 1)]
    with ThreadPoolExecutor(16) as pool:
        data = list(pool.map(lambda t: fetch(url.format(z=z, x=t[0] % n, y=t[1])), jobs))
    img = Image.new("RGB", (w, h))
    for (x, y), raw in zip(jobs, data):
        img.paste(Image.open(io.BytesIO(raw)).convert("RGB"), (x * 256 - x0, y * 256 - y0))
    return np.asarray(img).astype(np.float32)


def elevation(*window):
    t = mosaic(DEM, *window)
    return t[..., 0] * 256 + t[..., 1] + t[..., 2] / 256 - 32768


def hillshade(dem, metres, exaggeration, azimuth=315, altitude=42):
    dy, dx = np.gradient(dem * exaggeration, metres)
    az, alt = math.radians(azimuth), math.radians(altitude)
    lx, ly, lz = math.sin(az) * math.cos(alt), -math.cos(az) * math.cos(alt), math.sin(alt)
    return np.clip((-dx * lx - dy * ly + lz) / np.sqrt(1 + dx ** 2 + dy ** 2), 0, 1)


def mix(a, b, t):
    return a + (b - a) * t[..., None]


def rgb(*c):
    return np.array(c, np.float32)


def land_mask(z, x0, y0, w, h):
    ss = 2
    img = Image.new("L", (w * ss, h * ss))
    draw = ImageDraw.Draw(img)
    for name, fill in (("land", 255), ("lakes", 0)):
        for f in json.loads(fetch(NE.format(name)))["features"]:
            g = f["geometry"]
            for poly in (g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]):
                for i, ring in enumerate(poly):
                    pts = [project(max(min(c[1], 85.05), -85.05), c[0], z) for c in ring]
                    draw.polygon([((x - x0) * ss, (y - y0) * ss) for x, y in pts], fill=fill if i == 0 else 255 - fill)
    return np.asarray(img.resize((w, h), Image.LANCZOS)).astype(np.float32) / 255


def world():
    z, size = 4, 4096
    dem = elevation(z, 0, 0, size, size)
    land = land_mask(z, 0, 0, size, size)
    smooth = gaussian_filter(dem, 0.8)
    shade = hillshade(np.maximum(smooth, 0), 9784, 24)
    flat = math.sin(math.radians(42))
    relief = np.clip((shade - flat) * 1.0, -0.42, 0.3)
    height = np.clip(dem / 4500, 0, 1) ** 0.6
    ground = mix(np.broadcast_to(rgb(241, 236, 223), (size, size, 3)), rgb(222, 214, 196), height)
    ground = ground * (1 + relief[..., None] * 1.1)
    depth = np.clip(-gaussian_filter(dem, 2) / 6000, 0, 1) ** 0.75
    sea = mix(np.broadcast_to(rgb(154, 205, 228), (size, size, 3)), rgb(112, 175, 209), depth)
    floor = hillshade(gaussian_filter(np.minimum(dem, 0), 1.6), 9784, 7)
    sea = sea * (1 + np.clip(floor - flat, -0.25, 0.25)[..., None] * 0.42)
    # A cut-paper shadow falling south-east, plus a pale shelf hugging the coast.
    glow = gaussian_filter(land, 14)
    sea = mix(sea, rgb(186, 222, 236), np.clip(glow * 0.8, 0, 0.5))
    cast = np.roll(gaussian_filter(land, 4), (6, 5), (0, 1))
    sea = sea * (1 - 0.30 * cast[..., None])
    out = mix(sea, ground, land)
    rim = np.clip(land * (1 - land) * 4, 0, 1)
    out = out * (1 - rim[..., None] * 0.12)
    save(out, OUT / "world.webp", 80)


def region(name, spec):
    z = spec.get("bakeZoom", 8)
    w, h = spec.get("size", [2304, 1600])
    lat, lng = spec["focus"]
    cx, cy = project(lat, lng, z)
    # The guide panel covers the left, so more map is needed west of the focus.
    x0, y0 = round(cx - w * 0.57), round(cy - h / 2)
    metres = 156543 * math.cos(math.radians(lat)) / 2 ** z
    dem = elevation(z, x0, y0, w, h)
    if z > 8:
        k = 2 ** (z - 8)
        c = mosaic(BLUE, 8, x0 // k, y0 // k, w // k + 2, h // k + 2)
        colour = np.stack([resize(c[..., i], k, order=1) for i in range(3)], -1)[:h, :w]
    else:
        colour = mosaic(BLUE, z, x0, y0, w, h)
    # Blue Marble paints open water strongly blue; combine with elevation for a crisp coast.
    blueness = colour[..., 2] - colour[..., 0]
    water = ((dem <= 0.5) & (blueness > -25)) | (blueness > 22)
    water = gaussian_filter(water.astype(np.float32), 1.1)
    water = np.clip((water - 0.3) / 0.4, 0, 1)
    landc = np.stack([gaussian_filter(colour[..., i], 1.5) for i in range(3)], -1)
    grey = landc.mean(-1, keepdims=True)
    landc = grey + (landc - grey) * 1.22
    landc = landc * rgb(1.05, 1.0, 0.92)
    green = np.clip((dem - 500) / 1500, 0, 1) * np.clip((150 - grey[..., 0]) / 60, 0, 1)
    landc = mix(landc, rgb(92, 104, 44), green * 0.6)
    mean = np.average(landc.mean(-1), weights=1 - water + 1e-3)
    landc = landc * np.clip(118 / mean, 0.8, 1.7)
    flat = math.sin(math.radians(42))
    relief = np.maximum(dem, 0)
    slope = np.percentile(np.hypot(*np.gradient(relief, metres)), 90)
    exaggeration = float(np.clip(0.55 / max(slope, 0.01), 1.6, 9))
    fine = hillshade(gaussian_filter(relief, 0.6), metres, exaggeration)
    broad = hillshade(gaussian_filter(relief, 5), metres, exaggeration * 1.6)
    shade = 0.65 * fine + 0.35 * broad
    landc = landc * (0.2 + 0.84 * (shade / flat) ** 1.35)[..., None]
    dist = distance_transform_edt(water > 0.5) * metres / 1000
    shallow = np.exp(-dist / 9) * 0.62 + np.exp(-np.maximum(-dem, 0) / 9) * 0.38
    shallow = gaussian_filter(shallow, 1.5)
    seac = mix(np.broadcast_to(rgb(4, 45, 64), (h, w, 3)), rgb(10, 104, 108), np.clip(shallow * 1.5, 0, 1))
    seac = mix(seac, rgb(58, 160, 142), np.clip(shallow * 1.9 - 1.0, 0, 1))
    seac = seac * (0.93 + 0.14 * gaussian_filter(np.random.default_rng(7).random((h, w)), 7)[..., None])
    out = mix(landc, seac, water)
    # Feather the edges so the image melts into whatever layer lies beneath it.
    ramp = lambda n: np.clip(np.minimum(np.arange(n), np.arange(n)[::-1]) / 110, 0, 1)
    alpha = np.minimum.outer(ramp(h), ramp(w))
    alpha = alpha * alpha * (3 - 2 * alpha)
    save(np.dstack([out, alpha * 255]), OUT / f"{name}.webp", 76)
    north, west = unproject(x0, y0, z)
    south, east = unproject(x0 + w, y0 + h, z)
    return [[round(south, 5), round(west, 5)], [round(north, 5), round(east, 5)]]


def save(pixels, path, quality):
    Image.fromarray(np.clip(pixels, 0, 255).astype(np.uint8)).save(path, quality=quality, method=6)
    print(path.name, path.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    regions = json.loads((ROOT / "src/data/regions.json").read_text())
    wanted = sys.argv[1:] or ["world", *regions]
    OUT.mkdir(parents=True, exist_ok=True)
    bounds_file = ROOT / "src/data/region-bounds.json"
    bounds = json.loads(bounds_file.read_text()) if bounds_file.exists() else {}
    if "world" in wanted:
        wanted.remove("world")
        world()
    with ProcessPoolExecutor(4) as pool:
        bounds.update(zip(wanted, pool.map(region, wanted, [regions[n] for n in wanted])))
    bounds_file.write_text(json.dumps(bounds, indent=2) + "\n")
