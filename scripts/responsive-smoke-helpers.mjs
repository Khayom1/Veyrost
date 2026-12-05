// Retry only a Chromium context-destruction race when the document remains on the audited route.
export async function evaluateResponsiveLayout(page, route, evaluateLayout) {
  try {
    return await page.evaluate(evaluateLayout);
  } catch (error) {
    if (!/Execution context was destroyed|Cannot find context with specified id/i.test(String(error?.message || ""))) {
      throw error;
    }
    const currentPath = (() => {
      try { return new URL(page.url()).pathname; } catch { return null; }
    })();
    if (currentPath !== route) throw error;
    await page.waitForLoadState("domcontentloaded", { timeout: 5000 });
    const settledPath = (() => {
      try { return new URL(page.url()).pathname; } catch { return null; }
    })();
    if (settledPath !== route) throw error;
    return page.evaluate(evaluateLayout);
  }
}
