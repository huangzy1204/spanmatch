"""Verify offline navigation, imports and printable reports for every mode."""

import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright
from browser_env import launch, local_page

root = Path(__file__).resolve().parents[1]
url = (Path(sys.argv[1]) if len(sys.argv) > 1 else root / "demo/index.html").resolve().as_uri()


def run(browser, width, folder):
    errors = []
    p = local_page(browser, width, 930, errors)
    p.goto(url + "#study", wait_until="networkidle")

    def el(name):
        return p.locator("#" + name)

    def switch(name):
        button = p.locator('[data-mode="' + name + '"]')
        if not button.is_visible():
            el("menuToggle").click()
        button.click()
        assert el(name).is_visible()
        assert p.locator('#modes button[aria-pressed="true"]').count() == 1

    def download():
        with p.expect_download() as dl:
            el("save").click()
        return json.loads(dl.value.path().read_text(encoding="utf-8"))

    def report(tag, includes, excludes):
        assert not el("saveHtml").is_disabled() and not errors, (tag, errors)
        with p.expect_download() as dl:
            el("saveHtml").click()
        assert dl.value.suggested_filename == "spanmatch-" + tag + "-report.html"
        target = folder / dl.value.suggested_filename
        dl.value.save_as(target)
        page = local_page(browser, width, 920, errors)
        page.goto(target.as_uri(), wait_until="load")
        visible = page.locator("body").inner_text()
        for word in includes:
            assert word in visible, (word, visible[:220])
        for word in excludes:
            assert word not in target.read_text(encoding="utf-8"), word
        assert page.locator("script, img, iframe, object, form").count() == 0
        assert page.locator("table").count() > 0
        assert page.evaluate("document.body.scrollWidth") <= width, (tag, width)
        assert p.evaluate("document.body.scrollWidth") <= width and not errors, (tag, errors)
        page.close()
        print(width, tag, "report verified")

    assert el("study").is_visible() and el("sampleIndex").input_value() == "4"
    data = download()
    assert data["sample"]["id"] == "C05" and data["benchmark"]["sentences"] == 500
    assert len(data["benchmark"]["equal_f1_changed_hits"]) == 24
    assert data["review"]["gained"] == [5, 6] and data["review"]["lost"] == [7, 8]
    assert "长江大桥" in el("tokens").inner_text() and "南入口" in el("tokens").inner_text()
    el("nextExample").click()
    assert download()["sample"]["id"] == "C06"
    el("studyFilter").select_option("hidden")
    assert el("sampleIndex").input_value() == "4" and el("nextExample").is_disabled()
    report("study", ["500 句", "PKUSEG", "C05", "南入口"], [])
    p.locator("#benchmark .sensitivity summary").click()
    assert p.locator("#benchmark .thresholdOptions button").count() == 21
    p.locator("#benchmark .thresholdOptions button").first.click()
    assert "阈值 0%" in p.locator("#benchmark .pairLegend").inner_text()
    p.locator("#benchmark .sensitivity summary").click()
    el("showTied").click()
    assert len(download()["sentences"]) == 500 and el("sampleIndex").is_hidden()
    assert "test-s5" in el("popDetail").inner_text()
    assert p.locator("#scatter circle:not(.focusDot)").count() == 24
    assert p.locator("#scoreTable button").count() == 8
    el("popPages").get_by_text("下一页").click()
    assert "9–16" in el("popPages").inner_text()
    el("popFilter").select_option("loss")
    assert p.locator("#scatter circle:not(.focusDot)").count() == 176
    el("popOrder").select_option("lost")
    el("popFind").fill("absent")
    assert p.locator("#scoreTable button").count() == 0 and not el("popDetail").inner_text()
    el("studyAll").click()
    assert p.locator("#scatter circle:not(.focusDot)").count() == 500
    el("popFind").fill("test-s321")
    assert "test-s321" in el("popDetail").inner_text()
    report("study", ["test-s1", "test-s500", "PKUSEG"], ["南入口"])
    el("studySamples").click()
    el("reviewReal").click()
    assert el("compare").is_visible() and len(download()["report"]["documents"]) == 24
    assert download()["names"] == ["Jieba", "PKUSEG"]
    assert [v["threshold_bps"] for v in download()["curve"]] == [0, 5001, 6667]
    p.locator("#compare .sensitivity summary").click()
    p.locator("#compare .thresholdOptions button").nth(1).click()
    assert el("cut").input_value() == "50.01" and download()["report"]["threshold_bps"] == 5001
    assert p.locator("#compare .pairPlot svg").is_visible()
    el("cut").fill("100")
    el("compareRun").click()
    el("reverse").click()
    assert download()["names"] == ["PKUSEG", "Jieba"]
    el("reverse").click()
    p.get_by_label("筛选对比结果").select_option("4")
    assert "C05" in p.locator(".pairsection").inner_text()
    report("compare", ["C05", "C24", "PKUSEG", "不同阈值"], ["南入口"])
    el("useCustom").click()
    el("pairs").fill(json.dumps(dict(id="<img src=x>", gold=[], a=[], b=[], size=3)))
    el("compareRun").click()
    report("compare", ["<img src=x>"], ["<img src=x>"])

    switch("imports")
    result = download()
    assert result["report"]["micro"]["tp"] == 3 and "广州" not in str(result)
    assert result["spans"][0]["id"] == "note-a"
    p.get_by_label("只看错例").check()
    assert p.locator(".importItem").count() == 1
    p.locator(".importItem summary").first.click()
    p.locator(".importItem .ranges").filter(has_text="漏报").first.wait_for()
    report("imports", ["note-a", "note-b", "LOC"], ["广州", "汕头"])
    el("sourceType").select_option("label_studio")
    assert el("saveHtml").is_disabled()
    el("importsRun").click()
    assert download()["report"]["micro"]["tp"] == 1
    el("importCut").fill("50")
    el("importsRun").click()
    assert download()["report"]["micro"]["tp"] == 2
    el("leftFileText").fill('[{"data":{"text":"x"},"annotations":[],"predictions":[]}]')
    el("importsRun").click()
    assert "恰好一组" in el("importsError").inner_text()
    assert el("saveHtml").is_disabled() and el("save").is_disabled()
    el("sourceType").select_option("doccano")
    el("leftFile").set_input_files(str(root / "example/doccano-gold.jsonl"))
    el("importsError").filter(has_text="已载入").wait_for()
    el("rightFileText").fill(el("rightFileText").input_value().replace("汕头", "珠海"))
    el("importsRun").click()
    assert "原文不同" in el("importsError").inner_text() and el("save").is_disabled()
    el("rightFile").set_input_files(str(root / "example/doccano-predicted.jsonl"))
    el("importsError").filter(has_text="已载入").wait_for()
    el("importsRun").click()
    assert download()["report"]["micro"]["tp"] == 4
    el("sourceUnit").select_option("Utf16")
    el("importsRun").click()
    assert "截断" in el("importsError").inner_text() and not el("importsOutput").inner_text()

    for tag, inc, exc in [
        ("spans", ["40.01%", "55.56%", "地点"], ["广州", "图书馆"]),
        ("evidence", ["重复引用", "多处同文"], ["北门", "周一记录"]),
        ("redaction", ["误遮", "[12, 15)"], []),
        ("tags", ["LOC", "PER", "line-1"], ["林", "广州"]),
    ]:
        switch(tag)
        report(tag, inc, exc)
    el("tips").click()
    assert el("help").is_visible()
    el("licenses").click()
    assert el("license").is_visible() and "Apache License" in el("license").inner_text()
    p.keyboard.press("Escape")
    p.keyboard.press("Escape")
    assert not errors and not el("help").is_visible(), errors
    p.close()


with TemporaryDirectory() as directory, sync_playwright() as browser_api:
    chrome = launch(browser_api)
    for w in [1320, 390, 320]:
        run(chrome, w, Path(directory))
    chrome.close()
