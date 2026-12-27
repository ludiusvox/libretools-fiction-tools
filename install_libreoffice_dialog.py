#!/usr/bin/env python3
"""Install/update the Fiction Studio LibreOffice dialog in a user profile.

The dialog is a Basic dialog named MyDialog in the Standard library. The
Python macro script lives in Scripts/python. This helper copies both and makes
sure dialog.xlb registers MyDialog, then drops the stale pack caches so LibreOffice
loads the loose .xdl instead of an older packed copy.

Usage:
  python3 install_libreoffice_dialog.py [--profile DIR] [--dialog FILE] [--script FILE]

Defaults:
  profile: $XDG_CONFIG_HOME/libreoffice/4/user, ~/.config/libreoffice/4/user,
           or ~/.libreoffice/4/user (first one that exists)
  dialog:  MyDialog.xdl next to this script
  script:  scriptlocatepython.py next to this script

Exit status: 0 on success, 1 if the profile or a source file is missing or the
profile cannot be updated.
"""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from pathlib import Path

LIB_NS = "http://openoffice.org/2000/library"
DIALOG_NAME = "MyDialog"

MINIMAL_DIALOG_XLB = """<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE library:library PUBLIC "-//OpenOffice.org//DTD OfficeDocument 1.0//EN" "library.dtd">
<library:library xmlns:library="{ns}" library:name="Standard" library:readonly="false" library:passwordprotected="false">
 <library:element library:name="{name}"/>
</library:library>
"""


def _lib(tag: str) -> str:
    return f"{{{LIB_NS}}}{tag}"


def _backup(path: Path) -> None:
    if not path.exists():
        return
    stamp = time.strftime("%Y%m%d-%H%M%S") + f"-{time.time_ns() % 1000000:06d}"
    dst = path.with_name(f"{path.name}.bak-{stamp}")
    shutil.copy2(path, dst)
    print(f"backup: {dst}")


def _find_standard_library(root: ET.Element) -> ET.Element | None:
    if root.tag == _lib("library"):
        return root if root.get(_lib("name")) == "Standard" else None
    for lib in root.iter(_lib("library")):
        if lib.get(_lib("name")) == "Standard":
            return lib
    return None


def ensure_registered(dialog_xlb: Path, name: str = DIALOG_NAME) -> str:
    """Ensure MyDialog is listed in the Standard library's dialog.xlb."""
    if not dialog_xlb.exists():
        dialog_xlb.parent.mkdir(parents=True, exist_ok=True)
        dialog_xlb.write_text(
            MINIMAL_DIALOG_XLB.format(ns=LIB_NS, name=name), encoding="utf-8"
        )
        return f"created {dialog_xlb} and registered {name}"

    original = dialog_xlb.read_text(encoding="utf-8")
    try:
        ET.register_namespace("library", LIB_NS)
        tree = ET.parse(dialog_xlb)
        lib = _find_standard_library(tree.getroot())
        if lib is None:
            raise ValueError("dialog.xlb has no Standard library")

        for element in lib.findall(_lib("element")):
            if element.get(_lib("name")) == name:
                return f"{name} is already registered in {dialog_xlb}"

        element = ET.Element(_lib("element"))
        element.set(_lib("name"), name)
        lib.append(element)
        tree.write(dialog_xlb, encoding="utf-8", xml_declaration=True)
        return f"registered {name} in {dialog_xlb}"
    except Exception as exc:
        # Restore the original file so a parse/write failure cannot leave it broken.
        dialog_xlb.write_text(original, encoding="utf-8")
        raise RuntimeError(f"could not update {dialog_xlb}: {exc}") from exc


def lo_running() -> bool:
    for proc in ("soffice.bin", "soffice"):
        try:
            result = subprocess.run(
                ["pgrep", "-x", proc],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=False,
            )
        except FileNotFoundError:
            return False
        if result.returncode == 0:
            return True
    return False


def install(profile: Path, dialog_src: Path, script_src: Path) -> int:
    profile = profile.expanduser().resolve()
    dialog_src = dialog_src.expanduser().resolve()
    script_src = script_src.expanduser().resolve()

    if not profile.is_dir():
        print(f"LibreOffice profile not found: {profile}", file=sys.stderr)
        print("Launch LibreOffice once, then re-run the installer.", file=sys.stderr)
        return 1
    for src in (dialog_src, script_src):
        if not src.is_file():
            print(f"missing source file: {src}", file=sys.stderr)
            return 1

    basic = profile / "basic" / "Standard"
    scripts = profile / "Scripts" / "python"
    basic.mkdir(parents=True, exist_ok=True)
    scripts.mkdir(parents=True, exist_ok=True)

    dialog_dst = basic / f"{DIALOG_NAME}.xdl"
    script_dst = scripts / "scriptlocatepython.py"
    dialog_xlb = basic / "dialog.xlb"

    _backup(dialog_dst)
    _backup(script_dst)
    _backup(dialog_xlb)

    shutil.copy2(dialog_src, dialog_dst)
    shutil.copy2(script_src, script_dst)
    print(f"copied {dialog_src} -> {dialog_dst}")
    print(f"copied {script_src} -> {script_dst}")

    print(ensure_registered(dialog_xlb))

    # Packaged Basic libraries can shadow loose files. These two caches are
    # regenerated by LibreOffice from the loose .xdl/dialog.xlb.
    pack = profile / "pack" / "basic" / "Standard"
    for name in ("MyDialog.pack", "dialog.pack"):
        cache = pack / name
        if cache.exists():
            cache.unlink()
            print(f"removed stale pack cache: {cache}")

    if lo_running():
        print(
            "LibreOffice is running. Close it and reopen it (or restart LO) "
            "so the updated dialog is loaded."
        )
    else:
        print("LibreOffice is not running; start it to test the dialog.")
    return 0


def default_profile() -> Path:
    candidates = []
    xdg = os.environ.get("XDG_CONFIG_HOME")
    if xdg:
        candidates.append(Path(xdg) / "libreoffice" / "4" / "user")
    candidates.extend(
        [
            Path.home() / ".config" / "libreoffice" / "4" / "user",
            Path.home() / ".libreoffice" / "4" / "user",
        ]
    )
    for candidate in candidates:
        if candidate.is_dir():
            return candidate
    return candidates[0]


def main(argv: list[str] | None = None) -> int:
    here = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser(
        description="Install/update the Fiction Studio LibreOffice dialog."
    )
    parser.add_argument("--profile", help="LibreOffice user profile directory")
    parser.add_argument("--dialog", default=str(here / "MyDialog.xdl"))
    parser.add_argument("--script", default=str(here / "scriptlocatepython.py"))
    args = parser.parse_args(argv)

    profile = Path(args.profile).expanduser() if args.profile else default_profile()
    try:
        return install(profile, Path(args.dialog), Path(args.script))
    except Exception as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())