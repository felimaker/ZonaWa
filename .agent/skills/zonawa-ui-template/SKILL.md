---
name: zonawa-ui-template
description: "Canonical UI Design System and Component Template for ZonaWa based on ui-ux-pro-max-skill. Use when designing, building, or modifying any user interface components, pages, or features in the ZonaWa platform."
---

# ZonaWa — Unified Dashboard Design System (UI/UX Pro Max)

## 1. Source of Truth
The canonical design tokens, palette, typography, and pre-delivery checklist live in `.agent/architecture/ui-design-master.md` (generated with `ui-ux-pro-max-skill`) and are implemented globally in `src/styles/index.css`.

## 2. Core Tokens & Typography
- **Display / Headings Font:** `'Space Grotesk', sans-serif` (títulos, marca, encabezados)
- **UI / Body Font:** `'Plus Jakarta Sans', sans-serif` (navegación, formularios, textos)
- **Data / Monospace Font:** `'JetBrains Mono', monospace` (números, teléfonos, tokens, API keys, métricas tabulares)
- **Background:** `#0F172A` (`--bg-main`)
- **Surface / Card:** `#1B2336` / `rgba(27, 35, 54, 0.88)` (`--bg-card`)
- **Primary / Status Accent:** `#22C55E` (`--primary`)
- **Secondary Accent:** `#38BDF8` (`--accent`)
- **Text:** `#F8FAFC` (`--text-1`), `#94A3B8` (`--text-2`), `#64748B` (`--text-3`)

## 3. Strict UI/UX Rules
1. **No emojis as UI icons:** Always use `lucide-react` SVG icons.
2. **Responsive Dashboard Shell:** Desktop uses a collapsible sticky sidebar; `< 900px` uses a top bar with hamburger drawer (`Layout.jsx`). No horizontal overflow on `375px`, `768px`, `1024px`, or `1440px`.
3. **Accessibility:** Visible `:focus-visible` outlines, 4.5:1+ dark-mode contrast, `cursor: pointer` on interactive controls, and `prefers-reduced-motion` support.
4. **No raw unstyled utility classes:** Use classes defined in `src/styles/index.css`.
