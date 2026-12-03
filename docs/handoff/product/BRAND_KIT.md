# FitSync brand kit

Based on the approved [FitSync design language](../../../DESIGN.md) and the [web and Android design guide](DESIGN.md).

## Name and marks

Use **FitSync** in prose and accessibility labels. The approved visual wordmark reads **fitsync** in lowercase beside the link-shaped coaching mark. Use the forest wordmark on light backgrounds and the white wordmark on forest. Preserve the proportions and leave space around the mark. Keep the icon-only mark for compact surfaces such as launchers and favicons.

| Asset | Source |
| --- | --- |
| Web wordmark and link geometry | [Brand.tsx](../../../apps/web/src/components/brand/Brand.tsx) and [web styles](../../../apps/web/src/app/globals.css) |
| Native wordmark and link geometry | [BrandMark.tsx](../../../mobile/src/components/BrandMark.tsx) |
| Outlined wordmark SVGs | [Forest](brand/wordmark-forest.svg) and [white](brand/wordmark-white.svg). Suitable for slides or print without an installed font. |
| Web icon SVG | [icon.svg](../../../apps/web/src/app/icon.svg) |
| Android launcher and adaptive foreground | [icon.png](../../../mobile/assets/images/icon.png) and [adaptive-icon.png](../../../mobile/assets/images/adaptive-icon.png) |
| Android splash | [splash-icon.png](../../../mobile/assets/images/splash-icon.png) and [Expo settings](../../../mobile/app.config.ts) |

## Palette

| Swatch | Hex | Use |
| --- | --- | --- |
| Forest | `#143E38` | Primary identity, wordmark and product text |
| Deep forest | `#102E2A` | Dark marketing fields |
| Jade | `#226C5D` | Actions, active states and data |
| Sun | `#FFD29C` | Warm emphasis or a marketing action on dark forest |
| Canvas | `#F5F8F6` | App and reading background |
| White | `#FFFFFF` | Surface and inverse wordmark |
| Muted surface | `#EAF0EB` | Navigation and quiet structure |
| Secondary text | `#465E53` | Supporting text and labels |

For status, focus, borders and contrast pairs, use the [approved design tokens](../../../DESIGN.md). Use dark text with a sun-filled control, and label status in words.

## Typography

Use Be Vietnam Pro 400, 500, 600 and 700. The web wordmark uses 600. Use the packaged font files with their [SIL Open Font License](../../../apps/web/src/app/fonts/OFL.txt). Font source and provenance are in [SOURCES.md](../../../apps/web/src/app/fonts/SOURCES.md).

## Imagery and voice

Use calm, human coaching scenes on public material and clear records and actions inside the workspace. The approved [coaching image](../../../apps/web/public/images/coaching-afternoon.webp) is AI-generated illustration. Label illustrated people and sample data accordingly. Use short, concrete Vietnamese labels that tell the trainer or learner what to do. Describe measured customer outcomes only when the team has evidence.