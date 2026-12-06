#!/usr/bin/env python3
"""Turn the two raw player dumps into the compact JSON the game loads.

Inputs (tools/raw/):
  fc27_players.csv    EA public ratings API snapshot, edition fc27, 2026-09-12
  fifa18_players.csv  sofifa scrape of FIFA 18 (Sept 2017)
  badges.json         club crest / nation flag URLs harvested from EA (optional)

Outputs (data/<edition>/):
  meta.json      edition label, season, league table, club->league map
  clubs.json     one row per club: strength, finances, colours, crest
  players.json   one row per player: identity, ratings, 34 attributes, economy

Both editions are normalised to exactly the same schema so the game never has to
branch on which one is loaded.

FIFA 18 ships real value / wage / potential. The FC 27 ratings API does not publish
any of those three, so they are modelled here -- see derive_economy() and
derive_potential(), which fit the relationship on the FIFA 18 rows and transfer it.
"""
import csv
import json
import math
import os
import re
import statistics
import unicodedata
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
RAW = os.path.join(HERE, "raw")
OUT = os.path.join(ROOT, "data")

# ---------------------------------------------------------------- attributes

# The 34 attributes every player carries, in fixed order. Both sources have all of
# them; only the column names differ.
ATTRS = [
    "crossing", "finishing", "heading", "shortPass", "volleys",
    "dribbling", "curve", "fkAccuracy", "longPass", "ballControl",
    "acceleration", "sprintSpeed", "agility", "reactions", "balance",
    "shotPower", "jumping", "stamina", "strength", "longShots",
    "aggression", "interceptions", "positioning", "vision", "penalties",
    "composure", "marking", "standTackle", "slideTackle",
    "gkDiving", "gkHandling", "gkKicking", "gkPositioning", "gkReflexes",
]

FC27_ATTR_COL = {
    "crossing": "attacking_crossing", "finishing": "attacking_finishing",
    "heading": "attacking_heading_accuracy", "shortPass": "attacking_short_passing",
    "volleys": "attacking_volleys", "dribbling": "skill_dribbling",
    "curve": "skill_curve", "fkAccuracy": "skill_fk_accuracy",
    "longPass": "skill_long_passing", "ballControl": "skill_ball_control",
    "acceleration": "movement_acceleration", "sprintSpeed": "movement_sprint_speed",
    "agility": "movement_agility", "reactions": "movement_reactions",
    "balance": "movement_balance", "shotPower": "power_shot_power",
    "jumping": "power_jumping", "stamina": "power_stamina",
    "strength": "power_strength", "longShots": "power_long_shots",
    "aggression": "mentality_aggression", "interceptions": "mentality_interceptions",
    "positioning": "mentality_positioning", "vision": "mentality_vision",
    "penalties": "mentality_penalties", "composure": "mentality_composure",
    "marking": "defending_awareness", "standTackle": "defending_standing_tackle",
    "slideTackle": "defending_sliding_tackle", "gkDiving": "goalkeeping_diving",
    "gkHandling": "goalkeeping_handling", "gkKicking": "goalkeeping_kicking",
    "gkPositioning": "goalkeeping_positioning", "gkReflexes": "goalkeeping_reflexes",
}

F18_ATTR_COL = {
    "crossing": "crossing", "finishing": "finishing", "heading": "heading_accuracy",
    "shortPass": "short_passing", "volleys": "volleys", "dribbling": "dribbling",
    "curve": "curve", "fkAccuracy": "free_kick_accuracy", "longPass": "long_passing",
    "ballControl": "ball_control", "acceleration": "acceleration",
    "sprintSpeed": "sprint_speed", "agility": "agility", "reactions": "reactions",
    "balance": "balance", "shotPower": "shot_power", "jumping": "jumping",
    "stamina": "stamina", "strength": "strength", "longShots": "long_shots",
    "aggression": "aggression", "interceptions": "interceptions",
    "positioning": "positioning", "vision": "vision", "penalties": "penalties",
    "composure": "composure", "marking": "marking", "standTackle": "standing_tackle",
    "slideTackle": "sliding_tackle", "gkDiving": "gk_diving",
    "gkHandling": "gk_handling", "gkKicking": "gk_kicking",
    "gkPositioning": "gk_positioning", "gkReflexes": "gk_reflexes",
}

POSITIONS = ["GK", "RB", "RWB", "CB", "LB", "LWB", "CDM", "CM", "CAM",
             "RM", "LM", "RW", "LW", "CF", "ST"]

# FIFA 18 carries side-specific prefers_* flags; fold them onto canonical positions.
F18_POS_FOLD = {
    "gk": "GK", "rb": "RB", "lb": "LB", "rwb": "RWB", "lwb": "LWB",
    "cb": "CB", "rcb": "CB", "lcb": "CB", "cdm": "CDM", "rdm": "CDM", "ldm": "CDM",
    "cm": "CM", "rcm": "CM", "lcm": "CM", "cam": "CAM", "ram": "CAM", "lam": "CAM",
    "rm": "RM", "lm": "LM", "rw": "RW", "lw": "LW",
    "cf": "CF", "rf": "CF", "lf": "CF", "st": "ST", "rs": "ST", "ls": "ST",
}


