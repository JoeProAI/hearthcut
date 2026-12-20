"""Run against a local Studio build with Python Playwright and Chromium installed.

Start Next locally first. The browser uses synthetic account responses only.
"""
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as runner:
    browser = runner.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    page = browser.new_page(viewport={"width": 360, "height": 650}, has_touch=True, is_mobile=True)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    owner = True
    page.route("**/api/session", lambda route: route.fulfill(json={
        "signedIn": True, "owner": owner, "enabled": True,
    }))
    page.route("**/api/credits", lambda route: route.fulfill(json={
        "owner": owner, "starterCredits": 10, "credits": 0, "entitlements": {},
        "ledger": [{"id": "1", "note": "Free Launch Crew", "credits": 10}],
    }))
    page.goto("http://127.0.0.1:" + os.getenv("PORT", "3000") + "/?editor=1")
    page.set_default_timeout(10000)
    page.wait_for_selector('button.quota:has-text("Owner access")')
    trigger = page.get_by_test_id("credits-pill")
    dialog = page.get_by_role("dialog", name="Credits and packs")
    close = dialog.get_by_role("button", name="Close credits")
    back = dialog.get_by_role("button", name="Back to editor")
    details = dialog.get_by_role("region", name="Credit details")
    for width, height, action in [
        (360, 650, "close"), (390, 844, "back"), (320, 540, "outside"),
        (740, 338, "escape"), (1280, 800, "space"),
    ]:
        page.set_viewport_size({"width": width, "height": height})
        trigger.tap()
        dialog.get_by_text("Advanced render settings").tap()
        details.evaluate("element => element.scrollTop = element.scrollHeight")
        for button in (close, back):
            box = button.bounding_box()
            assert box and box["y"] >= 0 and box["y"] + box["height"] <= height
            assert box["width"] >= 44 and box["height"] >= 44
        assert details.evaluate("element => element.scrollWidth <= element.clientWidth + 1")
        if action == "close":
            close.tap()
        elif action == "back":
            back.tap()
        elif action == "outside":
            page.touchscreen.tap(4, 100)
        elif action == "escape":
            page.keyboard.press("Escape")
        else:
            close.focus()
            page.keyboard.press("Space")
        dialog.wait_for(state="hidden")
        assert page.evaluate("document.documentElement.style.overflow !== 'hidden'")
        print(width, height, action, "passed", flush=True)
    owner = False
    page.set_viewport_size({"width": 360, "height": 650})
    page.reload()
    page.wait_for_selector('button.quota:has-text("10 crew")')
    trigger.tap()
    dialog.get_by_text("What starter credits cover").wait_for()
    back.tap()
    dialog.wait_for(state="hidden")
    assert not errors, errors
    browser.close()
