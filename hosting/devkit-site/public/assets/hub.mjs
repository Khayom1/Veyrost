// Enhancement only. All instructions and commands are static HTML.
const status = document.getElementById("copy-status");
for (const button of document.querySelectorAll("button[data-copy]")) {
  const code = document.getElementById("command-" + button.dataset.copy);
  const pre = code?.closest("pre");
  if (!status || !code || !pre) continue;
  button.hidden = false;
  let busy = false;
  button.addEventListener("click", async () => {
    if (busy) return;
    busy = true;
    button.setAttribute("aria-busy", "true");
    status.textContent = "";
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(code.textContent);
      status.textContent = document.body.dataset.copied;
    } catch {
      pre.focus();
      let selected = false;
      try {
        const selection = window.getSelection();
        if (selection) {
          const range = document.createRange();
          range.selectNodeContents(code);
          selection.removeAllRanges();
          selection.addRange(range);
          selected = selection.toString() === code.textContent;
        }
      } catch {
        // The readable command remains available even without a selection API.
      }
      status.textContent = selected
        ? document.body.dataset.copyFallback
        : document.body.dataset.copyManual;
    } finally {
      busy = false;
      button.removeAttribute("aria-busy");
    }
  });
}