def num(v, default=0):
    try:
        f = float(v)
        return default if f != f else f
    except (TypeError, ValueError):
        return default


def ival(v, default=0):
    return int(round(num(v, default)))


def seeded(n, salt=0):
    """Deterministic 0..1 from an integer id -- same player, same roll, every build."""
    x = (n * 2654435761 + salt * 40503 + 12345) & 0xFFFFFFFF
    x ^= (x >> 15)
    x = (x * 2246822519) & 0xFFFFFFFF
    x ^= (x >> 13)
    x = (x * 3266489917) & 0xFFFFFFFF
    x ^= (x >> 16)
    return x / 0xFFFFFFFF


def strip_accents(s):
    return "".join(c for c in unicodedata.normalize("NFKD", s)
                   if not unicodedata.combining(c))


def norm_key(s):
    return re.sub(r"[^a-z0-9]", "", strip_accents(s or "").lower())


# Club-type words and ornaments that differ between the two sources' spellings of
# the same club: "Real Madrid CF" vs "Real Madrid", "1. FC Köln" vs "FC Koln".
CLUB_NOISE = {
    "fc", "cf", "afc", "sc", "ac", "as", "ss", "ssc", "rc", "cd", "ud", "sv",
    "fk", "bk", "if", "sk", "nk", "hc", "vfl", "vfb", "tsg", "fsv", "msv", "spvgg",
    "bsc", "club", "clube", "sociedad", "calcio", "futbol", "football", "futebol",
    "deportivo", "atletico", "athletic", "sporting", "real", "united", "city",
    "town", "county", "rovers", "wanderers", "albion", "athletic", "futbolclub",
    "de", "do", "da", "du", "des", "del", "la", "le", "el", "and", "y",
    "1", "04", "05", "96", "1899", "1900", "1902", "1904", "1909", "ii",
}


# Clubs the two sources name differently enough that no amount of token-stripping
# joins them up. Keyed by norm_key of the edition's spelling -> EA's spelling.
CLUB_ALIASES = {
    "athleticclubdebilbao": "Athletic Club",
    "bayer04leverkusen": "Leverkusen",
    "borussiamonchengladbach": "M'gladbach",
    "brightonhovealbion": "Brighton",
    "eintrachtfrankfurt": "Frankfurt",
    "fcbayernmunich": "FC Bayern München",
    "herthabscberlin": "Hertha BSC",
    "latium": "SS Lazio",
    "leicestercity": "Leicester City",
    "milan": "Milano FC",
    "parissaintgermain": "Paris SG",
    "realbetisbalompie": "Real Betis",
    "sportinglisbon": "Sporting CP",
    "tottenhamhotspur": "Spurs",
    "westbromwichalbion": "West Brom",
}


def club_loose_key(name):
    """A forgiving key for matching the same club across two naming conventions."""
    words = re.split(r"[^a-z0-9]+", strip_accents(name or "").lower())
    kept = [w for w in words if w and w not in CLUB_NOISE]
    # If stripping removed everything ("Real Madrid" is all noise words), fall back.
    return "".join(kept) if kept else norm_key(name)


# ------------------------------------------------------------------ loading

