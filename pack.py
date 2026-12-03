#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 ziyong/ 源码打包成 dist/ 里的导入包

用法：
    python3 pack.py

产出两个文件（内容一样，都是源码平铺的 zip，script.json 在根）：
    dist/ziyong-<版本>.scripting   带版本号，留档
    dist/ziyong.scripting          固定文件名，README 里的地址一直指向它

版本号取 ziyong/script.json 的 version。
"""
import json
import os
import shutil
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "ziyong")
DIST = os.path.join(HERE, "dist")
STABLE = "ziyong.scripting"


def main():
    with open(os.path.join(SRC, "script.json"), encoding="utf-8") as fh:
        ver = json.load(fh)["version"]
    os.makedirs(DIST, exist_ok=True)
    # 清掉上一次的包，别让 dist 里堆历史版本
    for f in os.listdir(DIST):
        if f.startswith("ziyong") and f.endswith((".scripting", ".zip")):
            os.remove(os.path.join(DIST, f))

    versioned = os.path.join(DIST, "ziyong-%s.scripting" % ver)
    with zipfile.ZipFile(versioned, "w", zipfile.ZIP_DEFLATED) as z:
        for root, dirs, files in os.walk(SRC):
            dirs.sort()
            files.sort()
            for f in files:
                p = os.path.join(root, f)
                z.write(p, os.path.relpath(p, SRC))
    shutil.copyfile(versioned, os.path.join(DIST, STABLE))

    for name in (os.path.basename(versioned), STABLE):
        path = os.path.join(DIST, name)
        print("已生成 %s（%d 字节）" % (os.path.relpath(path, HERE), os.path.getsize(path)))
    print("固定地址：https://raw.githubusercontent.com/<owner>/Scripting/main/dist/%s" % STABLE)


if __name__ == "__main__":
    main()
