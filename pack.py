#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把各脚本目录打包成 dist/ 里的导入包

用法：
    python3 pack.py            # 打包全部（ip、magpie、mijia、qingshi）
    python3 pack.py ip         # 只打包 ip

每个脚本产出两个文件（内容一样，源码平铺的 zip，script.json 在根）：
    dist/<name>-<版本>.scripting   带版本号，留档
    dist/<name>.scripting          固定文件名，README 里的地址一直指向它
"""
import json
import os
import shutil
import sys
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
DIST = os.path.join(HERE, "dist")
SCRIPTS = ["ip", "magpie", "mijia", "qingshi"]


def pack(name):
    src = os.path.join(HERE, name)
    with open(os.path.join(src, "script.json"), encoding="utf-8") as fh:
        ver = json.load(fh)["version"]
    os.makedirs(DIST, exist_ok=True)
    for f in os.listdir(DIST):
        if (f == name + ".scripting" or f.startswith(name + "-")) and f.endswith(".scripting"):
            os.remove(os.path.join(DIST, f))

    versioned = os.path.join(DIST, "%s-%s.scripting" % (name, ver))
    with zipfile.ZipFile(versioned, "w", zipfile.ZIP_STORED if name == "qingshi" else zipfile.ZIP_DEFLATED) as z:
        for root, dirs, files in os.walk(src):
            dirs.sort()
            files.sort()
            for f in files:
                p = os.path.join(root, f)
                z.write(p, os.path.relpath(p, src))
    stable = os.path.join(DIST, name + ".scripting")
    shutil.copyfile(versioned, stable)
    for p in (versioned, stable):
        print("已生成 %s（%d 字节）" % (os.path.relpath(p, HERE), os.path.getsize(p)))


def main():
    for name in sys.argv[1:] or SCRIPTS:
        pack(name)


if __name__ == "__main__":
    main()
