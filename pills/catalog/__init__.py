"""Catalogues of data sources and apps, with their verification status."""

import json
import os

_HERE = os.path.dirname(os.path.abspath(__file__))
_data = None


def data_sources():
    global _data
    if _data is None:
        with open(os.path.join(_HERE, "data.json"), encoding="utf-8") as f:
            _data = json.load(f)["data"]
    return _data


def data_by_code(code):
    code = code.upper()
    for d in data_sources():
        if d["code"] == code:
            return d
    return None


def data_by_id(ident):
    for d in data_sources():
        if d["id"] == ident:
            return d
    return None


def data_name(code):
    """Code -> the name used in projects: catalogue id, or "#CODE"."""
    d = data_by_code(code)
    return d["id"] if d else "#" + code.upper()


def data_code(name):
    """Project name -> (code, status). status None = not in the catalogue."""
    if name.startswith("#"):
        code = name[1:].upper()
        d = data_by_code(code)
        return code, (d["status"] if d else None)
    d = data_by_id(name)
    if d is None:
        raise KeyError(name)
    return d["code"], d["status"]
