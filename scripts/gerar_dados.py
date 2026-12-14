"""Gera as entradas brutas e os artefatos estáticos do CAR Lake Aberto."""
import hashlib
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

import geopandas as gpd
import pyarrow.parquet as pq
import shapefile
from shapely.geometry import Polygon, box, mapping, shape

VERSION = "2026-12-14"
ROOT = Path(__file__).resolve().parents[1] / "demo-data"
# Pontos de referência para distribuição sintética. Não são limites municipais.
CITIES = [
    ("Piripiri", "Piripiri", -41.78, -4.27), ("Teresina", "Teresina", -42.80, -5.09),
    ("Parnaíba", "Parnaiba", -41.78, -2.91), ("Picos", "Picos", -41.47, -7.08),
    ("Floriano", "Floriano", -43.02, -6.77), ("Campo Maior", "Campo-Maior", -42.17, -4.83),
    ("Pedro II", "Pedro-II", -41.46, -4.42), ("Piracuruca", "Piracuruca", -41.70, -3.93),
    ("Oeiras", "Oeiras", -42.13, -7.02), ("São Raimundo Nonato", "Sao-Raimundo-Nonato", -42.69, -9.01),
    ("Bom Jesus", "Bom-Jesus", -44.36, -9.07), ("Uruçuí", "Urucui", -44.55, -7.23),
]
UNCOVERED = {"Oeiras", "Uruçuí"}


def dump(path, data):
    destination = ROOT / path
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return destination


def feature(geometry, properties):
    return {"type": "Feature", "geometry": mapping(geometry), "properties": properties}


def collection(features):
    return {"type": "FeatureCollection", "features": features}


def write_shape_zip(layers):
    folder = ROOT / "raw" / "embargos"
    folder.mkdir(parents=True, exist_ok=True)
    from io import BytesIO

    buffers = {key: BytesIO() for key in ("shp", "shx", "dbf")}
    with shapefile.Writer(**buffers, shapeType=shapefile.POLYGON) as writer:
        writer.field("id", "C", size=24)
        writer.field("municipio", "C", size=32)
        for layer in layers:
            writer.shape(layer["geometry"])
            writer.record(layer["properties"]["id"], layer["properties"]["municipio"])
    with ZipFile(folder / "camada-demo.zip", "w") as archive:
        for key, stream in buffers.items():
            archive.writestr(ZipInfo(f"camada-demo.{key}"), stream.getvalue(), compress_type=ZIP_DEFLATED)
        projection = gpd.GeoSeries([], crs="OGC:CRS84").crs.to_wkt()
        archive.writestr(ZipInfo("camada-demo.prj"), projection, compress_type=ZIP_DEFLATED)


def normalize(records, reference):
    seen = set()
    cleaned = []
    stats = {"duplicados": 0, "invalidos": 0, "ausentes_tratados": 0}
    for item in records:
        raw = item["properties"]
        geom = shape(item["geometry"])
        identifier = raw["ID_CAR"].strip().upper()
        if identifier in seen:
            stats["duplicados"] += 1
            continue
        if not geom.is_valid:
            stats["invalidos"] += 1
            continue
        seen.add(identifier)
        if not raw["CATEGORIA"]:
            stats["ausentes_tratados"] += 1
        cleaned.append({
            "codigo_car": identifier, "uf": raw["ESTADO"].upper(),
            "municipio": reference[raw["MUNICIPIO"].strip().casefold()],
            "area_ha": float(raw["AREA_HA"].replace(",", ".")),
            "categoria": raw["CATEGORIA"] or "não informada",
            "versao": VERSION, "geometry": geom,
        })
    return cleaned, stats


def describe(path, city, slug, preview):
    file = pq.ParquetFile(path)
    geo = json.loads(file.metadata.metadata[b"geo"])
    groups = []
    for index in range(file.num_row_groups):
        group = file.metadata.row_group(index)
        groups.append({"registros": group.num_rows, "colunas": [
            {"nome": column.path_in_schema, "bytes_comprimidos": column.total_compressed_size}
            for column in (group.column(i) for i in range(group.num_columns))
        ]})
    return {
        "municipio": city, "slug": slug, "path": path.relative_to(ROOT).as_posix(),
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(), "bytes": path.stat().st_size,
        "registros": file.metadata.num_rows, "compressao": file.metadata.row_group(0).column(0).compression,
        "esquema": [{"nome": field.name, "tipo": str(field.type)} for field in file.schema_arrow],
        "geo": geo, "grupos": groups, "previa": preview,
    }


