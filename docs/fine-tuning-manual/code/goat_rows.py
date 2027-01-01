"""Rows in the style of the Goat arithmetic model: a program writes the question, the worked steps and
the answer, and a second, independent program checks every row before it may enter the training set.

This is a new implementation of the idea in Liu and Low (2023), arXiv:2305.14201. It copies no code.

    python goat_rows.py [count] [file.jsonl]      # the file is ready for recipe_qlora.py
"""
import json
import random
import re
import sys


def log_uniform(rng, lo_digits, hi_digits):
    """Pick the length first, so short and long numbers are equally common."""
    d = rng.randint(lo_digits, hi_digits)
    return rng.randint(10 ** (d - 1), 10 ** d - 1)


def multiply(a, b):
    """Split b by place value, multiply by one digit at a time, then add one term at a time."""
    parts = [int(d) * 10 ** (len(str(b)) - i - 1) for i, d in enumerate(str(b)) if d != "0"]
    if len(parts) == 1:
        return "%d * %d = %d" % (a, b, a * b)             # one digit of work: answer directly
    terms = [a * p for p in parts]
    steps = ["%d * %d" % (a, b), "%d * (%s)" % (a, " + ".join(map(str, parts))),
             " + ".join("%d * %d" % (a, p) for p in parts), " + ".join(map(str, terms))]
    while len(terms) > 1:
        terms = [terms[0] + terms[1]] + terms[2:]
        steps.append(" + ".join(map(str, terms)))
    return " = ".join(steps)


def divide(n, d):
    """Slow division: take away the largest round multiple of d, again and again."""
    q, r = divmod(n, d)
    lines, left = [], n
    for i, digit in enumerate(str(q)):
        take = int(digit) * 10 ** (len(str(q)) - i - 1)
        if take:
            lines.append("%d - %d * %d = %d - %d = %d" % (left, d, take, left, d * take, left - d * take))
            left -= d * take
    lines.append("Therefore, %d / %d = %d%s" % (n, d, q, " R %d" % r if r else ""))
    return "\n".join(lines)


def equal_sides(line):
    """Every side of "a = b = c" must have the same value, and the last side must be a plain number."""
    sides = line.split(" = ")
    if len(sides) < 2 or not all(re.fullmatch(r"-?\d[\d +*()-]*", s) for s in sides):
        return False
    if not re.fullmatch(r"-?\d+", sides[-1]) or re.search(r"(?<!\d)0\d", line):    # nobody writes 08
        return False
    return len({eval(s, {"__builtins__": {}}) for s in sides}) == 1    # digits and + - * ( ) only


def check(question, text):
    """Recompute everything. This function shares nothing with the writers above."""
    a, op, b = question.split(" ")
    a, b = int(a), int(b)
    if op != "/":
        return text.startswith(question + " = ") and "\n" not in text and equal_sides(text)
    *steps, last = text.split("\n")
    m = re.fullmatch(r"Therefore, (\d+) / (\d+) = (\d+)(?: R (\d+))?", last)
    if not m:
        return False
    q, r = int(m[3]), int(m[4] or 0)
    if (int(m[1]), int(m[2])) != (a, b) or a != b * q + r or r >= b:
        return False
    left, taken = a, 0                                     # the steps must lead from the question to the answer
    for line in steps:
        s = re.match(r"(\d+) - (\d+) \* (\d+) = ", line)
        if not s or not equal_sides(line) or int(s[1]) != left or int(s[2]) != b:
            return False
        taken += int(s[3])
        left -= b * int(s[3])
    return taken == q and left == r


WORDINGS = ("What is {}?", "{} =", "Compute {}", "Please work out {}.", "Can you tell me {}?")


def make(rng):
    kind = rng.choice("+-*/")
    if kind in "+-":
        a, b = log_uniform(rng, 1, 12), log_uniform(rng, 1, 12)
        text = "%d %s %d = %d" % (a, kind, b, a + b if kind == "+" else a - b)
    elif kind == "*":
        a, b = sorted((log_uniform(rng, 1, 5), log_uniform(rng, 1, 5)), reverse=True)
        text = multiply(a, b)
    else:
        b = log_uniform(rng, 1, 4)
        a = b * log_uniform(rng, 1, 4) + (rng.randrange(b) if rng.random() < .5 else 0)
        text = divide(a, b)
    q = "%d %s %d" % (a, kind, b)
    shown = q.replace(" ", "") if rng.random() < .3 else q
    return q, rng.choice(WORDINGS).format(shown), text


def damage(rng, text):
    """Change one digit, anywhere."""
    i = rng.choice([i for i, c in enumerate(text) if c.isdigit()])
    return text[:i] + rng.choice([d for d in "0123456789" if d != text[i]]) + text[i + 1:]


def main():
    count = int(sys.argv[1]) if len(sys.argv) > 1 else 20000
    rng = random.Random(1)
    rows, refused, caught = [], 0, 0
    for _ in range(count):
        q, prompt, text = make(rng)
        caught += not check(q, damage(rng, text))
        if check(q, text):
            rows.append({"prompt": [{"role": "user", "content": prompt}],
                         "completion": [{"role": "assistant", "content": text}]})
        else:
            refused += 1
    print("rows accepted: %d   rows refused: %d" % (len(rows), refused))
    print("the same rows with one digit changed, refused: %d of %d" % (caught, count))
    for start in ("Compute", "What is"):
        r = max((r for r in rows[:200] if r["prompt"][0]["content"].startswith(start)),
                key=lambda r: len(r["completion"][0]["content"]))
        print("\n%s\n%s" % (r["prompt"][0]["content"], r["completion"][0]["content"]))
    if len(sys.argv) > 2:
        with open(sys.argv[2], "w") as f:
            f.writelines(json.dumps(r) + "\n" for r in rows)
        print("\nwrote", sys.argv[2])


if __name__ == "__main__":
    main()
