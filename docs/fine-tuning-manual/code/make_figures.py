"""Redraw the manual's figures into ../figures. Numbers come from this repository's runs and from nf4_by_hand.py.

    python make_figures.py
"""
import math
import os
from html import escape

import nf4_by_hand
import seed_noise

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "figures")
INK, SOFT, LINE, CARD = "#191919", "#666666", "#d9d9d9", "#ffffff"
BLUE, ORANGE, AQUA, PALE = "#257de0", "#f47230", "#00b894", "#eef1f4"


class Svg:
    def __init__(self, w, h, title):
        self.w, self.h, self.title, self.parts = w, h, title, []

    def text(self, x, y, s, size=14, color=INK, anchor="start", weight=400, mono=False):
        fam = "ui-monospace,Menlo,Consolas,monospace" if mono else "system-ui,-apple-system,Segoe UI,Helvetica,Arial,sans-serif"
        self.parts.append('<text x="%.1f" y="%.1f" font-size="%d" fill="%s" text-anchor="%s" font-weight="%d" '
                          'font-family="%s">%s</text>' % (x, y, size, color, anchor, weight, fam, escape(s)))

    def rect(self, x, y, w, h, fill, stroke="none", r=3):
        self.parts.append('<rect x="%.1f" y="%.1f" width="%.1f" height="%.1f" rx="%s" fill="%s" stroke="%s"/>'
                          % (x, y, w, h, r, fill, stroke))

    def line(self, x1, y1, x2, y2, color=LINE, w=1):
        self.parts.append('<line x1="%.1f" y1="%.1f" x2="%.1f" y2="%.1f" stroke="%s" stroke-width="%s"/>'
                          % (x1, y1, x2, y2, color, w))

    def dot(self, x, y, color, r=5):
        self.parts.append('<circle cx="%.1f" cy="%.1f" r="%s" fill="%s" stroke="%s" stroke-width="1.5"/>'
                          % (x, y, r, color, CARD))

    def path(self, d, color, w=2):
        self.parts.append('<path d="%s" fill="none" stroke="%s" stroke-width="%s"/>' % (d, color, w))

    def save(self, name):
        with open(os.path.join(OUT, name), "w") as f:
            f.write('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" role="img" aria-label="%s">'
                    '<rect width="%d" height="%d" rx="8" fill="%s" stroke="%s"/>%s</svg>\n'
                    % (self.w, self.h, escape(self.title, True), self.w, self.h, CARD, LINE, "".join(self.parts)))


def row():
    s = Svg(760, 250, "One training row. The prompt tokens are masked with -100 and only the answer and the stop token are scored.")
    s.text(24, 34, "One training row, as the loss sees it", 16, weight=600)
    toks = ["system", "card", "user", "calls to sleep", "assistant", ".call", "#sleep", "end of turn"]
    widths = [70, 60, 56, 122, 86, 70, 74, 106]
    x = 24
    for i, (t, w) in enumerate(zip(toks, widths)):
        hot = i >= 5
        s.rect(x, 70, w, 36, "#dcebfb" if hot else PALE)
        s.text(x + w / 2, 93, t, 13, anchor="middle", mono=True)
        s.text(x + w / 2, 142, "scored" if hot else "-100", 13, BLUE if hot else SOFT, "middle", 600 if hot else 400, mono=not hot)
        x += w + 9
    split = 24 + sum(widths[:5]) + 9 * 5 - 4
    s.line(split, 56, split, 156, ORANGE, 2)
    s.text(24, 62, "prompt: read, never scored", 12, SOFT)
    s.text(split + 8, 62, "answer: every token is scored", 12, SOFT)
    s.text(24, 186, "A cap that cuts from the front removes the system card. The model then learns without its instructions.", 13)
    s.text(24, 208, "A cap that cuts from the end removes the end of turn. The model then learns never to stop.", 13)
    s.text(24, 230, "Neither one raises an error.", 13, weight=600)
    s.save("row.svg")