def main():
    raw = []
    embargo = []
    clearing = []
    for city_index, (city, slug, x, y) in enumerate(CITIES):
        for idx in range(100):
            left = x - 0.07 + idx % 10 * .014
            bottom = y - 0.07 + idx // 10 * .014
            side = 0.005 + (idx * 17 % 37) * .0002
            area = round(side ** 2 * 1_230_000, 2)
            raw.append(feature(box(left, bottom, left + side, bottom + side), {
                "ID_CAR": f" car-demo-{city_index * 100 + idx + 1:03d} ", "ESTADO": "pi",
                "MUNICIPIO": f" {city.lower()} ", "AREA_HA": str(area).replace(".", ","),
                "CATEGORIA": None if idx % 17 == 0 else "imóvel rural",
            }))
        if city not in UNCOVERED:
            for key, target, bounds, kind in [
                ("EMB", embargo, (x - .073, y - .072, x - .035, y - .041), "embargo sintético"),
                ("DES", clearing, (x - .014, y - .009, x + .033, y + .034), "desmatamento sintético"),
            ]:
                target.append(feature(box(*bounds), {
                    "id": f"{key}-DEMO-{city_index + 1:02d}", "municipio": city, "tipo": kind,
                    "fonte": "camada_demonstrativa", "versao": VERSION,
                }))
    raw.append(raw[0])
    raw.append(feature(Polygon([(0, 0), (1, 1), (0, 1), (1, 0), (0, 0)]), {
        **raw[0]["properties"], "ID_CAR": "CAR-DEMO-INVALIDO",
    }))
    raw_file = dump("raw/car/imoveis-demo.geojson", collection(raw))
    write_shape_zip(embargo)
    dump("raw/desmatamento/camada-demo.geojson", collection(clearing))

    cleaned, stats = normalize(raw, {city.casefold(): city for city, *_ in CITIES})
    partitions = []
    features = []
    for city, slug, *_ in CITIES:
        items = [row for row in cleaned if row["municipio"] == city]
        frame = gpd.GeoDataFrame(items, geometry="geometry", crs="OGC:CRS84").to_crs("EPSG:4326")
        frame["area_ha"] = frame.to_crs("EPSG:6933").geometry.area.div(10_000).round(2)
        output = ROOT / f"processed/car/versao={VERSION}/uf=PI/municipio={slug}/imoveis.parquet"
        output.parent.mkdir(parents=True, exist_ok=True)
        frame.to_parquet(output, index=False, schema_version="1.1.0", compression="zstd",
                         row_group_size=25, write_covering_bbox=True)
        current = json.loads(frame.to_json(drop_id=True))["features"]
        features.extend(current)
        partitions.append(describe(output, city, slug, [item["properties"] for item in current[:5]]))
    dump("published/imoveis-demo.geojson", collection(features))
    dump("published/camadas-demo.geojson", collection(embargo + clearing))
    dump("published/manifest.json", {
        "versao": VERSION, "atualizado_em": f"{VERSION}T00:00:00Z", "sintetico": True,
        "recebidos": len(raw), "publicados": len(cleaned), "normalizacao": stats,
        "particoes": partitions, "sem_cobertura": sorted(UNCOVERED), "amostra_entrada": raw[0],
        "entradas": [
            {"path": path, "bytes": (ROOT / path).stat().st_size, "registros": qty}
            for path, qty in [("raw/car/imoveis-demo.geojson", len(raw)),
                              ("raw/embargos/camada-demo.zip", len(embargo)),
                              ("raw/desmatamento/camada-demo.geojson", len(clearing))]
        ],
    })
    print(f"{len(cleaned)} imóveis, {len(partitions)} partições · {raw_file.stat().st_size} bytes de entrada CAR")


if __name__ == "__main__":
    main()