def load_fc27():
    """EA ratings snapshot -> normalised player dicts (men's football only)."""
    path = os.path.join(RAW, "fc27_players.csv")
    out = []
    with open(path, encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r.get("gender") == "Women's Football":
                continue
            if not r.get("club", "").strip():
                continue
            # birthdate is DD-MM-YYYY; season starts 1 July 2026
            bits = (r.get("birthdate") or "").split("-")
            if len(bits) != 3:
                continue
            day, month, year = (int(b) for b in bits)
            age = 2026 - year - (1 if (month, day) > (7, 1) else 0)
            if not (14 <= age <= 48):
                continue

            first = (r.get("first_name") or "").strip()
            last = (r.get("last_name") or "").strip()
            common = (r.get("common_name") or "").strip()
            full = (first + " " + last).strip() or common
            short = common or ((first[:1] + ". " + last).strip() if first and last else full)

            pos = (r.get("position") or "").strip().upper()
            if pos not in POSITIONS:
                continue
            alt = [p for p in (r.get("alternate_positions") or "").upper().split()
                   if p in POSITIONS and p != pos]

            attrs = [max(1, min(99, ival(r.get(FC27_ATTR_COL[a])))) for a in ATTRS]
            traits = [t.strip() for t in (r.get("playstyles") or "").split(",") if t.strip()]

            out.append({
                "id": ival(r["player_id"]),
                "name": short, "fullName": full,
                "pos": pos, "alt": alt,
                "club": r["club"].strip(), "league": r["league"].strip(),
                "nat": r["nationality"].strip(),
                "age": age, "birth": f"{year:04d}-{month:02d}-{day:02d}",
                "ovr": ival(r["overall_rating"]),
                "foot": (r.get("preferred_foot") or "Right").strip(),
                "sm": max(1, min(5, ival(r.get("skill_moves"), 3))),
                "wf": max(1, min(5, ival(r.get("weak_foot"), 3))),
                "height": ival(r.get("height_cm"), 180) or 180,
                "weight": ival(r.get("weight_kg"), 75) or 75,
                "attrs": attrs,
                "traits": traits[:6],
                "pot": None, "value": None, "wage": None,
                "workAtt": None, "workDef": None, "rep": None,
            })
    return out


def load_fifa18():
    """sofifa FIFA 18 scrape -> the same normalised shape, keeping its real economy."""
    path = os.path.join(RAW, "fifa18_players.csv")
    out = []
    with open(path, encoding="utf-8") as f:
        for r in csv.DictReader(f):
            club = (r.get("club") or "").strip()
            league = (r.get("league") or "").strip()
            if not club or not league:
                continue
            age = ival(r.get("age"))
            if not (14 <= age <= 48):
                continue

            # Real position comes from the prefers_* flag block.
            prefs = []
            for col, canon in F18_POS_FOLD.items():
                if (r.get("prefers_" + col) or "").strip().lower() == "true":
                    prefs.append(canon)
            if not prefs:
                # Fall back to the best positional rating the scrape carries.
                best, bestv = None, -1
                for col, canon in F18_POS_FOLD.items():
                    v = num(r.get(col), -1)
                    if v > bestv:
                        best, bestv = canon, v
                prefs = [best or "CM"]
            seen, ordered = set(), []
            for p in prefs:
                if p not in seen:
                    seen.add(p)
                    ordered.append(p)
            pos, alt = ordered[0], ordered[1:4]

            attrs = [max(1, min(99, ival(r.get(F18_ATTR_COL[a])))) for a in ATTRS]

            traits = []
            for col in r:
                if col.endswith("_trait") and (r[col] or "").strip().lower() == "true":
                    traits.append(col[:-6].replace("_", " ").title())

            full = (r.get("full_name") or r.get("name") or "").strip()
            out.append({
                "id": ival(r["ID"]),
                "name": (r.get("name") or full).strip(), "fullName": full,
                "pos": pos, "alt": alt,
                "club": club, "league": league,
                "nat": (r.get("nationality") or "").strip(),
                "age": age, "birth": (r.get("birth_date") or "").strip(),
                "ovr": ival(r["overall"]),
                "pot": max(ival(r["overall"]), ival(r["potential"])),
                "value": ival(r.get("eur_value")),
                "wage": ival(r.get("eur_wage")),
                "foot": (r.get("preferred_foot") or "Right").strip(),
                "sm": max(1, min(5, ival(r.get("skill_moves"), 3))),
                "wf": max(1, min(5, ival(r.get("weak_foot"), 3))),
                "rep": max(1, min(5, ival(r.get("international_reputation"), 1))),
                "height": ival(r.get("height_cm"), 180) or 180,
                "weight": ival(r.get("weight_kg"), 75) or 75,
                "attrs": attrs,
                "traits": traits[:6],
                "workAtt": (r.get("work_rate_att") or "Medium").strip(),
                "workDef": (r.get("work_rate_def") or "Medium").strip(),
            })
    return out


# ------------------------------------------------------- modelled fields

def fit_curves(f18):
    """Learn potential-growth and log-value/log-wage surfaces from the FIFA 18 rows.

    FIFA 18 is the only source here with real values, so it supplies the shape that
    gets transferred onto FC 27. Keyed on (age bucket, overall bucket); sparse cells
    fall back to the nearest populated neighbour at build time.
    """
    growth, value, wage = defaultdict(list), defaultdict(list), defaultdict(list)
    for p in f18:
        key = (min(38, max(16, p["age"])), min(94, max(45, p["ovr"])))
        growth[key].append(p["pot"] - p["ovr"])
        if p["value"] > 0:
            value[key].append(math.log(p["value"]))
        if p["wage"] > 0:
            wage[key].append(math.log(p["wage"]))
    return (
        {k: statistics.median(v) for k, v in growth.items()},
        {k: statistics.median(v) for k, v in value.items()},
        {k: statistics.median(v) for k, v in wage.items()},
    )


def lookup(curve, age, ovr, default):
    """Nearest-cell lookup: widen the search ring until something is populated."""
    age = min(38, max(16, age))
    ovr = min(94, max(45, ovr))
    for ring in range(0, 9):
        best, bestd = None, None
        for da in range(-ring, ring + 1):
            for do in range(-ring, ring + 1):
                v = curve.get((age + da, ovr + do))
                if v is None:
                    continue
                d = abs(da) + abs(do)
                if bestd is None or d < bestd:
                    best, bestd = v, d
        if best is not None:
            return best
    return default


# How much a league inflates what a player there is worth and paid, and how rich its
# clubs are. FIFA 18's own values already bake the first part in; FC 27's modelled
# ones need it applied explicitly. Either way the tier also drives club budgets,
# reputation and prize money, so BOTH editions' league names have to appear here --
# a name that is missing silently falls back to DEFAULT_TIER, which left every
# FIFA 18 club, Real Madrid included, on a bottom-division budget.
LEAGUE_TIER = {
    # --- FIFA 18 league names ---
    "English Premier League": 1.45, "Spanish Primera División": 1.25,
    "Italian Serie A": 1.18, "German Bundesliga": 1.18, "French Ligue 1": 1.08,
    "Portuguese Primeira Liga": 0.92, "Holland Eredivisie": 0.9,
    "Turkish Süper Lig": 0.8, "English Championship": 0.78,
    "Russian Premier League": 0.78, "USA Major League Soccer": 0.72,
    "Belgian First Division A": 0.7, "Mexican Liga MX": 0.6,
    "Campeonato Brasileiro Série A": 0.62, "Argentinian Superliga": 0.45,
    "Spanish Segunda División": 0.62, "German 2. Bundesliga": 0.6,
    "Italian Serie B": 0.58, "French Ligue 2": 0.52, "English League One": 0.3,
    "English League Two": 0.18, "German 3. Liga": 0.3, "Scottish Premiership": 0.45,
    "Polish Ekstraklasa": 0.5, "Swedish Allsvenskan": 0.42,
    "Norwegian Eliteserien": 0.4, "Danish Superliga": 0.58,
    "Swiss Super League": 0.6, "Austrian Football Bundesliga": 0.5,
    "Japanese J1 League": 0.5, "Korean K League Classic": 0.4,
    "Chinese Super League": 0.42, "Chilian Primera División": 0.35,
    "Colombian Primera A": 0.35, "Australian Hyundai A-League": 0.35,
    "Greek Super League": 0.4, "Czech Republic Gambrinus Liga": 0.4,
    "Ukrainian Premier League": 0.45, "Romanian Liga I": 0.3,
    "South African Premier Division": 0.25, "Saudi Abdul L. Jameel League": 0.4,
    "Republic of Ireland Airtricity League": 0.2, "Finnish Veikkausliiga": 0.22,
    "Croatian Prva HNL": 0.3, "Hungarian Nemzeti Bajnokság I": 0.25,
    "Turkish 1. Lig": 0.3, "Rep. of Ireland Airtricity League": 0.2,
    "Saudi Professional League": 0.4, "Rep. Ireland Premier Division": 0.2,

    # --- EA SPORTS FC 27 league names ---
    "Premier League": 1.45, "LALIGA EA SPORTS": 1.25, "Serie A Enilive": 1.18,
    "Bundesliga": 1.18, "Ligue 1 McDonald's": 1.08, "Liga Portugal": 0.92,
    "Eredivisie": 0.9, "ROSHN Saudi League": 1.0, "Trendyol Süper Lig": 0.8,
    "EFL Championship": 0.78, "MLS": 0.72, "1A Pro League": 0.7,
    "Brack Super League": 0.6, "SUPERLIGA": 0.58, "Ekstraklasa": 0.5,
    "Bundesliga 2": 0.6, "LALIGA HYPERMOTION": 0.62, "Serie BKT": 0.58,
    "Ligue 2 BKT": 0.52, "CONMEBOL Libertadores": 0.62,
    "CONMEBOL Sudamericana": 0.5, "LPF": 0.45, "Liga BBVA MX": 0.6,
    "EFL League One": 0.3, "EFL League Two": 0.18, "3. Liga": 0.3,
    "K League 1": 0.4, "CSL": 0.42, "Allsvenskan": 0.42, "Eliteserien": 0.4,
    "Metropolitan Division": 0.55, "Ö. Bundesliga": 0.5, "Isuzu UTE A League": 0.35,
}
DEFAULT_TIER = 0.4

# Nine seasons of transfer-market inflation between the two snapshots, calibrated so
# the FC 27 distribution lands on real 2026 anchors: a ~€185m ceiling, a top-50
# player around €70-90m, and a squad-filler Championship pro in the low hundreds of
# thousands. check_calibration() below prints the percentiles these produce.
MARKET_INFLATION = 1.20
WAGE_INFLATION = 1.26

# The FIFA 18 value surface was fitted across all leagues pooled, so it already
# embeds most of the league effect -- applying LEAGUE_TIER raw on top would count it
# twice. Centre it on a mid-table top-five league and compress the spread.
LEAGUE_PIVOT = 0.78
LEAGUE_EXPONENT = 0.38


def derive_potential(p, growth):
    """FC 27 only. Median growth for the player's age/rating, plus a stable roll."""
    base = lookup(growth, p["age"], p["ovr"], 0)
    roll = seeded(p["id"], 7)
    # Long right tail: most players get roughly the median, a few are wonderkids.
    if roll > 0.93:
        bonus = 3 + roll * 5
    elif roll > 0.75:
        bonus = 1 + roll * 2
    elif roll < 0.12:
        bonus = -2
    else:
        bonus = 0
    youth = max(0.0, (24 - p["age"]) / 8.0)
    pot = p["ovr"] + base + bonus * youth
    return int(max(p["ovr"], min(96, round(pot))))


def derive_economy(p, value_curve, wage_curve):
    """FC 27 only. Transfer the FIFA 18 surface, then apply league and potential."""
    tier = LEAGUE_TIER.get(p["league"], DEFAULT_TIER)
    lf = (tier / LEAGUE_PIVOT) ** LEAGUE_EXPONENT
    lv = lookup(value_curve, p["age"], p["ovr"], math.log(250_000))
    lw = lookup(wage_curve, p["age"], p["ovr"], math.log(3_000))

    # A high ceiling is itself worth money, more so the younger the player.
    gap = max(0, p["pot"] - p["ovr"])
    pot_mult = 1 + gap * (0.06 if p["age"] <= 23 else 0.022)

    jitter = 0.88 + seeded(p["id"], 11) * 0.26
    value = math.exp(lv) * MARKET_INFLATION * lf * pot_mult * jitter
    wage = math.exp(lw) * WAGE_INFLATION * lf * (0.9 + seeded(p["id"], 13) * 0.25)

    return round_money(value), round_wage(wage)


def round_money(v):
    v = max(20_000, v)
    if v >= 20_000_000:
        step = 500_000
    elif v >= 5_000_000:
        step = 250_000
    elif v >= 1_000_000:
        step = 50_000
    elif v >= 200_000:
        step = 10_000
    else:
        step = 5_000
    return int(round(v / step) * step)


def round_wage(v):
    v = max(500, v)
    step = 5_000 if v >= 100_000 else (1_000 if v >= 20_000 else (500 if v >= 5_000 else 100))
    return int(round(v / step) * step)


def derive_work_rates(p):
    """FC 27 has no work rates; read them off stamina / aggression / defensive work."""
    a = dict(zip(ATTRS, p["attrs"]))
    att = a["positioning"] * 0.5 + a["stamina"] * 0.3 + a["finishing"] * 0.2
    dfn = a["interceptions"] * 0.45 + a["aggression"] * 0.3 + a["standTackle"] * 0.25
    if p["pos"] in ("ST", "CF", "LW", "RW"):
        att += 8
        dfn -= 10
    elif p["pos"] in ("CB", "CDM", "LB", "RB"):
        att -= 10
        dfn += 8
    band = lambda v: "High" if v >= 72 else ("Low" if v < 55 else "Medium")
    return band(att), band(dfn)


def derive_reputation(p):
    """FC 27 has no international reputation; 1-5 from rating with a club-size nudge."""
    o = p["ovr"]
    if o >= 88:
        return 5
    if o >= 84:
        return 4
    if o >= 79:
        return 3
    if o >= 72:
        return 2
    return 1


# --------------------------------------------------------------- club build

# Colours for clubs people will actually recognise; everything else is derived from
# the name so that every club still looks distinct and stable across builds.
CLUB_COLOURS = {
    "liverpool": ("#c8102e", "#f6eb61"), "manchestercity": ("#6cabdd", "#1c2c5b"),
    "manchesterutd": ("#da291c", "#ffe500"), "manchesterunited": ("#da291c", "#ffe500"),
    "arsenal": ("#ef0107", "#ffffff"), "chelsea": ("#034694", "#ffffff"),
    "tottenhamhotspur": ("#132257", "#ffffff"), "spurs": ("#132257", "#ffffff"),
    "newcastleutd": ("#241f20", "#ffffff"), "newcastleunited": ("#241f20", "#ffffff"),
    "astonvilla": ("#95bfe5", "#670e36"), "evertonfc": ("#003399", "#ffffff"),
    "everton": ("#003399", "#ffffff"), "westhamunited": ("#7a263a", "#1bb1e7"),
    "realmadrid": ("#ffffff", "#febe10"), "fcbarcelona": ("#a50044", "#004d98"),
    "barcelona": ("#a50044", "#004d98"), "atleticodemadrid": ("#cb3524", "#ffffff"),
    "atleticomadrid": ("#cb3524", "#ffffff"), "sevillafc": ("#d00027", "#ffffff"),
    "valenciacf": ("#ffffff", "#f5a623"), "athleticclub": ("#ee2523", "#ffffff"),
    "realsociedad": ("#0067b1", "#ffffff"), "villarrealcf": ("#ffe667", "#005187"),
    "fcbayernmunchen": ("#dc052d", "#ffffff"), "bayernmunich": ("#dc052d", "#ffffff"),
    "fcbayernmunich": ("#dc052d", "#ffffff"), "borussiadortmund": ("#fde100", "#000000"),
    "bayer04leverkusen": ("#e32221", "#000000"), "rbleipzig": ("#dd0741", "#001f47"),
    "juventus": ("#000000", "#ffffff"), "fcinternazionale": ("#0068a8", "#000000"),
    "intermilan": ("#0068a8", "#000000"), "inter": ("#0068a8", "#000000"),
    "acmilan": ("#fb090b", "#000000"), "milan": ("#fb090b", "#000000"),
    "napoli": ("#12a0d7", "#ffffff"), "sscnapoli": ("#12a0d7", "#ffffff"),
    "asroma": ("#8e1f2f", "#f0bc42"), "roma": ("#8e1f2f", "#f0bc42"),
    "lazio": ("#87d8f7", "#ffffff"), "sslazio": ("#87d8f7", "#ffffff"),
    "atalanta": ("#1d2d5c", "#000000"),
    "parissaintgermain": ("#004170", "#da291c"), "psg": ("#004170", "#da291c"),
    "olympiquedemarseille": ("#2faee0", "#ffffff"), "olympiquelyonnais": ("#ffffff", "#da291c"),
    "asmonaco": ("#e63329", "#ffffff"), "ajax": ("#d2122e", "#ffffff"),
    "afcajax": ("#d2122e", "#ffffff"), "psv": ("#ed1c24", "#ffffff"),
    "feyenoord": ("#d4001b", "#ffffff"), "slbenfica": ("#e63329", "#ffffff"),
    "benfica": ("#e63329", "#ffffff"), "fcporto": ("#00428c", "#ffffff"),
    "porto": ("#00428c", "#ffffff"), "sportingcp": ("#008057", "#ffffff"),
    "galatasaray": ("#a90432", "#fcd116"), "fenerbahce": ("#ffed00", "#164194"),
    "besiktas": ("#000000", "#ffffff"), "celtic": ("#018749", "#ffffff"),
    "rangers": ("#1b458f", "#ffffff"), "alnassr": ("#f9df16", "#0b3d91"),
    "alhilal": ("#005bab", "#ffffff"), "alittihad": ("#f7c600", "#000000"),
    "flamengo": ("#e01b22", "#000000"), "palmeiras": ("#006437", "#ffffff"),
    "corinthians": ("#000000", "#ffffff"), "saopaulo": ("#fe0000", "#000000"),
    "bocajuniors": ("#004b91", "#f1c40f"), "riverplate": ("#ffffff", "#d81e05"),
    "intermiamicf": ("#f7b5cd", "#000000"), "intermiami": ("#f7b5cd", "#000000"),
    "losangelesfc": ("#000000", "#c39e6d"), "lagalaxy": ("#00245d", "#fdb913"),
}


def club_colours(name):
    key = norm_key(name)
    if key in CLUB_COLOURS:
        return CLUB_COLOURS[key]
    h = 0
    for ch in key:
        h = (h * 31 + ord(ch)) & 0xFFFFFFFF
    hue = h % 360
    sat = 55 + (h >> 9) % 25
    light = 32 + (h >> 17) % 18
    return (f"hsl({hue} {sat}% {light}%)", f"hsl({(hue + 150) % 360} {sat - 10}% {min(88, light + 42)}%)")


def squad_strength(players):
    """Weighted top-18 mean: the XI dominates, the bench still counts."""
    ovr = sorted((p["ovr"] for p in players), reverse=True)[:18]
    if not ovr:
        return 50
    weights = [1.6] * 11 + [0.55] * 7
    weights = weights[:len(ovr)]
    return sum(o * w for o, w in zip(ovr, weights)) / sum(weights)


def build_clubs(players, league_order):
    by_club = defaultdict(list)
    for p in players:
        by_club[(p["club"], p["league"])].append(p)

    clubs = []
    for (name, league), squad in sorted(by_club.items()):
        tier = LEAGUE_TIER.get(league, DEFAULT_TIER)
        ovr = squad_strength(squad)
        squad_value = sum(p["value"] for p in squad)
        wage_bill = sum(p["wage"] for p in squad)

        # Reputation 1-100: squad quality carries it, league standing shifts it.
        rep = max(5, min(99, round((ovr - 50) * 2.6 * (0.72 + 0.28 * min(1.5, tier)) + 8)))

        # A season's transfer kitty: a slice of squad value, bigger at the top. Tuned
        # so a Premier League title contender starts near €180m and a League Two club
        # near a quarter of a million, which is roughly where real budgets sit.
        budget = squad_value * (0.030 + 0.050 * min(1.4, tier)) * (0.7 + rep / 200)
        capacity = int(round(max(4_000, min(85_000, 2_000 + rep ** 2 * 7.5)) / 500) * 500)

        pri, sec = club_colours(name)
        clubs.append({
            "id": norm_key(name) + "-" + norm_key(league)[:6],
            "name": name,
            "league": league,
            "ovr": round(ovr, 1),
            "att": round(squad_strength([p for p in squad if p["pos"] in
                                         ("ST", "CF", "LW", "RW", "CAM")]) or ovr, 1),
            "mid": round(squad_strength([p for p in squad if p["pos"] in
                                         ("CM", "CDM", "CAM", "LM", "RM")]) or ovr, 1),
            "def": round(squad_strength([p for p in squad if p["pos"] in
                                         ("CB", "LB", "RB", "LWB", "RWB", "GK")]) or ovr, 1),
            "rep": rep,
            "squadSize": len(squad),
            "squadValue": int(squad_value),
            "wageBill": int(wage_bill),
            "budget": round_money(budget),
            "capacity": capacity,
            "colours": [pri, sec],
        })
    return clubs


def build_leagues(clubs, players):
    by_league = defaultdict(list)
    for c in clubs:
        by_league[c["league"]].append(c)
    leagues = []
    for name, cl in by_league.items():
        n = len(cl)
        avg = sum(c["ovr"] for c in cl) / n
        leagues.append({
            "id": norm_key(name),
            "name": name,
            "clubs": sorted(c["id"] for c in cl),
            "size": n,
            "avgOvr": round(avg, 1),
            "tier": LEAGUE_TIER.get(name, DEFAULT_TIER),
            # Below 12 clubs the file is a rest-of-world stub, not a real division:
            # those clubs stay in the transfer market but cannot be managed.
            "playable": n >= 12,
        })
    leagues.sort(key=lambda l: (-l["playable"], -l["tier"], -l["avgOvr"]))
    return leagues


# ------------------------------------------------------------------- output

PLAYER_FIELDS = (["id", "name", "fullName", "pos", "alt", "clubId", "nat", "age",
                  "ovr", "pot", "value", "wage", "foot", "sm", "wf", "rep",
                  "height", "weight", "workAtt", "workDef", "traits"] + ATTRS)


def write_edition(eid, label, season, players, badges):
    clubs = build_clubs(players, None)
    club_id = {(c["name"], c["league"]): c["id"] for c in clubs}
    leagues = build_leagues(clubs, players)

    # Attach crests harvested from EA where the club name matches. Try the exact
    # name first, then a forgiving key — the two sources spell the same club
    # differently often enough ("Real Madrid CF" vs "Real Madrid") that without the
    # second pass most of a FIFA 18 division falls back to generated badges.
    raw_clubs = badges.get("clubs") or {}
    crest_exact = {norm_key(k): v for k, v in raw_clubs.items()}
    crest_loose = {}
    for k, v in raw_clubs.items():
        crest_loose.setdefault(club_loose_key(k), v)
    flag_by_key = {norm_key(k): v for k, v in (badges.get("nations") or {}).items()}

    # An alias pointing at a club EA does not ship is a typo, not a missing crest:
    # it would silently fall through to a generated badge. Say so.
    if raw_clubs:
        dead = [f"{k} -> {v!r}" for k, v in CLUB_ALIASES.items()
                if norm_key(v) not in crest_exact]
        if dead:
            print(f"    !! {len(dead)} CLUB_ALIASES point at names EA does not have:")
            for d in dead:
                print(f"         {d}")

    hit = exact_hits = 0
    for c in clubs:
        key = norm_key(c["name"])
        url = crest_exact.get(key)
        if url:
            exact_hits += 1
        else:
            alias = CLUB_ALIASES.get(key)
            url = (crest_exact.get(norm_key(alias)) if alias else None) \
                or crest_loose.get(club_loose_key(c["name"]))
        if url:
            c["crest"] = url
            hit += 1

    nations = {}
    for p in players:
        if p["nat"] and p["nat"] not in nations:
            u = flag_by_key.get(norm_key(p["nat"]))
            if u:
                nations[p["nat"]] = u

    rows = []
    for p in players:
        rows.append([
            p["id"], p["name"], p["fullName"], p["pos"], p["alt"],
            club_id[(p["club"], p["league"])], p["nat"], p["age"],
            p["ovr"], p["pot"], p["value"], p["wage"], p["foot"][:1].upper(),
            p["sm"], p["wf"], p["rep"], p["height"], p["weight"],
            p["workAtt"][:1].upper(), p["workDef"][:1].upper(), p["traits"],
        ] + p["attrs"])

    d = os.path.join(OUT, eid)
    os.makedirs(d, exist_ok=True)
    json.dump({"fields": PLAYER_FIELDS, "rows": rows},
              open(os.path.join(d, "players.json"), "w"), separators=(",", ":"), ensure_ascii=False)
    json.dump({"clubs": clubs}, open(os.path.join(d, "clubs.json"), "w"),
              separators=(",", ":"), ensure_ascii=False)
    json.dump({
        "id": eid, "label": label, "season": season,
        "leagues": leagues, "nations": nations,
        "playerCount": len(players), "clubCount": len(clubs),
        "portraitBase": ("https://ratings-images-prod.pulse.ea.com/FC25/full/"
                         "player-portraits/p{id}.png"),
    }, open(os.path.join(d, "meta.json"), "w"), separators=(",", ":"), ensure_ascii=False)

    size = sum(os.path.getsize(os.path.join(d, f)) for f in os.listdir(d))
    print(f"  {eid}: {len(players)} players, {len(clubs)} clubs, "
          f"{sum(1 for l in leagues if l['playable'])} playable leagues, "
          f"{hit} crests, {len(nations)} flags, {size/1e6:.1f} MB")
    return leagues


def main():
    badges = {}
    bp = os.path.join(RAW, "badges.json")
    if os.path.exists(bp):
        badges = json.load(open(bp, encoding="utf-8"))
    else:
        print("  (no badges.json -- crests will fall back to generated ones)")

    print("Loading raw data...")
    f18 = load_fifa18()
    fc27 = load_fc27()
    print(f"  fifa18: {len(f18)} rows   fc27: {len(fc27)} rows")

    growth, value_curve, wage_curve = fit_curves(f18)
    print(f"  fitted {len(growth)} growth cells, {len(value_curve)} value cells")

    for p in fc27:
        p["pot"] = derive_potential(p, growth)
        p["value"], p["wage"] = derive_economy(p, value_curve, wage_curve)
        p["workAtt"], p["workDef"] = derive_work_rates(p)
        p["rep"] = derive_reputation(p)

    for p in f18:
        p["value"] = round_money(p["value"] or 20_000)
        p["wage"] = round_wage(p["wage"] or 500)

    print("Writing editions...")
    fc27_leagues = write_edition("fc27", "EA SPORTS FC 27", "2026/27", fc27, badges)
    f18_leagues = write_edition("fifa18", "FIFA 18", "2017/18", f18, badges)

    warn_untiered(fc27_leagues, "fc27")
    warn_untiered(f18_leagues, "fifa18")

    check_calibration(fc27, f18)


def warn_untiered(leagues, edition):
    """A playable league with no LEAGUE_TIER entry silently gets DEFAULT_TIER.

    That is how every FIFA 18 club once ended up on a bottom-division budget: the
    tier table only had the FC 27 spellings. Loud is better than silent here.
    """
    missing = [l["name"] for l in leagues
               if l["playable"] and l["name"] not in LEAGUE_TIER]
    if not missing:
        return
    print(f"\n  !! {edition}: {len(missing)} playable league(s) have no LEAGUE_TIER "
          f"entry and fell back to {DEFAULT_TIER}:")
    for n in missing:
        print(f"       {n!r}")
    print("     Budgets, reputation and prize money there will be wrong. "
          "Add them to LEAGUE_TIER.")


def check_calibration(fc27, f18):
    """Print the modelled FC 27 economy next to FIFA 18's real one.

    The FC 27 numbers are a model, not published data, so they are worth eyeballing
    on every build: the percentile ladder should look like a real market, and the
    named anchors should land near their real 2026 transfer valuations.
    """
    def ladder(rows, key):
        vals = sorted(r[key] for r in rows)
        pct = lambda q: vals[int(q * (len(vals) - 1))]
        return pct(0.5), pct(0.9), pct(0.99), pct(0.999), vals[-1]

    print("\n  Value ladder (p50 / p90 / p99 / p99.9 / max)")
    for label, rows in (("FC27 modelled", fc27), ("FIFA18 real  ", f18)):
        m50, m90, m99, m999, mx = ladder(rows, "value")
        print(f"    {label}  €{m50/1e3:6.0f}k  €{m90/1e6:5.1f}m  €{m99/1e6:5.1f}m  "
              f"€{m999/1e6:5.1f}m  €{mx/1e6:5.1f}m")
    print("  Wage ladder  (p50 / p90 / p99 / p99.9 / max)")
    for label, rows in (("FC27 modelled", fc27), ("FIFA18 real  ", f18)):
        m50, m90, m99, m999, mx = ladder(rows, "wage")
        print(f"    {label}  €{m50/1e3:6.1f}k  €{m90/1e3:5.0f}k  €{m99/1e3:5.0f}k  "
              f"€{m999/1e3:5.0f}k  €{mx/1e3:5.0f}k")

    print("\n  FC27 most valuable (modelled):")
    for p in sorted(fc27, key=lambda p: -p["value"])[:6]:
        print(f"    {p['name']:<22} {p['ovr']}/{p['pot']}  €{p['value']/1e6:6.1f}m  "
              f"€{p['wage']/1000:5.0f}k/wk  {p['club']}")
    print("  FIFA18 most valuable (real):")
    for p in sorted(f18, key=lambda p: -p["value"])[:3]:
        print(f"    {p['name']:<22} {p['ovr']}/{p['pot']}  €{p['value']/1e6:6.1f}m  "
              f"€{p['wage']/1000:5.0f}k/wk  {p['club']}")

    print("  FC27 wonderkids (U21, biggest ceiling):")
    kids = [p for p in fc27 if p["age"] <= 20 and p["ovr"] >= 70]
    for p in sorted(kids, key=lambda p: -(p["pot"] * 100 + p["ovr"]))[:6]:
        print(f"    {p['name']:<22} {p['age']}y  {p['ovr']}/{p['pot']}  "
              f"€{p['value']/1e6:5.1f}m  {p['club']}")


if __name__ == "__main__":
    main()
