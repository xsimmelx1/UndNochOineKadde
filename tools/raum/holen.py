# python -I tools/raum/holen.py <Zielordner>  –  lädt die CC0-Scans von Poly Haven (polyhaven.com), aus denen die Pokerräume gebaut sind.
# Modelle als glTF mit 1k-Bildern nach <Ziel>/m/<id>/, Oberflächen (Farbe, Normalen, AO/Rauheit/Metall) nach <Ziel>/t/<id>/
import sys, os, json, hashlib, urllib.request
from concurrent.futures import ThreadPoolExecutor
ZIEL = sys.argv[1]
MODELLE = """modular_fire_escape exterior_aircon_unit metal_trash_can trashbag barrel_03 cardboard_box_01 wooden_crate_01 wooden_crate_02 old_tyre modular_metal_gutter
street_rat industrial_wall_sconce industrial_caged_sconce rollershutter_door utility_box_01 plastic_crate_01 painted_wooden_chair_02 steel_frame_shelves_01 worn_metal_rack
wine_barrel_01 dartboard wine_bottles_01 barrel_stove hanging_industrial_lamp modular_industrial_pipes_01 vintage_suitcase CashRegister_01 Television_01 ArmChair_01
modern_arm_chair_01 treasure_chest boombox Lantern_01 Chandelier_03 fancy_picture_frame_01 fancy_picture_frame_02 ornate_mirror_01 marble_bust_01 horse_statue_01
pachira_aquatica_01 brass_candleholders brass_goblets vintage_cabinet_01 GothicCabinet_01 sofa_02 old_military_crate wooden_military_crate vintage_grandfather_clock_01
bull_head lion_head wooden_ladder metal_tool_chest cigarette_pack vintage_lighter dining_chair_02 concrete_cat_statue security_camera_01 power_box_01""".split()
FLAECHEN = """red_brick_03 factory_brick castle_brick_02_red worn_brick_wall whitewashed_brick damaged_plaster asphalt_02 cobblestone_floor_08 damaged_concrete_floor
wood_table_worn weathered_planks dark_wooden_planks herringbone_parquet black_walnut_veneer_02 rosewood_veneer1 brown_leather leather_red_03 velour_velvet
quatrefoil_jacquard_fabric marble_01 rusty_metal_02 green_metal_rust dirty_carpet wool_boucle floor_tiles_06""".split()
def hol(url):
    for k in range(4):
        try: return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "asset-browser/1.0"}), timeout=90).read()
        except Exception as e: err = e
    raise err
def sichern(url, md5, ziel):
    if not os.path.abspath(ziel).startswith(os.path.abspath(ZIEL)): raise ValueError("Pfad führt hinaus: " + ziel)
    if os.path.exists(ziel) and hashlib.md5(open(ziel, "rb").read()).hexdigest() == md5: return 0
    d = hol(url)
    if hashlib.md5(d).hexdigest() != md5: raise ValueError("Prüfsumme falsch: " + url)
    os.makedirs(os.path.dirname(ziel), exist_ok=True); open(ziel, "wb").write(d); return len(d)
def modell(i):
    f = json.loads(hol("https://api.polyhaven.com/files/" + i))["gltf"]["1k"]["gltf"]; d = os.path.join(ZIEL, "m", i)
    n = sichern(f["url"], f["md5"], os.path.join(d, "modell.gltf"))
    return i, n + sum(sichern(x["url"], x["md5"], os.path.join(d, p)) for p, x in f["include"].items())
def flaeche(i):
    f = json.loads(hol("https://api.polyhaven.com/files/" + i)); d = os.path.join(ZIEL, "t", i); n = 0
    for name, key in (("farbe", "Diffuse" if "Diffuse" in f else "coll1"), ("normal", "nor_gl"), ("arm", "arm")):
        if key in f: x = f[key]["2k"]["jpg"]; n += sichern(x["url"], x["md5"], os.path.join(d, name + ".jpg"))
        else: print("  fehlt:", i, key, list(f))
    return i, n
jobs = [(modell, i) for i in MODELLE] + [(flaeche, i) for i in FLAECHEN]; summe = 0
def lauf(j):
    try: return j[0](j[1])
    except Exception as e: return j[1], e
with ThreadPoolExecutor(6) as ex:
    for i, n in ex.map(lauf, jobs):
        if isinstance(n, Exception): print("FEHLER", i, repr(n)[:200])
        else: summe += n
print(f"{len(jobs)} Dateigruppen, {summe/1e6:.0f} MB neu geladen")
