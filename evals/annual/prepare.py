"""Reduce World Development Indicators CSV archives to selected annual observations."""
import csv
import gzip
import hashlib
import io
import json
import pathlib
import subprocess
import sys
import zipfile

ROOT = pathlib.Path(__file__).parent
SOURCE = pathlib.Path(sys.argv[1])
SOURCE.mkdir(exist_ok=True, parents=True)
GROUPS = {
    "development": {
        "AG.YLD.CREL.KG": "FAO",
        "SP.URB.TOTL.IN.ZS": "UN Population Division",
        "NE.EXP.GNFS.ZS": "National statistical offices, central banks and World Bank",
        "SL.UEM.TOTL.ZS": "ILO",
        "IT.CEL.SETS.P2": "ITU",
        "SE.PRM.ENRR": "UNESCO Institute for Statistics",
        "IS.AIR.PSGR": "ICAO",
        "FP.CPI.TOTL.ZG": "IMF",
        "EG.ELC.ACCS.ZS": "World Bank",
        "NV.IND.MANF.ZS": "National statistical offices, central banks and World Bank",
    },
    "transfer": {
        "AG.LND.FRST.ZS": "FAO",
        "ER.FSH.CAPT.MT": "FAO",
        "IP.PAT.RESD": "WIPO",
        "ST.INT.ARVL": "UN Tourism",
        "SP.DYN.LE00.IN": "UN Population Division, national statistical offices and Eurostat",
        "EN.GHG.ALL.PC.CE.AR5": "European Commission JRC and IEA",
        "IT.NET.USER.ZS": "ITU",
        "EG.FEC.RNEW.ZS": "IEA",
        "NV.SRV.TOTL.ZS": "National statistical offices, central banks and World Bank",
        "SP.POP.TOTL": "UN Population Division, national statistical offices and Eurostat",
    },
}
filename, metadata = "observations.json.gz", "sources.json"
if "--external" in sys.argv:
    filename, metadata = "external.json.gz", "external.json"
    GROUPS = {"external": {
        "AG.PRD.FOOD.XD": "FAO",
        "NV.AGR.TOTL.ZS": "National statistical organizations, central banks, OECD and World Bank",
        "SP.DYN.TFRT.IN": "UN Population Division, national statistical offices and Eurostat",
        "SH.DYN.MORT": "UN Inter-agency Group for Child Mortality Estimation (UNICEF, WHO, World Bank, UN Population Division)",
        "IT.MLT.MAIN.P2": "ITU",
        "BX.KLT.DINV.WD.GD.ZS": "IMF and World Bank",
        "NE.GDI.TOTL.ZS": "National statistical organizations, central banks, OECD and World Bank",
        "EG.USE.COMM.FO.ZS": "IEA",
        "SL.TLF.CACT.FE.ZS": "ILO",
        "IS.RRS.GOOD.MT.K6": "International Union of Railways and OECD",
        "SE.SEC.ENRR": "UNESCO Institute for Statistics",
        "EN.ATM.PM25.MC.M3": "GBD Collaborator Network, GBD 2023 and World Bank",
        "NY.GDP.PCAP.KD.ZG": "National statistical organizations, central banks, OECD and World Bank",
        "BN.CAB.XOKA.GD.ZS": "IMF and World Bank",
        "SH.H2O.BASW.ZS": "WHO and UNICEF Joint Monitoring Programme",
    }}
data, meta = {}, {}
for group, indicators in GROUPS.items():
    for code, credit in indicators.items():
        file = SOURCE / (code + ".zip")
        url = f"https://api.worldbank.org/v2/en/indicator/{code}?downloadformat=csv"
        if not file.exists():
            subprocess.run(["curl", "-fsSL", "--max-time", "90", url, "-o", file], check=True)
        with zipfile.ZipFile(file) as z:
            def rows(prefix):
                name, = [n for n in z.namelist() if n.startswith(prefix)]
                return list(csv.reader(io.StringIO(z.read(name).decode("utf-8-sig"))))

            economies = {r[0] for r in rows("Metadata_Country")[1:] if r[1]}
            table = rows("API_")
            years = [table[4].index(str(y)) for y in range(1990, 2023)]
            data[code] = {}
            for row in table[5:]:
                if not row or row[1] not in economies:
                    continue
                assert row[3] == code and row[1] not in data[code]
                vals = [float(row[i]) if row[i] else None for i in years]
                if any(x is not None for x in vals):
                    data[code][row[1]] = vals
            meta[code] = dict(group=group, indicator=table[5][2], provider=credit,
                updated=table[2][1], source="https://data.worldbank.org/indicator/"+code,
                download=url, license="https://creativecommons.org/licenses/by/4.0/")
payload = json.dumps(data, sort_keys=True, allow_nan=False, separators=(",", ":")).encode()
digest = hashlib.sha256(payload).hexdigest()
if "--snapshot" in sys.argv:
    (ROOT/filename).write_bytes(gzip.compress(payload, mtime=0))
    (ROOT/metadata).write_text(json.dumps(dict(sha256=digest, indicators=meta), indent=2)+"\n")
elif digest != json.loads((ROOT/metadata).read_text())["sha256"]:
    sys.exit("Source revision changed. Use the pinned snapshot to replay this release.")
print(digest)
