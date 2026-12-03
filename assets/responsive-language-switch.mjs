export function bindResponsiveLanguageSwitch({
  switcher,
  headerActions,
  mobileNav,
  windowRef
} = {}) {
  if (!switcher || !headerActions) return () => {};

  // Keep the language selector in the always-visible header at every width.
  // Moving it into the collapsed mobile navigation hides it behind display:none.
  const keepInHeader = () => {
    if (switcher.parentElement !== headerActions) {
      headerActions.insertBefore(switcher, headerActions.firstChild || null);
    }
  };

  keepInHeader();
  const observer = typeof MutationObserver !== "undefined"
    ? new MutationObserver(keepInHeader)
    : null;
  observer?.observe(headerActions, { childList: true });

  return () => observer?.disconnect();
}
