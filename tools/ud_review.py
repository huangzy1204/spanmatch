"""Check Spanmatch against three pinned releases of UD Chinese GSDSimp.

Network use is opt-in. Only aggregate counts are printed. The corpus is kept
outside the source tree and the package. See docs/corpus.md for attribution.
"""
import argparse
import hashlib
import json
import math
from pathlib import Path
import re
import subprocess
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
NATIVE = ROOT / "_build/native/release/build/cmd/spanmatch/spanmatch.exe"
REMOTE = "https://raw.githubusercontent.com/UniversalDependencies/UD_Chinese-GSDSimp"
SNAPSHOTS = {
    "r2.11": ("fbada75c3f2c10c216ad284354a4c9cd1e3c150b",
              "3e71fc7f4bb757592bb2c8f944cf0e4e65dfe9b3a63034ee8b37c74c9cf1ff9a"),
    "r2.16": ("9b1fc1d388b8f4ac7cf12a704995618571454b80",
              "573f59b799b499a920d2d5bdc0e3c1dbd7bcacf86bdece4334ecbd03e21b6150"),
    "r2.19": ("9cec74a70258bd354327d40a8e9837d942d88f85",
              "5af5c5b74afb334f2d4f6e95e32764a22569c809726edaa2be59761616452f0b"),
}


def corpus(cache, version, download):
    path = cache / (version + ".conllu")
    commit, digest = SNAPSHOTS[version]
    if path.exists():
        raw = path.read_bytes()
    else:
        if not download:
            raise SystemExit(f"Missing {path}. Pass --download to fetch the public test split.")
        url = f"{REMOTE}/{commit}/zh_gsdsimp-ud-test.conllu"
        with urllib.request.urlopen(url, timeout=45) as res:
            raw = res.read()
    if hashlib.sha256(raw).hexdigest() != digest:
        raise SystemExit("Checksum mismatch: " + version)
    if not path.exists():
        path.write_bytes(raw)
    sentences = {}
    for block in raw.decode("utf-8").strip().split("\n\n"):
        key = re.search(r"(?m)^# sent_id = (.+)$", block)[1]
        text = re.search(r"(?m)^# text = (.+)$", block)[1]
        assert key not in sentences
        spans, pos = [], 0
        for line in block.splitlines():
            cols = line.split("\t")
            if not cols[0].isdigit():
                continue
            token, tag = cols[1], cols[3]
            while pos < len(text) and text[pos].isspace():
                pos += 1
            assert text.startswith(token, pos), (version, key, pos)
            spans.append((pos, pos + len(token), tag))
            pos += len(token)
        assert not text[pos:].strip() and len(set(spans)) == len(spans)
        sentences[key] = (text, spans)
    return sentences


def engine(args, data):
    run = subprocess.run([str(NATIVE), *args], input=data.encode("utf-8"),
                         stdout=subprocess.PIPE, timeout=90, check=True)
    result = json.loads(run.stdout)
    assert result["ok"]
    return result["report"]


def as_records(xs):
    return [dict(start=s, stop=e, label=tag) for s, e, tag in xs]


def reference(gold, prediction):
    matched = set(gold).intersection(prediction)
    return (len(matched), len(prediction) - len(matched), len(gold) - len(matched))


def counts(c):
    return (c["tp"], c["fp"], c["fn"])


def f1(c):
    tp, fp, fn = c
    return 2 * tp / (2 * tp + fp + fn) if tp else 0.0


def verify(cache, download):
    old, mid, latest = [corpus(cache, version, download) for version in SNAPSHOTS]
    assert old.keys() == mid.keys() == latest.keys()
    samples, columns = [], []
    expected = {}
    conll_expected = [0, 0, 0]
    for key, (text, g) in latest.items():
        assert text == old[key][0] == mid[key][0]
        a, b = old[key][1], mid[key][1]
        samples.append(dict(id=key, size=len(text), gold=as_records(g),
                            a=as_records(a), b=as_records(b)))
        expected[key] = g, a, b
        # Keep all sentences in span comparison. Only use aligned tokens for
        # the separate flat-tag test, passing tags and no source words.
        if [s[:2] for s in g] == [s[:2] for s in a]:
            columns.append("\n".join(f"B-{x[2]} B-{y[2]}" for x, y in zip(g, a)))
            conll_expected = [x + y for x, y in zip(conll_expected, reference(g, a))]
    request = dict(mode="compare", threshold_bps=10000, samples=samples)
    report = engine([], json.dumps(request, ensure_ascii=False))
    assert len(report["documents"]) == len(expected)
    totals = dict(a=[0, 0, 0], b=[0, 0, 0])
    changes = dict(improved=0, regressed=0, unchanged=0)
    gains = losses = 0
    for key, d in zip(expected, report["documents"]):
        assert d["id"] == key
        g, a, b = expected[key]
        sg, sa, sb = set(g), set(a), set(b)
        for side, pred in (("a", a), ("b", b)):
            correct = reference(g, pred)
            assert counts(d["change"][side]) == correct
            assert d["extra_" + side] == [i for i, x in enumerate(pred) if x not in sg]
            totals[side] = [x + y for x, y in zip(totals[side], correct)]
        assert d["gained"] == [i for i, x in enumerate(g) if x in sb - sa]
        assert d["lost"] == [i for i, x in enumerate(g) if x in sa - sb]
        assert d["both_missed"] == [i for i, x in enumerate(g) if x not in sa | sb]
        gains += len(d["gained"])
        losses += len(d["lost"])
        delta = f1(reference(g, b)) - f1(reference(g, a))
        changes["improved" if delta > 0 else "regressed" if delta < 0 else "unchanged"] += 1
    for side, total in totals.items():
        assert tuple(total) == counts(report["micro"][side])
        assert math.isclose(f1(total), report["micro"][side]["f1"], abs_tol=1e-12)
    for name, value in changes.items():
        assert report[name] == value
    tagged = engine(["--conll", "BIO"], "\n\n".join(columns))
    assert len(tagged["documents"]) == len(columns)
    assert counts(tagged["micro"]) == tuple(conll_expected)
    return dict(sentences=len(samples), latest_tokens=sum(len(s["gold"]) for s in samples),
                scalars=sum(s["size"] for s in samples), exact_counts=totals,
                exact_f1={k: f1(v) for k, v in totals.items()}, documents=changes,
                gained=gains, lost=losses, comparable_bio_sentences=len(columns),
                bio_counts=conll_expected, oracle_mismatches=0)


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O: independent checks use assertions.")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--download", action="store_true")
    args = parser.parse_args()
    if ROOT == args.cache.resolve() or ROOT in args.cache.resolve().parents:
        raise SystemExit("Choose a cache outside the checkout.")
    args.cache.mkdir(parents=True, exist_ok=True)
    print(json.dumps(verify(args.cache, args.download), indent=2))
