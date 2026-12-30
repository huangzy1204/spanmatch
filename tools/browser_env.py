"""Test the actual offline artifacts, rejecting any external resource fetch."""

import os
import re


def launch(playwright):
    engine = os.environ.get("SPANMATCH_ENGINE", "chromium")
    if engine not in {"chromium", "webkit", "firefox"}:
        raise ValueError("Expected chromium, webkit or firefox")
    return getattr(playwright, engine).launch(
        channel=os.environ.get("SPANMATCH_BROWSER"), headless=True
    )


def local_page(browser, width, height, errors):
    # Playwright's WebKit offline switch blocks even file:// navigations.
    # Intercept both HTTP schemes in every engine, including initial load.
    page = browser.new_page(
        viewport={"width": width, "height": height},
        locale="zh-CN",
        offline=browser.browser_type.name != "webkit",
    )

    def deny(route):
        errors.append("Unexpected network request from offline page")
        route.abort()

    page.route(re.compile(r"^https?://"), deny)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on(
        "console", lambda message: errors.append(message.text) if message.type == "error" else None
    )
    page.set_default_timeout(8000)
    return page
