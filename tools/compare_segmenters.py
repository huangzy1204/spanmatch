"""Run two real Chinese segmenters. Source texts and models stay outside Git.

Usage and evaluation conditions: docs/segmenters.md. The default only reads
verified local inputs. Pass --download to fetch the model and UD test split.
"""

import argparse
from collections import Counter
from fractions import Fraction
import hashlib
from importlib.metadata import version
from io import BytesIO
import json
import logging
from pathlib import Path
import subprocess
import tempfile
import urllib.request
import zipfile

from ud_review import ROOT, NATIVE, SNAPSHOTS, corpus, counts

MODEL_URL = "https://github.com/lancopku/pkuseg-python/releases/download/v0.0.16/mixed.zip"
MODEL_HASH = "c72a6e4646916044246916c6fa69ae6f67cb8a5b06bc9ca615f1322d9d4ae8ad"
DICT_HASH = "7197c3211ddd98962b036cdf40324d1ea2bfaa12bd028e68faa70111a88e12a8"
MODELS = {"a": "Jieba 0.42.1 (HMM)", "b": "PKUSEG mixed v0.0.16 (spacy-pkuseg 1.0.2)"}
REV = "r2.19"


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def encode(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"), sort_keys=True).encode(
        "utf-8"
    )


def write(path, obj):
    if path.name in {"segmentation.json", "segmenters.json"}:
        path.write_text(json.dumps(obj, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    else:
        path.write_bytes(encode(obj) + b"\n")


def load_segmenters(cache, allow_download, temp):
    for line in (ROOT / "tools/segmenters.txt").read_text().splitlines():
        if "==" in line:
            name, expected = line.split("==")
            if version(name) != expected:
                raise SystemExit(f"Expected {name}=={expected}")
    import jieba
    import spacy_pkuseg
    from spacy_pkuseg.config import config

    # Check the official archive against the upstream adapter and a pinned
    # digest before extracting any features or invoking the model loader.
    path = cache / "mixed.zip"
    if path.is_file():
        raw = path.read_bytes()
    elif allow_download:
        with urllib.request.urlopen(MODEL_URL, timeout=240) as f:
            raw = f.read()
    else:
        raise SystemExit("No mixed.zip found. Use --download on the first run.")
    if sha(raw) != MODEL_HASH or config.model_hash["mixed"] != MODEL_HASH:
        raise SystemExit("Unexpected PKUSEG checkpoint. Refusing to load it.")
    if not path.exists():
        path.write_bytes(raw)
    with zipfile.ZipFile(BytesIO(raw)) as archive:
        for member in ("features.pkl", "weights.npz"):
            (temp / member).write_bytes(archive.read(member))
    dictionary = Path(jieba.__file__).parent / "dict.txt"
    if sha(dictionary.read_bytes()) != DICT_HASH:
        raise SystemExit("Unexpected Jieba dictionary.")
    jieba.setLogLevel(logging.ERROR)
    a = jieba.Tokenizer()
    a.tmp_dir = str(temp)
    a.initialize()
    b = spacy_pkuseg.pkuseg(model_name=str(temp), user_dict=None, postag=False)
    return (lambda text: a.lcut(text, cut_all=False, HMM=True)), b.cut


def offsets(text, tokens):
    """Recover original scalar offsets without normalizing or dropping words."""
    result = []
    pos = 0
    for word in tokens:
        if word.isspace():
            continue
        while pos < len(text) and text[pos].isspace():
            pos += 1
        if not word or not text.startswith(word, pos):
            raise ValueError(f"Cannot align model output at scalar {pos}.")
        result.append(dict(start=pos, stop=pos + len(word), label="W"))
        pos += len(word)
    if text[pos:].strip():
        raise ValueError(f"Unaccounted text after scalar {pos}.")
    return result


def demo_sentences():
    # Original examples are a separate, inspectable illustration. They do not
    # contribute to the held-out benchmark.
    for line in (ROOT / "example/segmentation-input.tsv").read_text(encoding="utf-8").splitlines():
        key, words = line.split("\t")
        tokens = words.split()
        text = "".join(tokens)
        yield key, text, offsets(text, tokens)


def evaluate(rows, predict, include_text=False):
    samples = []
    for key, text, gold in rows:
        a, b = (offsets(text, model(text)) for model in predict)
        sample = dict(id=key, size=len(text), gold=gold, a=a, b=b)
        if include_text:
            sample["text"] = text
        samples.append(sample)
    request = dict(
        mode="compare", models=MODELS, bootstrap=True, threshold_bps=10000, samples=samples
    )
    raw = subprocess.run(
        [str(NATIVE)], input=encode(request), stdout=subprocess.PIPE, timeout=180, check=True
    ).stdout
    response = json.loads(raw)
    report = response["report"]
    assert response["ok"] and len(report["documents"]) == len(samples)
    totals = {"a": Counter(), "b": Counter()}
    movement, tied = Counter(), []
    # Independent set calculations use token positions, not decoded engine hits.
    for src, doc in zip(samples, report["documents"]):
        assert src["id"] == doc["id"]
        gold, a, b = [[(s["start"], s["stop"]) for s in src[name]] for name in ("gold", "a", "b")]
        gs, sa, sb = set(gold), set(a), set(b)
        assert doc["gained"] == [i for i, x in enumerate(gold) if x in sb - sa]
        assert doc["lost"] == [i for i, x in enumerate(gold) if x in sa - sb]
        assert doc["both_missed"] == [i for i, x in enumerate(gold) if x not in sa | sb]
        for name, spans in [("a", a), ("b", b)]:
            ps = set(spans)
            tp, fp, fn = len(ps & gs), len(ps - gs), len(gs - ps)
            totals[name].update(tp=tp, fp=fp, fn=fn)
            assert counts(doc["change"][name]) == (tp, fp, fn)
            assert doc["extra_" + name] == [i for i, x in enumerate(spans) if x not in gs]
        delta = Fraction(2 * len(gs & sb), len(gs) + len(sb)) - Fraction(
            2 * len(gs & sa), len(gs) + len(sa)
        )
        movement["improved" if delta > 0 else "regressed" if delta < 0 else "unchanged"] += 1
        if not delta and (doc["gained"] or doc["lost"]):
            tied.append(src["id"])
    for name in ("a", "b"):
        c = totals[name]
        assert counts(report["micro"][name]) == (c["tp"], c["fp"], c["fn"])
    for key in ("improved", "regressed", "unchanged"):
        assert report[key] == movement[key]
    sensitivity = subprocess.run(
        [str(NATIVE)],
        input=encode(dict(mode="comparison_curve", samples=samples)),
        stdout=subprocess.PIPE,
        timeout=180,
        check=True,
    )
    points = json.loads(sensitivity.stdout)["report"]
    assert points[0]["threshold_bps"] == 0 and points[-1]["change"] == report["micro"]
    summary = dict(
        sentences=len(samples),
        curve=points,
        reference_tokens=sum(len(s["gold"]) for s in samples),
        micro=report["micro"],
        interval=response["interval"],
        movement={k: report[k] for k in ("improved", "unchanged", "regressed")},
        gained=sum(len(d["gained"]) for d in report["documents"]),
        lost=sum(len(d["lost"]) for d in report["documents"]),
        equal_f1_changed_hits=tied,
        request_sha256=sha(encode(request)),
        oracle_differences=0,
    )
    return request, response, summary


def score_table(response):
    # Publish only computed counts and scores. No gold spans, tokens or text.
    result = ["id\tgold\ta_tp\ta_fp\ta_f1\tb_tp\tb_fp\tb_f1\tgained\tlost"]
    for d in response["report"]["documents"]:
        a, b = d["change"]["a"], d["change"]["b"]
        values = [
            d["id"],
            a["tp"] + a["fn"],
            a["tp"],
            a["fp"],
            a["f1"],
            b["tp"],
            b["fp"],
            b["f1"],
            len(d["gained"]),
            len(d["lost"]),
        ]
        result.append("\t".join(map(str, values)))
    return "\n".join(result) + "\n"


def main():
    if not __debug__:
        raise SystemExit("Run without -O to enable the independent checks.")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--cache", type=Path, required=True, help="Directory outside the repository"
    )
    parser.add_argument("--download", action="store_true")
    parser.add_argument("--check", action="store_true", help="Compare with the published fixtures")
    args = parser.parse_args()
    cache = args.cache.resolve()
    if ROOT == cache or ROOT in cache.parents:
        raise SystemExit("Use a directory outside the source tree.")
    cache.mkdir(parents=True, exist_ok=True)
    ud = corpus(cache, REV, args.download)
    assert len(ud) == 500
    held_out = (
        (key, text, [dict(start=s, stop=e, label="W") for s, e, _ in gold])
        for key, (text, gold) in ud.items()
    )
    with tempfile.TemporaryDirectory() as temp:
        predict = load_segmenters(cache, args.download, Path(temp))
        dataset, scored, study = evaluate(held_out, predict)
        demo, _, preview = evaluate(demo_sentences(), predict, include_text=True)
    result = dict(
        models=MODELS,
        corpus="UD Chinese GSDSimp " + REV + " test",
        corpus_sha256=SNAPSHOTS[REV][1],
        pkuseg_sha256=MODEL_HASH,
        jieba_dict_sha256=DICT_HASH,
        benchmark=study,
        illustration=preview,
    )
    # Never store corpus words, weights, or original test annotations in Git.
    write(cache / "comparison-500.json", dataset)
    write(cache / "report-500.json", scored)
    write(cache / "segmentation.json", demo)
    write(cache / "segmenters.json", result)
    scores = score_table(scored)
    (cache / "segmenter-scores.tsv").write_text(scores, encoding="utf-8")
    if args.check:
        if (ROOT / "example/segmenter-scores.tsv").read_text(encoding="utf-8") != scores:
            raise SystemExit("Per-sentence scores differ from the published table.")
        for name in ("segmentation.json", "segmenters.json"):
            actual = json.loads((cache / name).read_bytes())
            expected = json.loads((ROOT / "example" / name).read_bytes())
            if actual != expected:
                raise SystemExit("Reproduction differed from " + name)
    print(json.dumps(result, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
