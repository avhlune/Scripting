#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 ziyong/ 源码打包成 dist/ziyong-<版本>.scripting 和 .zip

用法：
    python3 pack.py

版本号取 ziyong/script.json 的 version，改版本后记得先改 script.json。
.scripting 就是 zip，内容是源码平铺（script.json 在根），两种后缀一样用。
"""
import json
import os
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "ziyong")
DIST = os.path.join(HERE, "dist")


def main():
    with open(os.path.join(SRC, "script.json"), encoding="utf-8") as fh:
        ver = json.load(fh)["version"]
    os.makedirs(DIST, exist_ok=True)
    base = os.path.join(DIST, "ziyong-%s" % ver)
    for ext in (".scripting", ".zip"):
        path = base + ext
        with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
            for root, dirs, files in os.walk(SRC):
                dirs.sort()
                files.sort()
                for f in files:
                    p = os.path.join(root, f)
                    z.write(p, os.path.relpath(p, SRC))
        print("已生成 %s（%d 字节）" % (os.path.relpath(path, HERE), os.path.getsize(path)))
    print("raw 地址：https://raw.githubusercontent.com/<owner>/Scripting/main/dist/ziyong-%s.scripting" % ver)


if __name__ == "__main__":
    main()