def lora():
    s = Svg(760, 290, "LoRA adds the product of a tall matrix B and a wide matrix A to a frozen weight matrix W.")
    s.text(24, 34, "LoRA leaves W alone and trains two thin matrices", 16, weight=600)
    s.rect(40, 70, 150, 150, PALE, LINE)
    s.text(115, 150, "W", 22, SOFT, "middle", 600)
    s.text(115, 244, "frozen, 1024 × 1024", 13, SOFT, "middle")
    s.text(115, 264, "1,048,576 numbers", 13, SOFT, "middle")
    s.text(222, 153, "+", 24, INK, "middle")
    s.text(290, 153, "α / r  ×", 18, INK, "middle")
    s.rect(350, 70, 16, 150, BLUE)
    s.text(358, 244, "B, 1024 × 16", 13, INK, "middle")
    s.text(358, 264, "starts at zero", 13, SOFT, "middle")
    s.text(400, 153, "×", 20, INK, "middle")
    s.rect(430, 137, 150, 16, ORANGE)
    s.text(505, 180, "A, 16 × 1024", 13, INK, "middle")
    s.text(505, 200, "starts random", 13, SOFT, "middle")
    s.text(606, 118, "32,768 numbers", 14, weight=600)
    s.text(606, 140, "to train, about", 13, SOFT)
    s.text(606, 158, "3% of W", 13, SOFT)
    s.save("lora.svg")


def nf4():
    s = Svg(760, 300, "The 16 NF4 levels crowd near zero, where a bell-shaped weight distribution has most of its mass.")
    s.text(24, 34, "NF4 puts its 16 levels where the weights are", 16, weight=600)
    left, width, base = 60, 640, 170
    X = lambda v: left + (v + 1) / 2 * width
    sd = 1 / 2.4                                   # a typical block of 64 normal weights spans about 2.4 sd
    pts = ["%.1f,%.1f" % (X(v / 100), base - 110 * math.exp(-(v / 100 / sd) ** 2 / 2)) for v in range(-100, 101, 2)]
    s.path("M" + " L".join(pts), SOFT, 2)
    s.line(left, base, left + width, base)
    s.text(X(0.42), 84, "the weights in one block,", 12, SOFT)
    s.text(X(0.42), 100, "drawn as a bell curve", 12, SOFT)
    levels = nf4_by_hand.nf4_levels().tolist()
    for v in levels:
        s.line(X(v), 186, X(v), 210, BLUE, 3)
    for i in range(16):
        v = -1 + 2 * i / 15
        s.line(X(v), 236, X(v), 260, ORANGE, 3)
    s.text(24, 181, "NF4", 13, INK, weight=600)
    s.text(24, 232, "Even steps", 13, INK, weight=600)
    for v in (-1, 0, 1):
        s.text(X(v), 284, {-1: "largest, negative", 0: "0", 1: "largest, positive"}[v], 12, SOFT,
               {-1: "start", 0: "middle", 1: "end"}[v])
    s.save("nf4.svg")


def seeds():
    s = Svg(760, 330, "Scores of six seeds per recipe on five test suites. Only eval_vocab separates the two recipes.")
    s.text(24, 34, "Twelve runs: six seeds without the 491 extra pairs, six with them", 16, weight=600)
    left, width, top, gap = 150, 570, 92, 42
    X = lambda v: left + v / 100 * width
    s.dot(154, 58, ORANGE)
    s.text(166, 63, "without the pairs", 13)
    s.dot(304, 58, BLUE)
    s.text(316, 63, "with the pairs", 13)
    for v in range(0, 101, 20):
        s.line(X(v), 76, X(v), top + gap * 5 - 14)
        s.text(X(v), top + gap * 5 + 4, "%d%%" % v, 12, SOFT, "middle")
    for i, suite in enumerate(seed_noise.SUITES):
        y = top + gap * i
        s.text(left - 14, y + 9, suite, 13, INK, "end", mono=True)
        for v in seed_noise.scores("s1-base-s%d", suite):
            s.dot(X(v), y, ORANGE)
        for v in seed_noise.scores("s1-pairs-s%d", suite):
            s.dot(X(v), y + 13, BLUE)
    s.save("seeds.svg")


if __name__ == "__main__":
    row(), lora(), nf4(), seeds()
    print("wrote 4 figures")
