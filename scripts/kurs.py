#!/usr/bin/env python3
"""Holt aktuelle Edelmetallkurse (EUR) und den Goldverlauf und schreibt kurs.json.

Aufruf: python3 scripts/kurs.py <ziel.json>
Existiert das Ziel bereits, wird der Verlauf darin nur ergaenzt.
Quellen: gold-api.com (aktuell), Narodowy Bank Polski api.nbp.pl (Goldverlauf, PLN -> EUR),
Weltbank "Pink Sheet" (Monatswerte ab 1999, USD) mit EZB-Monatskurs in EUR.

Inhalt: unze = aktuelle Kurse, verlauf = Gold je Gramm und Tag,
monat = Monatswerte je Gramm, tage/heute = selbst aufgezeichnete Tages- und 30-Minuten-Werte.
"""
import csv, io, json, os, re, sys, time, urllib.error, urllib.request, zipfile
import xml.etree.ElementTree as ET
from datetime import date, datetime, timedelta, timezone

UNZE = 31.1034768
METALLE = {"gold": "XAU", "silber": "XAG", "platin": "XPT", "palladium": "XPD"}
JAHRE = 5


def hole(url, roh=False):
    for versuch in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; kurs-job)", "Accept": "*/*" if roh else "application/json"})
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.read() if roh else json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 404:  # NBP: keine Daten im Zeitraum
                return None
            fehler = e
        except (urllib.error.URLError, TimeoutError, ValueError) as e:
            fehler = e
        time.sleep(3 * (versuch + 1))
    raise fehler


def verlauf_laden(von, bis):
    punkte = {}
    while von <= bis:
        ende = min(von + timedelta(days=90), bis)
        gold = hole(f"https://api.nbp.pl/api/cenyzlota/{von}/{ende}/?format=json") or []
        # 10 Tage Vorlauf, damit fuer jeden Goldwert ein Eurokurs vorliegt
        eur = hole(f"https://api.nbp.pl/api/exchangerates/rates/a/eur/{von - timedelta(days=10)}/{ende}/?format=json")
        kurse = sorted((r["effectiveDate"], r["mid"]) for r in (eur or {}).get("rates", []))
        for g in gold:
            passend = [k for t, k in kurse if t <= g["data"]]
            if passend:
                punkte[g["data"]] = round(g["cena"] / passend[-1], 2)
        von = ende + timedelta(days=1)
    return punkte


def monate_laden():
    seite = hole("https://www.worldbank.org/en/research/commodity-markets", roh=True).decode("utf-8", "replace")
    link = re.search(r'https://thedocs\.worldbank\.org/[^"]*CMO-Historical-Data-Monthly\.xlsx', seite).group(0)
    z = zipfile.ZipFile(io.BytesIO(hole(link, roh=True)))
    ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    rid = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
    texte = ["".join(t.text or "" for t in si.iter("{%s}t" % ns["m"])) for si in ET.fromstring(z.read("xl/sharedStrings.xml"))]
    blatt = next(b.get(rid) for b in ET.fromstring(z.read("xl/workbook.xml")).iter("{%s}sheet" % ns["m"]) if b.get("name") == "Monthly Prices")
    pfad = next(r.get("Target") for r in ET.fromstring(z.read("xl/_rels/workbook.xml.rels")) if r.get("Id") == blatt)
    zeilen = []
    for row in ET.fromstring(z.read("xl/" + pfad.replace("/xl/", ""))).iter("{%s}row" % ns["m"]):
        zelle = {}
        for c in row:
            v = c.find("m:v", ns)
            if v is not None:
                zelle[re.sub(r"\d", "", c.get("r"))] = texte[int(v.text)] if c.get("t") == "s" else v.text
        zeilen.append(zelle)
    spalten = {}
    for zelle in zeilen[:10]:
        for sp, v in zelle.items():
            for name, en in {"gold": "Gold", "silber": "Silver", "platin": "Platinum"}.items():
                if v.strip() == en:
                    spalten[name] = sp
    usd = {r["TIME_PERIOD"]: float(r["OBS_VALUE"]) for r in csv.DictReader(io.StringIO(
        hole("https://data-api.ecb.europa.eu/service/data/EXR/M.USD.EUR.SP00.A?format=csvdata", roh=True).decode()))}
    aus = {name: [] for name in ("gold", "silber", "platin")}
    for zelle in zeilen:
        m = re.fullmatch(r"(\d{4})M(\d\d)", zelle.get("A", ""))
        monat = m and f"{m[1]}-{m[2]}"
        if monat in usd:
            for name in aus:
                aus[name].append([monat, round(float(zelle[spalten[name]]) / usd[monat] / UNZE, 3)])
    if any(len(v) < 300 for v in aus.values()):
        raise ValueError("Weltbank-Datei unvollstaendig")
    return aus


def main(ziel):
    alt = {}
    if os.path.exists(ziel):
        with open(ziel, encoding="utf-8") as f:
            alt = json.load(f)

    unze, stand = {}, None
    for name, symbol in METALLE.items():
        d = hole(f"https://api.gold-api.com/price/{symbol}/EUR")
        if not d or d.get("currency") != "EUR" or not d.get("price", 0) > 0:
            raise SystemExit(f"Unplausible Antwort fuer {symbol}: {d}")
        unze[name] = round(d["price"], 2)
        if name == "gold":
            stand = d["updatedAt"]

    heute = date.today()
    start = heute - timedelta(days=365 * JAHRE + 2)
    punkte = dict(alt.get("verlauf", []))
    try:
        punkte.update(verlauf_laden(heute - timedelta(days=30) if punkte else start, heute))
    except Exception as e:
        if not punkte:
            raise
        print("Verlauf nicht aktualisiert:", e, file=sys.stderr)
    verlauf = sorted((t, p) for t, p in punkte.items() if t >= str(start))

    # Schutz vor Datenfehlern: Sprung ueber 20 % zum letzten Tageswert nicht uebernehmen
    gramm = unze["gold"] / UNZE
    if verlauf and abs(gramm / verlauf[-1][1] - 1) > 0.2:
        raise SystemExit(f"Goldkurs {gramm:.2f} weicht zu stark vom Verlauf {verlauf[-1]} ab")

    jetzt = datetime.now(timezone.utc)
    monat, monat_abruf = alt.get("monat"), alt.get("monat_abruf", "")
    if not monat or monat_abruf != str(heute):
        try:
            monat, monat_abruf = monate_laden(), str(heute)
        except Exception as e:
            print("Monatswerte nicht aktualisiert:", e, file=sys.stderr)

    je_gramm = {n: round(unze[n] / UNZE, 3) for n in ("gold", "silber", "platin")}
    tage = alt.get("tage", {})
    if jetzt.weekday() < 5:  # am Wochenende ruht der Handel
        tage[str(heute)] = je_gramm
    tage = {t: w for t, w in sorted(tage.items()) if t >= str(heute - timedelta(days=370))}
    ab = (jetzt - timedelta(hours=24, minutes=30)).strftime("%Y-%m-%dT%H:%MZ")
    tagesgang = [x for x in alt.get("heute", []) if x[0] >= ab] + [[jetzt.strftime("%Y-%m-%dT%H:%MZ"), *je_gramm.values()]]

    neu = {"stand": stand, "abruf": jetzt.strftime("%Y-%m-%dT%H:%M:%SZ"), "unze": unze, "verlauf": verlauf,
           "monat": monat, "monat_abruf": monat_abruf, "tage": tage, "heute": tagesgang}
    with open(ziel, "w", encoding="utf-8") as f:
        json.dump(neu, f, separators=(",", ":"))
    print(neu["stand"], unze, len(verlauf), "Tageswerte")


if __name__ == "__main__":
    main(sys.argv[1])
