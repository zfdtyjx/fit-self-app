#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成 自健 FitSelf 安卓启动图标（工业风深色 + 橙色杠铃 + 节拍刻度）。依赖 Pillow：pip install pillow"""
import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RES = os.path.join(ROOT, "app/res")


def make(size, out):
    S = size * 4
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    r = int(S * 0.22)
    d.rounded_rectangle([0, 0, S - 1, S - 1], radius=r, fill=(16, 19, 23, 255))
    d.rounded_rectangle([int(S * 0.035), int(S * 0.035), S - int(S * 0.035), S - int(S * 0.035)],
                        radius=int(r * 0.86), outline=(42, 50, 60, 255), width=max(2, int(S * 0.012)))
    d.ellipse([int(S * 0.62), int(S * -0.12), int(S * 1.18), int(S * 0.44)], fill=(255, 106, 26, 42))
    cx, cy = S // 2, S // 2
    orange = (255, 106, 26, 255); light = (238, 241, 244, 255); acid = (198, 255, 58, 255)
    bar_h = int(S * 0.075)
    d.rounded_rectangle([int(S * 0.18), cy - bar_h // 2, int(S * 0.82), cy + bar_h // 2], radius=bar_h // 2, fill=light)
    pw, ph = int(S * 0.085), int(S * 0.46)
    for sx in (0.285, 0.715):
        x = int(S * sx)
        d.rounded_rectangle([x - pw // 2, cy - ph // 2, x + pw // 2, cy + ph // 2], radius=int(pw * 0.34), fill=orange)
    pw2, ph2 = int(S * 0.06), int(S * 0.32)
    for sx in (0.185, 0.815):
        x = int(S * sx)
        d.rounded_rectangle([x - pw2 // 2, cy - ph2 // 2, x + pw2 // 2, cy + ph2 // 2], radius=int(pw2 * 0.36), fill=acid)
    for i, (w, off) in enumerate([(0.10, -0.15), (0.20, 0.0), (0.10, 0.15)]):
        y = int(S * (0.80 + (0.055 if i == 1 else 0)))
        x0 = int(S * (0.5 + off - w / 2)); x1 = int(S * (0.5 + off + w / 2))
        d.rounded_rectangle([x0, y, x1, y + int(S * 0.032)], radius=int(S * 0.016),
                            fill=(255, 106, 26, 255) if i == 1 else (70, 82, 96, 255))
    im = im.resize((size, size), Image.LANCZOS)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    im.save(out)


def main():
    for dens, sz in [("mdpi", 48), ("hdpi", 72), ("xhdpi", 96), ("xxhdpi", 144), ("xxxhdpi", 192)]:
        make(sz, os.path.join(RES, "mipmap-%s" % dens, "ic_launcher.png"))
    print("icons generated ->", RES)


if __name__ == "__main__":
    main()