export function bindResponsiveLanguageSwitch({
  switcher,
  headerActions,
  mobileNav,
  windowRef
} = {}) {
  if (!switcher || !headerActions || !mobileNav || !windowRef) {
    return () => {};
  }

  let mediaQuery = null;
  try {
    if (typeof windowRef.matchMedia === "function") {
      mediaQuery = windowRef.matchMedia("(max-width: 760px)");
    }
  } catch {
    mediaQuery = null;
  }

  const place = () => {
    const isMobile = mediaQuery
      ? Boolean(mediaQuery.matches)
      : Number(windowRef.innerWidth) <= 760;

    if (isMobile) {
      if (switcher.parentElement === mobileNav) return;
      const settingsLink = mobileNav.querySelector?.('a[href*="#workspace-settings"]');
      if (settingsLink?.parentElement === mobileNav) {
        mobileNav.insertBefore(switcher, settingsLink);
      } else {
        mobileNav.append(switcher);
      }
      return;
    }

    if (switcher.parentElement !== headerActions) {
      headerActions.insertBefore(switcher, headerActions.firstChild || null);
    }
  };

  place();

  const onChange = () => place();
  let listenerMode = "none";
  if (mediaQuery?.addEventListener) {
    mediaQuery.addEventListener("change", onChange);
    listenerMode = "media";
  } else if (mediaQuery?.addListener) {
    mediaQuery.addListener(onChange);
    listenerMode = "legacy-media";
  } else if (windowRef.addEventListener) {
    windowRef.addEventListener("resize", onChange, { passive: true });
    listenerMode = "resize";
  }

  return () => {
    if (listenerMode === "media") mediaQuery.removeEventListener?.("change", onChange);
    if (listenerMode === "legacy-media") mediaQuery.removeListener?.(onChange);
    if (listenerMode === "resize") windowRef.removeEventListener?.("resize", onChange);
  };
}
