"""Test the packaged files and the literal README snippets in a clean consumer.

By default a temporary moon.work links the extracted package, without publishing.
With --registry the consumer uses moon add in an empty registry home instead.
"""

import argparse
import os
from pathlib import Path, PurePosixPath
import re
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = (ROOT / "moon.mod").read_text(encoding="utf-8")


def field(name):
    return re.search(rf'^{name}\s*=\s*"([^"]+)"', MANIFEST, re.M)[1]


MODULE, VERSION = field("name"), field("version")
COORDINATE = f"{MODULE}@{VERSION}"


def run(directory, *args, env=None):
    result = subprocess.run(
        args,
        cwd=directory,
        env=env,
        check=True,
        stdout=subprocess.PIPE,
        text=True,
        encoding="utf-8",
    )
    return result.stdout.strip()


def unpack(directory):
    run(ROOT, "moon", "package")
    package = ROOT / "_build" / "publish" / f"{MODULE.replace('/', '-')}-{VERSION}.zip"
    required = {
        "LICENSE",
        "NOTICE",
        "README.md",
        "moon.mod",
        "moon.pkg",
        "pkg.generated.mbti",
        "examples/quickstart/main.mbt",
        "cmd/spanmatch/main.mbt",
        "cmd/webapi/web.mbt",
        "example/input.json",
        "example/segmentation.json",
        "example/segmenter-scores.tsv",
        "example/segmenters.json",
        "example/curve.json",
        "example/label-studio.json",
        "docs/images/study.png",
        "demo/study.js",
        "demo/report.js",
        "docs/imports.md",
        "README.en.md",
    }
    with zipfile.ZipFile(package) as archive:
        names = archive.namelist()
        assert len(names) == len(set(names)) and required.issubset(names)
        for name in names:
            path = PurePosixPath(name)
            assert not path.is_absolute() and ".." not in path.parts
            assert not any(p.startswith(".") for p in path.parts)
            assert not set(path.parts).intersection(
                {"_build", "AGENTS.md", "node_modules", "bisect.coverage", "__pycache__"}
            )
            assert name != "demo/index.html"
            assert (ROOT / name).read_bytes() == archive.read(name), name
        archive.extractall(directory)
    print(f"Checked {len(names)} package files for {COORDINATE}.")


def check_docs(readme, pkg, program):
    english = (ROOT / "README.en.md").read_text(encoding="utf-8")
    assert re.findall(r"```moonbit\n(.*?)```", english, re.S) == [pkg, program]
    for doc in [readme, english]:
        assert f"moonx {MODULE}/examples/quickstart@{VERSION}" in doc
        assert f"moon add {COORDINATE}" in doc
    for path in [ROOT / "README.md", ROOT / "README.en.md", *(ROOT / "docs").glob("*.md")]:
        for link in re.findall(r"\]\(([^)]+)\)", path.read_text(encoding="utf-8")):
            if link.startswith(("https://", "#")):
                continue
            target = (path.parent / link.split("#")[0]).resolve()
            assert ROOT in target.parents and target.is_file(), (path, link)


def main():
    if not __debug__:
        raise SystemExit("Run without -O to enable all verification checks.")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--registry", action="store_true", help="fetch a published version")
    args = parser.parse_args()
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    assert f"moon add {COORDINATE}" in readme
    pkg, program, offsets = re.findall(r"```moonbit\n(.*?)```", readme, re.S)
    check_docs(readme, pkg, program)
    quick = re.search(r"```text\n(.*?)```", readme, re.S)[1].strip()

    with tempfile.TemporaryDirectory(prefix="spanmatch-consumer-") as temporary:
        work = Path(temporary)
        review = work / "review"
        if args.registry:
            home = work / "registry"
            home.mkdir()
            env = dict(os.environ, MOON_HOME=str(home))
        else:
            env = os.environ.copy()
            unpack(work / "lib")

        def moon(cwd, *arguments):
            return run(cwd, "moon", *arguments, env=env)

        moon(work, "new", "--user", "example", "--name", "review", "review")
        if args.registry:
            moon(review, "add", COORDINATE)
            assert COORDINATE in (review / "moon.mod").read_text(encoding="utf-8")
        else:
            with (review / "moon.mod").open("a", encoding="utf-8") as module:
                module.write(f'\nimport {{ "{COORDINATE}", }}\n')
            moon(work, "work", "init", "lib", "review")
            assert moon(work / "lib", "run", "examples/quickstart") == quick

        command = review / "cmd" / "main"
        (command / "moon.pkg").write_text(pkg, encoding="utf-8")
        (command / "main.mbt").write_text(program, encoding="utf-8")
        # Keep the README function private to a test, just as a caller might.
        (command / "offsets_wbtest.mbt").write_text(
            "///|\n" + offsets + '\n///|\ntest "mixed" { assert_eq(example(), 1.0) }\n',
            encoding="utf-8",
        )
        # Exercise the new APIs from a separate module, through the public interface.
        (command / "review_wbtest.mbt").write_text(
            """///|
test "exported adapters and threshold curve" {
  let gold =
    #|{"text":"广州","label":[[0,2,"LOC"]]}
  let predicted =
    #|{"text":"广州","label":[[0,1,"LOC"]]}
  let documents = @spanmatch.parse_doccano(gold,predicted)
  let points = @spanmatch.threshold_curve(documents)
  assert_eq(points.map(p => p.threshold_bps),[0,5001])
  assert_eq(points[0].counts.tp,1L)
  let task =
    #|{"data":{"text":"广州"},"annotations":[{"result":[]}],"predictions":[{"result":[]}]}
  assert_eq(@spanmatch.parse_label_studio(task)[0].size,2)
  let pairs =
    #|{"id":"d","size":20,"gold":[],"a":[],"b":[]}
  assert_eq(@spanmatch.parse_samples(pairs)[0].id,"d")
  assert_eq(@spanmatch.comparison_curve(@spanmatch.parse_samples(pairs)).length(),1)
}
""",
            encoding="utf-8",
        )
        moon(review, "check", "--target", "all", "--deny-warn")
        for target in ("wasm-gc", "wasm", "js", "native"):
            assert moon(review, "run", "cmd/main", "--target", target) == "[7, 9)"
            print(f"Consumer {target} located [7, 9).")
        moon(review, "test", "cmd/main", "--target", "all", "--deny-warn")
        if args.registry:
            observed = run(work, "moonx", f"{MODULE}/examples/quickstart@{VERSION}", env=env)
            assert observed == quick, observed
            print("Registry quickstart output matches README.")
        print("README installation and UTF-8/UTF-16 examples passed.")
        print(
            "English and Chinese snippets, export adapters, paired inputs and exact curve passed."
        )


if __name__ == "__main__":
    main()
