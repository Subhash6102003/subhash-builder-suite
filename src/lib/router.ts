import { useEffect, useState } from "react";

export type RoutePath = "/" | "/scheduling" | "/quota" | "/gtm" | "/workspace";

const VALID_ROUTES: readonly RoutePath[] = [
  "/",
  "/scheduling",
  "/quota",
  "/gtm",
  "/workspace",
];

function parseHashRoute(): RoutePath {
  const raw = window.location.hash.replace(/^#/, "").split("?")[0] || "/";
  const normalized = raw.startsWith("/") ? raw : `/${raw}`;
  return (VALID_ROUTES as readonly string[]).includes(normalized)
    ? (normalized as RoutePath)
    : "/";
}

export function navigateTo(path: RoutePath): void {
  const next = `#${path}`;
  if (window.location.hash === next) {
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }
  window.location.hash = next;
  window.scrollTo({ top: 0, behavior: "auto" });
}

export function useHashRouter(): {
  path: RoutePath;
  navigate: (to: RoutePath) => void;
} {
  const [path, setPath] = useState<RoutePath>(() => parseHashRoute());

  useEffect(() => {
    const sync = () => {
      setPath(parseHashRoute());
      window.scrollTo({ top: 0, behavior: "auto" });
    };
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    return () => {
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("popstate", sync);
    };
  }, []);

  return { path, navigate: navigateTo };
}
