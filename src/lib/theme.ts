// Shared by the pre-paint script in layout.tsx and by ThemeToggle, so the two
// can't drift. Keep in step with --background in globals.css.
export const THEME_COLOR = { light: "#ffffff", dark: "#0a0a0a" } as const;
