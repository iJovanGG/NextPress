"use client";

import {
  createContext,
  useContext,
  useLayoutEffect,
  useState,
  type ReactNode,
} from "react";
import { cpanelThemeClass } from "./cpanelThemeClass";
import { writeCpanelThemeCookie, type CpanelTheme } from "./cpanelThemeCookie";

interface ThemeState {
  theme: CpanelTheme | undefined;
  setTheme: (theme: CpanelTheme) => void;
}

const ThemeContext = createContext<ThemeState | undefined>(undefined);

export function useCpanelTheme(): ThemeState {
  const state = useContext(ThemeContext);
  if (!state) throw new Error("[nextpress] useCpanelTheme outside a CpanelThemeProvider");
  return state;
}

// The light/dark choice and its cookie. The cpanel and the bar on a live page
// each apply it to their own box.
export function CpanelThemeProvider({
  initialTheme,
  children,
}: {
  initialTheme: CpanelTheme | undefined;
  children: ReactNode;
}) {
  const [theme, setThemeState] = useState(initialTheme);

  const setTheme = (next: CpanelTheme) => {
    writeCpanelThemeCookie(next);
    setThemeState(next);
  };

  return <ThemeContext.Provider value={{ theme, setTheme }}>{children}</ThemeContext.Provider>;
}

export function CpanelRoot({
  initialTheme,
  portalClassName,
  className,
  children,
}: {
  initialTheme: CpanelTheme | undefined;
  // Classes portals need too, such as the body font.
  portalClassName: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <CpanelThemeProvider initialTheme={initialTheme}>
      <CpanelBox portalClassName={portalClassName} className={className}>
        {children}
      </CpanelBox>
    </CpanelThemeProvider>
  );
}

// The cpanel's outer box. Its classes, with the theme class, are copied to <html>
// as well, because modals portal into document.body, outside this box.
function CpanelBox({
  portalClassName,
  className,
  children,
}: {
  portalClassName: string;
  className: string;
  children: ReactNode;
}) {
  const { theme } = useCpanelTheme();
  const themeClass = cpanelThemeClass(theme) ?? "";

  // The site's color mode class on the body would reach into the builder canvas, which sets its own.
  useLayoutEffect(() => {
    const { classList } = document.body;
    const siteModes = ["dark", "light"].filter((mode) => classList.contains(mode));
    classList.remove(...siteModes);
    return () => classList.add(...siteModes);
  }, []);

  useLayoutEffect(() => {
    const classes = [portalClassName, themeClass].join(" ").split(" ").filter(Boolean);
    const html = document.documentElement;
    html.classList.add(...classes);
    return () => html.classList.remove(...classes);
  }, [portalClassName, themeClass]);

  return <div className={`${themeClass} ${portalClassName} ${className}`}>{children}</div>;
}
