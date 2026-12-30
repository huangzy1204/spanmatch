"""Optional offline UI smoke test. Build demo/index.html and install Playwright first."""

import json
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_env import launch, local_page

root = Path(__file__).resolve().parents[1]
url = (Path(sys.argv[1]) if len(sys.argv) > 1 else root / "demo/index.html").absolute().as_uri()
with sync_playwright() as pw:
    b = launch(pw)
    for key, w, h in [
        ("main", 1260, 900),
        ("mid", 800, 900),
        ("mini", 320, 840),
        ("mobile", 390, 844),
    ]:
        errs = []
        p = local_page(b, w, h, errs)
        p.goto(url, wait_until="networkidle")

        def by_id(name):
            return p.locator("#" + name)

        def mode(n):
            btn = p.locator("[data-mode=" + n + "]")
            if not btn.is_visible():
                by_id("menuToggle").click()
            btn.click()

        def export():
            with p.expect_download() as file:
                by_id("save").click()
            return json.loads(file.value.path().read_text())

        def check(n):
            print(key, n, p.evaluate("document.body.scrollWidth"))
            assert not errs and p.evaluate("document.body.scrollWidth") <= w

        assert not errs, errs
        check("spans")
        assert by_id("offline").is_hidden()
        assert by_id("tp").inner_text() == "2" and export()["threshold_bps"] == 4000
        by_id("threshold").fill("41")
        assert by_id("tp").inner_text() == "1" and export()["report"]["micro"]["fn"] == 1
        p.locator("#curve .breakpoints button").first.click()
        assert export()["threshold_bps"] == 4001 and by_id("tp").inner_text() == "1"
        by_id("pct").fill("40")
        by_id("pct").press("Enter")
        assert by_id("tp").inner_text() == "2" and by_id("threshold").input_value() == "40"
        p.locator("#result .rec").first.press("Enter")
        assert p.locator("#ruler .pill.active").count() == 2
        p.locator('[data-case="1"]').click()
        assert by_id("fp").inner_text() == "1"
        p.locator('[data-case="2"]').click()
        assert by_id("fn").inner_text() == "1"
        by_id("edit").click()
        by_id("source").fill("甲🙂乙")
        by_id("gold").fill("1 4 图形")
        by_id("pred").fill("1 2 图形")
        p.locator("#form button[type=submit]").click()
        assert "无效" in by_id("err").inner_text()
        by_id("gold").fill("1 2 图形")
        p.locator("#form button[type=submit]").click()
        assert export()["report"]["micro"]["f1"] == 1
        by_id("edit").click()
        by_id("clearBoth").click()
        by_id("spanLabel").fill("词")
        by_id("source").evaluate("el=>{el.focus();el.setSelectionRange(2,3)}")
        by_id("addReference").click()
        assert by_id("gold").input_value() == "" and "完整" in by_id("err").inner_text()
        by_id("source").evaluate("el=>{el.focus();el.setSelectionRange(1,4)}")
        by_id("addReference").click()
        by_id("addPrediction").click()
        assert by_id("gold").input_value() == by_id("pred").input_value() == "1 3 词"
        p.locator("#form button[type=submit]").click()
        assert export()["report"]["micro"]["tp"] == 1
        by_id("reset").click()
        mode("evidence")
        check("evi")
        j = export()
        assert j["report"]["counts"]["tp"] == 2 and j["report"]["counts"]["fp"] == 3
        assert "北门" not in str(j)
        by_id("evidenceOutput").locator("button").nth(1).click()
        assert (
            by_id("article").evaluate("e=>e.value.slice(e.selectionStart,e.selectionEnd)")
            == "北门关闭"
        )
        by_id("articleFile").set_input_files(
            {
                "name": "demo.txt",
                "mimeType": "text/plain",
                "buffer": ("甲" * 100000 + "🙂南风").encode(),
            }
        )
        by_id("evidenceError").filter(has_text="原文已载入").wait_for()
        assert by_id("save").is_disabled()
        by_id("article").evaluate("e=>{e.focus();e.setSelectionRange(100000,100004)}")
        by_id("makeGold").click()
        assert by_id("targets").input_value() == "100000 100003"
        by_id("quotes").fill("🙂南风")
        by_id("evidenceRun").click()
        assert export()["report"]["counts"]["f1"] == 1
        by_id("evidenceOutput").locator("button").first.click()
        assert (
            by_id("article").evaluate("e=>e.value.slice(e.selectionStart,e.selectionEnd)")
            == "🙂南风"
        )
        by_id("quotes").fill("<img src=x onerror=alert(1)>")
        by_id("evidenceRun").click()
        assert p.locator("#evidenceOutput img").count() == 0
        by_id("reset").click()
        mode("redaction")
        check("mask")
        r = export()["report"]
        assert r["missed"] == [{"start": 12, "stop": 15}, {"start": 46, "stop": 49}]
        assert r["counts"]["fn"] == 6 and r["counts"]["fp"] == 4
        p.locator(".gapgroup button").first.click()
        assert "[9, 18)" in by_id("redactionOutput").inner_text()
        p.get_by_text("显示全长", exact=True).click()
        by_id("domain").fill("2147483647")
        by_id("should").fill("1 2147483647")
        by_id("did").fill("1 2147483646")
        by_id("redactionRun").click()
        assert export()["report"]["counts"]["fn"] == 1
        assert ">99.9%" in by_id("redactionOutput").inner_text()
        by_id("domain").fill("3")
        by_id("redactionRun").click()
        assert "无效" in by_id("redactionError").inner_text() and by_id("save").is_disabled()
        by_id("domain").fill("0")
        by_id("should").fill("")
        by_id("did").fill("")
        by_id("redactionRun").click()
        assert export()["report"]["counts"]["fn"] == 0
        by_id("reset").click()
        mode("compare")
        check("pair")
        d = export()
        assert (
            d["report"]["improved"] == 3
            and d["report"]["regressed"] == 1
            and d["report"]["unchanged"] == 2
            and d["interval"]["draws"] == 1000
        )
        p.get_by_label("排序", exact=True).select_option("1")
        assert "样本02" in p.locator(".pairsection").first.inner_text()
        p.get_by_label("查找文档 ID", exact=True).filter(visible=True).fill("样本05")
        assert (
            "样本05" in p.locator(".pairsection").first.inner_text()
            and p.locator(".pairsection").count() == 1
        )
        p.get_by_label("查找文档 ID", exact=True).filter(visible=True).fill("")
        p.get_by_label("筛选对比结果").select_option("4")
        s = p.locator("#compareOutput .pairsection")
        assert s.count() == 1 and "样本03" in s.first.inner_text()
        p.locator("details.drill summary").first.click()
        p.locator(".ranges").filter(has_text="机构").wait_for()
        by_id("reverse").click()
        swapped = export()
        assert d["report"]["micro"]["delta_f1"] == -swapped["report"]["micro"]["delta_f1"]
        by_id("cut").fill("75")
        by_id("compareRun").click()
        assert export()["report"]["improved"] == 0
        obj = {"id": "<img src=x>", "size": 3, "gold": [], "a": [], "b": []}
        if not by_id("pairs").is_visible():
            p.locator("#pairEditor summary").click()
        by_id("pairs").fill(json.dumps(obj))
        by_id("compareRun").click()
        assert "一个样本" in by_id("compareOutput").inner_text()
        assert p.locator("#compareOutput img").count() == 0 and "interval" not in export()
        by_id("pairs").fill(json.dumps([obj, obj]))
        by_id("compareRun").click()
        assert "DuplicateId" in by_id("compareError").inner_text() and by_id("save").is_disabled()
        by_id("pairFile").set_input_files(
            {
                "name": "example.json",
                "mimeType": "application/json",
                "buffer": json.dumps([dict(obj, id=str(i)) for i in range(21)]).encode(),
            }
        )
        by_id("compareError").filter(has_text="重新计算").wait_for()
        by_id("compareRun").click()
        assert s.count() == 20
        p.get_by_text("下一页", exact=True).click()
        assert s.count() == 1 and "20" in s.first.inner_text()
        by_id("reset").click()

        by_id("useCustom").click()
        assert by_id("save").is_disabled() and by_id("pairs").is_visible()
        # Never let the first JSON parser silently discard a duplicate property.
        bad = '{"id":"d","size":1,"gold":[],"a":[],"b":[],"b":[]}'
        clean = '{"id":"m","size":1,"gold":[],"a":[],"b":[]}'
        for payload, n in [
            (bad, 1),
            ('{"samples":[\n' + bad + "]}", 2),
            ("\n" + clean + "\n\n" + bad, 4),
            ("[" + bad.replace('"b":[],"b"', r'"b":[],"\u0062"') + "]", 1),
            (clean.replace('"a":[]', '"a":[{"start":0,"start":0,"stop":1,"label":"X"}]'), 1),
        ]:
            by_id("pairs").fill(payload)
            by_id("compareRun").click()
            assert (
                "重复" in by_id("compareError").inner_text()
                and ("第 " + str(n) + " 行") in by_id("compareError").inner_text()
            )
            assert by_id("save").is_disabled() and not by_id("compareOutput").inner_text()
            by_id("reverse").click()
            assert by_id("pairs").input_value() == payload and by_id("save").is_disabled()

        # Reordering identical predictions must leave the "hidden changes" filter empty.
        def rng(a, b):
            return dict(start=a, stop=b, label="L")

        row = dict(
            id="same", size=3, gold=[rng(1, 2), rng(0, 1), rng(2, 3)], a=[rng(0, 2), rng(1, 3)]
        )
        row["b"] = row["a"][::-1]
        by_id("pairs").fill(json.dumps(dict(samples=[row])))
        by_id("cut").fill("50")
        by_id("compareRun").click()
        proof = export()["report"]["documents"][0]
        assert proof["gained"] == proof["lost"] == [] and proof["change"]["a"]["f1"] == 0.8
        by_id("reset").click()
        mode("tags")
        check("entities")
        for scheme in ["BIO", "BIOES", "BILOU"]:
            by_id("scheme").select_option(scheme)
            by_id("tagExample").click()
            d = export()
            assert d["report"]["micro"]["f1"] == 0.5 and "林" not in str(d)
            assert d["spans"][0]["gold"][1] == dict(start=3, stop=5, label="LOC")
            by_id("tagCut").fill("50")
            assert by_id("save").is_disabled()
            by_id("tagsRun").click()
            assert export()["report"]["micro"]["f1"] == 1
            by_id("tagsOutput").locator("button").nth(2).click()
            assert (
                by_id("columns")
                .evaluate("e=>e.value.slice(e.selectionStart,e.selectionEnd)")
                .endswith("O")
            )
            assert (
                by_id("columns")
                .evaluate("e=>e.value.slice(e.selectionStart,e.selectionEnd)")
                .startswith("广 ")
            )
        by_id("columns").fill("O O\n\n某 O I-X")
        by_id("tagsRun").click()
        assert "第 3 行" in by_id("tagsError").inner_text() and by_id("save").is_disabled()
        by_id("scheme").select_option("BIO")
        by_id("tagFile").set_input_files(
            {
                "name": "test.conll",
                "mimeType": "text/plain",
                "buffer": ("词 B-ORG B-ORG\n\n" * 21).encode(),
            }
        )
        by_id("tagsError").filter(has_text="已载入标注").wait_for()
        by_id("tagsRun").click()
        assert export()["report"]["micro"]["tp"] == 21
        by_id("tagsOutput").get_by_text("下一页", exact=True).click()
        assert "41 行" in by_id("tagsOutput").inner_text()
        by_id("columns").fill("O O")
        by_id("tagsRun").click()
        assert "没有标出实体" in by_id("tagsOutput").inner_text()
        by_id("reset").click()
        mode("spans")
        assert by_id("tp").inner_text() == "2" and not errs
        p.close()
    b.close()
