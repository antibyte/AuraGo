#!/usr/bin/env python3
"""Generate internal/radar/oui_data.gz from IEEE MA-L CSV (or built-in curated homelab set).

Usage:
    python scripts/build-radar-oui.py                 # rebuild curated offline seed
    python scripts/build-radar-oui.py --csv oui.csv   # build full table from IEEE MA-L CSV
"""
from __future__ import annotations

import argparse
import csv
import gzip
from pathlib import Path

OUT_PATH = Path(__file__).resolve().parent.parent / "internal" / "radar" / "oui_data.gz"

# Verified widely deployed IEEE MA-L OUIs for homelab, networking, mobile, smart-home, and virtualization.
CURATED_OUI: dict[str, str] = {
    # AVM / FRITZ!Box
    "00040E": "AVM GmbH", "00150C": "AVM GmbH", "001A4F": "AVM GmbH", "001C4A": "AVM GmbH",
    "001F3F": "AVM GmbH", "0024FE": "AVM GmbH", "0896D7": "AVM GmbH", "1CEDA7": "AVM GmbH",
    "246511": "AVM GmbH", "2C3AFD": "AVM GmbH", "2C91AB": "AVM GmbH", "3431C4": "AVM GmbH",
    "3481C4": "AVM GmbH", "3810D5": "AVM GmbH", "3CA62F": "AVM GmbH", "444E6D": "AVM GmbH",
    "485D35": "AVM GmbH", "5C4979": "AVM GmbH", "743170": "AVM GmbH", "7CE4AA": "AVM GmbH",
    "883B92": "AVM GmbH", "989BCB": "AVM GmbH", "9CC7A6": "AVM GmbH", "B0F208": "AVM GmbH",
    "BC0543": "AVM GmbH", "C02506": "AVM GmbH", "C80E14": "AVM GmbH", "CCCE1E": "AVM GmbH",
    "DC15C8": "AVM GmbH", "DC396F": "AVM GmbH", "E0286D": "AVM GmbH", "E8DF70": "AVM GmbH",
    "F0B014": "AVM GmbH",
    # Raspberry Pi
    "B827EB": "Raspberry Pi Foundation", "DCA632": "Raspberry Pi Trading",
    "E45F01": "Raspberry Pi Trading", "28CDC1": "Raspberry Pi Trading",
    "D83ADD": "Raspberry Pi Trading", "2CCF67": "Raspberry Pi Trading",
    # Espressif (ESP8266 / ESP32 / ESPHome / Tasmota)
    "083A8D": "Espressif Inc.", "08B61F": "Espressif Inc.", "10521C": "Espressif Inc.",
    "18FE34": "Espressif Inc.", "240AC4": "Espressif Inc.", "2462AB": "Espressif Inc.",
    "246F28": "Espressif Inc.", "24B2DE": "Espressif Inc.", "24DC01": "Espressif Inc.",
    "2C3AE8": "Espressif Inc.", "30AEA4": "Espressif Inc.", "3C6105": "Espressif Inc.",
    "3C71BF": "Espressif Inc.", "409151": "Espressif Inc.", "40F520": "Espressif Inc.",
    "483FDA": "Espressif Inc.", "4C11AE": "Espressif Inc.", "4C7525": "Espressif Inc.",
    "500291": "Espressif Inc.", "58BF25": "Espressif Inc.", "5CCF7F": "Espressif Inc.",
    "600194": "Espressif Inc.", "68C63A": "Espressif Inc.", "70039F": "Espressif Inc.",
    "7C9EBD": "Espressif Inc.", "807D3A": "Espressif Inc.", "840D8E": "Espressif Inc.",
    "84CCA8": "Espressif Inc.", "84F3EB": "Espressif Inc.", "8CAE4C": "Espressif Inc.",
    "94B97E": "Espressif Inc.", "98CDAC": "Espressif Inc.", "A020A6": "Espressif Inc.",
    "A4CF12": "Espressif Inc.", "A8032A": "Espressif Inc.", "AC67B2": "Espressif Inc.",
    "B4E62D": "Espressif Inc.", "BCFF4D": "Espressif Inc.", "C44F33": "Espressif Inc.",
    "C4DD57": "Espressif Inc.", "CC50E3": "Espressif Inc.", "D8A01D": "Espressif Inc.",
    "DC4F22": "Espressif Inc.", "E09806": "Espressif Inc.", "E868E7": "Espressif Inc.",
    "EC94CB": "Espressif Inc.", "ECFABC": "Espressif Inc.", "F4CFA2": "Espressif Inc.",
    # Shelly / Allterco
    "349454": "Shelly (Allterco)", "98F4AB": "Shelly (Allterco)", "C82B96": "Shelly (Allterco)",
    "E8DB84": "Shelly (Allterco)",
    # Synology & QNAP
    "001132": "Synology Inc.", "9009D0": "Synology Inc.",
    "00089B": "QNAP Systems", "245EBE": "QNAP Systems",
    # Ubiquiti / UniFi
    "00156D": "Ubiquiti Inc.", "002722": "Ubiquiti Inc.", "0418D6": "Ubiquiti Inc.",
    "18E829": "Ubiquiti Inc.", "245A4C": "Ubiquiti Inc.", "24A43C": "Ubiquiti Inc.",
    "44D9E7": "Ubiquiti Inc.", "602232": "Ubiquiti Inc.", "687251": "Ubiquiti Inc.",
    "68D79A": "Ubiquiti Inc.", "70A741": "Ubiquiti Inc.", "7483C2": "Ubiquiti Inc.",
    "74ACB9": "Ubiquiti Inc.", "784558": "Ubiquiti Inc.", "788A20": "Ubiquiti Inc.",
    "802AA8": "Ubiquiti Inc.", "9C05D6": "Ubiquiti Inc.", "AC8BA9": "Ubiquiti Inc.",
    "B4FBE4": "Ubiquiti Inc.", "DC9FDB": "Ubiquiti Inc.", "E063DA": "Ubiquiti Inc.",
    "F09FC2": "Ubiquiti Inc.", "FC23CD": "Ubiquiti Inc.", "FCECDA": "Ubiquiti Inc.",
    # MikroTik
    "000C42": "MikroTik", "085531": "MikroTik", "18FD74": "MikroTik", "2CC81B": "MikroTik",
    "488F5A": "MikroTik", "4C5E0C": "MikroTik", "64D154": "MikroTik", "6C3B6B": "MikroTik",
    "744D28": "MikroTik", "789A18": "MikroTik", "B869F4": "MikroTik", "C4AD34": "MikroTik",
    "CC2DE0": "MikroTik", "D401C3": "MikroTik", "D4CA6D": "MikroTik", "DC2C6E": "MikroTik",
    "E48D8C": "MikroTik",
    # TP-Link
    "002719": "TP-Link", "10FEED": "TP-Link", "14CC20": "TP-Link", "1C3BF3": "TP-Link",
    "30B5C2": "TP-Link", "50C7BF": "TP-Link", "54AF97": "TP-Link", "60E327": "TP-Link",
    "704F57": "TP-Link", "8416F9": "TP-Link", "98DAC4": "TP-Link", "A42BB0": "TP-Link",
    "AC84C6": "TP-Link", "B04E26": "TP-Link", "B09575": "TP-Link", "C006C3": "TP-Link",
    "C4E984": "TP-Link", "D80D17": "TP-Link", "E894F6": "TP-Link", "F4F26D": "TP-Link",
    # Netgear
    "00095B": "Netgear", "00146C": "Netgear", "001B2F": "Netgear", "001E2A": "Netgear",
    "0024B2": "Netgear", "0026F2": "Netgear", "100C6B": "Netgear", "204E7F": "Netgear",
    "28C68E": "Netgear", "30469A": "Netgear", "4494FC": "Netgear", "6CB0CE": "Netgear",
    "841B5E": "Netgear", "A021B7": "Netgear", "C03F0E": "Netgear", "E0469A": "Netgear",
    # Cisco
    "00000C": "Cisco Systems", "000142": "Cisco Systems", "001B0D": "Cisco Systems",
    "001E13": "Cisco Systems", "002699": "Cisco Systems", "588D09": "Cisco Systems",
    "6400F1": "Cisco Systems", "70CA9B": "Cisco Systems", "A44C11": "Cisco Systems",
    "CCEF48": "Cisco Systems", "D0C789": "Cisco Systems",
    # Signify / Philips Hue
    "001788": "Signify (Philips Hue)", "ECB5FA": "Signify (Philips Hue)",
    # Sonos
    "000E58": "Sonos Inc.", "347E5C": "Sonos Inc.", "48A6B8": "Sonos Inc.",
    "542A1B": "Sonos Inc.", "5CAAFD": "Sonos Inc.", "7828CA": "Sonos Inc.",
    "949F3E": "Sonos Inc.", "B8E937": "Sonos Inc.", "C43875": "Sonos Inc.",
    # Apple
    "000393": "Apple Inc.", "000A95": "Apple Inc.", "0017F2": "Apple Inc.", "001CB3": "Apple Inc.",
    "0023DF": "Apple Inc.", "002500": "Apple Inc.", "0026B0": "Apple Inc.", "040CCE": "Apple Inc.",
    "147DDA": "Apple Inc.", "28CFE9": "Apple Inc.", "34159E": "Apple Inc.", "3C0754": "Apple Inc.",
    "406C8F": "Apple Inc.", "44D884": "Apple Inc.", "5855CA": "Apple Inc.", "60F81D": "Apple Inc.",
    "685B35": "Apple Inc.", "705681": "Apple Inc.", "784F43": "Apple Inc.", "80E650": "Apple Inc.",
    "8866A5": "Apple Inc.", "90840D": "Apple Inc.", "9801A7": "Apple Inc.", "A483E7": "Apple Inc.",
    "ACBC32": "Apple Inc.", "B817C2": "Apple Inc.", "C82A14": "Apple Inc.", "D02598": "Apple Inc.",
    "DC2B2A": "Apple Inc.", "E0B9BA": "Apple Inc.", "F01898": "Apple Inc.", "F4F15A": "Apple Inc.",
    # Google
    "001A11": "Google LLC", "18B430": "Google Nest", "3C5AB4": "Google LLC",
    "48D6D5": "Google LLC", "546009": "Google LLC", "641666": "Google Nest",
    "94EB2C": "Google LLC", "A47733": "Google LLC", "D86C63": "Google LLC",
    "F4F5D8": "Google LLC", "F4F5E8": "Google LLC",
    # Amazon
    "00FC8B": "Amazon Technologies", "18742E": "Amazon Technologies", "34D270": "Amazon Technologies",
    "40B4CD": "Amazon Technologies", "44650D": "Amazon Technologies", "50F5DA": "Amazon Technologies",
    "6837E9": "Amazon Technologies", "74C246": "Amazon Technologies", "84D6D0": "Amazon Technologies",
    "A002DC": "Amazon Technologies", "B47C9C": "Amazon Technologies", "FC65DE": "Amazon Technologies",
    # Samsung
    "0007AB": "Samsung Electronics", "001247": "Samsung Electronics", "001599": "Samsung Electronics",
    "001A8A": "Samsung Electronics", "002637": "Samsung Electronics", "08EC88": "Samsung Electronics",
    "1C62B8": "Samsung Electronics", "28987B": "Samsung Electronics", "3423BA": "Samsung Electronics",
    "5001BB": "Samsung Electronics", "68EBae": "Samsung Electronics", "78471D": "Samsung Electronics",
    "88329B": "Samsung Electronics", "A0821F": "Samsung Electronics", "B4EF39": "Samsung Electronics",
    "CC07AB": "Samsung Electronics", "D022BE": "Samsung Electronics", "E47CF9": "Samsung Electronics",
    "F025B7": "Samsung Electronics",
    # LG Electronics
    "001E75": "LG Electronics", "0022A9": "LG Electronics", "10683F": "LG Electronics",
    "203D66": "LG Electronics", "344DF7": "LG Electronics", "58A2B5": "LG Electronics",
    "64995D": "LG Electronics", "785DC8": "LG Electronics", "A823FE": "LG Electronics",
    "B4E62A": "LG Electronics", "CC2D8C": "LG Electronics", "E85B5B": "LG Electronics",
    # Sony & PlayStation & Nintendo
    "00014A": "Sony Corporation", "0013A9": "Sony Corporation", "0019C5": "Sony Interactive",
    "00248D": "Sony Interactive", "045D4B": "Sony Corporation", "280DFC": "Sony Interactive",
    "709E29": "Sony Interactive", "AC9B0A": "Sony Corporation", "F8461C": "Sony Interactive",
    "0017AB": "Nintendo Co.", "0022D7": "Nintendo Co.", "34AF2C": "Nintendo Co.",
    "40F407": "Nintendo Co.", "58BDA3": "Nintendo Co.", "7CBB8A": "Nintendo Co.",
    "98B6E9": "Nintendo Co.", "B8AE6E": "Nintendo Co.", "D86BF7": "Nintendo Co.",
    # Cameras: Hikvision, Dahua, Reolink, Axis
    "001212": "Hikvision", "1868CB": "Hikvision", "2857BE": "Hikvision", "4419B6": "Hikvision",
    "4C1F86": "Hikvision", "54C415": "Hikvision", "8C8580": "Hikvision", "A41437": "Hikvision",
    "BCAD28": "Hikvision", "C056E3": "Hikvision", "D4E853": "Hikvision", "E0508B": "Dahua Technology",
    "14A78B": "Dahua Technology", "38AF29": "Dahua Technology", "9002A9": "Dahua Technology",
    "B4A382": "Dahua Technology", "E4246C": "Dahua Technology", "EC71DB": "Reolink",
    "00408C": "Axis Communications", "ACCC8E": "Axis Communications", "B8A44F": "Axis Communications",
    # Printers: Brother, Epson, Canon, HP
    "001BA9": "Brother Industries", "008077": "Brother Industries", "30055C": "Brother Industries",
    "B42200": "Brother Industries", "000048": "Seiko Epson", "0026AB": "Seiko Epson",
    "44D244": "Seiko Epson", "64EB8C": "Seiko Epson", "A4D73C": "Seiko Epson",
    "000085": "Canon Inc.", "001E8F": "Canon Inc.", "180CAC": "Canon Inc.",
    "60128B": "Canon Inc.", "84BA3B": "Canon Inc.",
    "001438": "HP Inc.", "001E0B": "HP Inc.", "00237D": "HP Inc.", "10604B": "HP Inc.",
    "2C4138": "HP Inc.", "3CD92B": "HP Inc.", "645106": "HP Inc.", "705A0F": "HP Inc.",
    "9457A5": "HP Inc.", "B499BA": "HP Inc.", "DC4A3E": "HP Inc.", "EC8EB5": "HP Inc.",
    # Intel, Realtek, Dell, Lenovo, ASUS, Microsoft
    "001500": "Intel Corporation", "001B21": "Intel Corporation", "001E67": "Intel Corporation",
    "0024D7": "Intel Corporation", "183DA2": "Intel Corporation", "3413E8": "Intel Corporation",
    "4851B7": "Intel Corporation", "64D4DA": "Intel Corporation", "7C7A91": "Intel Corporation",
    "887873": "Intel Corporation", "A44CC8": "Intel Corporation", "B49691": "Intel Corporation",
    "C85B76": "Lenovo", "D43D7E": "Micro-Star (MSI)", "D8BBC1": "Micro-Star (MSI)",
    "00E04C": "Realtek Semiconductor", "10BF48": "ASUSTeK Computer", "1C872C": "ASUSTeK Computer",
    "2C56DC": "ASUSTeK Computer", "3085A9": "ASUSTeK Computer", "40B076": "ASUSTeK Computer",
    "50465D": "ASUSTeK Computer", "6045CB": "ASUSTeK Computer", "AC9E17": "ASUSTeK Computer",
    "001422": "Dell Inc.", "001E4F": "Dell Inc.", "141877": "Dell Inc.", "180373": "Dell Inc.",
    "246E96": "Dell Inc.", "3417EB": "Dell Inc.", "44A842": "Dell Inc.", "B82A72": "Dell Inc.",
    "D067E5": "Dell Inc.", "F8B156": "Dell Inc.",
    "00096B": "IBM / Lenovo", "0021CC": "Lenovo", "28D244": "Lenovo", "54EE75": "Lenovo",
    "60D819": "Lenovo", "8C1645": "Lenovo", "E82AEA": "Lenovo",
    "0003FF": "Microsoft Hyper-V", "00125A": "Microsoft Xbox", "00155D": "Microsoft Hyper-V",
    "0017FA": "Microsoft Xbox", "002248": "Microsoft Corporation", "281878": "Microsoft Corporation",
    "6045BD": "Microsoft Corporation", "7C1E52": "Microsoft Corporation", "985FD3": "Microsoft Corporation",
    # Virtualization / Containers
    "000569": "VMware Inc.", "000C29": "VMware Inc.", "001C14": "VMware Inc.", "005056": "VMware Inc.",
    "080027": "Oracle VirtualBox", "525400": "QEMU / KVM", "00163E": "Xen / LXC",
    "0242AC": "Docker Container",
    # Xiaomi / Huawei / Tuya / Bosch
    "04CF8C": "Xiaomi", "286C07": "Xiaomi", "34CE00": "Xiaomi", "50642B": "Xiaomi",
    "640980": "Xiaomi", "7C49EB": "Xiaomi", "84F3ED": "Xiaomi", "98FAE3": "Xiaomi",
    "00E0FC": "Huawei Technologies", "283152": "Huawei Technologies", "4846FB": "Huawei Technologies",
    "10D561": "Tuya Smart", "1869D8": "Tuya Smart", "381F8D": "Tuya Smart", "508A06": "Tuya Smart",
    "68572D": "Tuya Smart", "708976": "Tuya Smart", "A09208": "Tuya Smart", "D4A651": "Tuya Smart",
    "D8F15B": "Tuya Smart", "FC671F": "Tuya Smart",
    "001105": "Bosch", "146308": "Bosch Smart Home", "449160": "Bosch",
}


def build_from_csv(csv_path: Path) -> dict[str, str]:
    table: dict[str, str] = {}
    with csv_path.open("r", encoding="utf-8", errors="replace", newline="") as fh:
        reader = csv.DictReader(fh)
        for row in reader:
            prefix = (row.get("Assignment") or "").strip().upper()
            org = (row.get("Organization Name") or "").strip()
            if len(prefix) == 6 and org:
                table[prefix] = org.replace("\t", " ")
    return table


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--csv", type=Path, help="Official IEEE MA-L oui.csv file")
    args = parser.parse_args()

    table = {k.upper(): v for k, v in CURATED_OUI.items()}
    if args.csv:
        table.update(build_from_csv(args.csv))

    lines = [f"{prefix}\t{vendor}" for prefix, vendor in sorted(table.items())]
    payload = ("\n".join(lines) + "\n").encode("utf-8")

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with OUT_PATH.open("wb") as raw_fh:
        with gzip.GzipFile(filename="", mode="wb", fileobj=raw_fh, compresslevel=9, mtime=0) as gz:
            gz.write(payload)
    print(f"Wrote {len(table)} OUI prefixes ({OUT_PATH.stat().st_size} bytes) to {OUT_PATH}")


if __name__ == "__main__":
    main()
