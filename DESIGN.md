# DESIGN.md — Material Design 3 (+ Expressive) Re-implementation Spec

> A complete, implementation-oriented specification for rebuilding Google's Material Design 3 (M3) and its 2025 extension, **M3 Expressive**, on any platform.
>
> **Status:** Reference spec, December 2026.
> **Scope:** Tokens, color generation, typography, shape, elevation, interaction states, motion, layout, accessibility, and component specs.
> **Convention:** All sizes are in `dp` (on the web, 1dp = 1 CSS px). Values marked **(≈)** are approximate or have changed between spec revisions. Check them against the official spec before you freeze them.

---

## Table of Contents

1. [Design Principles](#1-design-principles)
2. [Token Architecture](#2-token-architecture)
3. [Color System](#3-color-system)
4. [Typography](#4-typography)
5. [Shape](#5-shape)
6. [Elevation](#6-elevation)
7. [Interaction States](#7-interaction-states)
8. [Motion](#8-motion)
9. [Layout & Adaptive Design](#9-layout--adaptive-design)
10. [Iconography](#10-iconography)
11. [Accessibility](#11-accessibility)
12. [Components](#12-components)
13. [Theming API](#13-theming-api)
14. [M3 Expressive Additions](#14-m3-expressive-additions)
15. [Implementation Roadmap & Checklist](#15-implementation-roadmap--checklist)
16. [Reference Implementations](#16-reference-implementations)

---

## 1. Design Principles

| Principle                      | Meaning for implementation                                                                                                                           |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Personal**                   | A theme comes from a single source color (user-chosen or taken from the wallpaper). Every color is derived from it, never hand-picked per component. |
| **Adaptive**                   | Layout reacts to window size classes, not device types. Components change form (for example, nav bar → rail → drawer).                               |
| **Accessible by construction** | Contrast is guaranteed by the color math (HCT tone deltas), not checked afterwards. Touch targets are at least 48dp.                                 |
| **Token-driven**               | Every visual property resolves through a named token. No literal values inside components.                                                           |
| **Expressive (2025+)**         | Shape, motion (springs) and emphasis are used on purpose to show hierarchy and give feedback.                                                        |

Rules you can't break:

- Components **never** reference hex values, pixel radii or durations directly.
- Every container color has a matching `on-*` content color.
- Depth is shown mainly through **surface tone**, not shadow.

---

## 2. Token Architecture

### 2.1 Three tiers

```
Reference (md.ref.*)   raw values         md.ref.palette.primary40 = #6750A4
        │
System (md.sys.*)      semantic roles     md.sys.color.primary → md.ref.palette.primary40   (light)
        │                                 md.sys.color.primary → md.ref.palette.primary80   (dark)
Component (md.comp.*)  per-part bindings  md.comp.filled-button.container.color → md.sys.color.primary
```

- **Theme switching** (light/dark, contrast, dynamic color) only re-points the **system** tier.
- **Component customization** overrides the **component** tier for one component.
- **Brand customization** replaces **reference** palettes or the source color.

### 2.2 Naming

```
md.<tier>.<category>.<role>[.<variant>][.<property>]

md.sys.color.on-primary-container
md.sys.typescale.title-medium.size
md.sys.shape.corner.extra-large
md.sys.motion.easing.emphasized.decelerate
md.sys.state.hover.state-layer-opacity
md.comp.filled-button.pressed.state-layer.color
```

CSS custom property form: replace `.` with `-` and add `--` at the start → `--md-sys-color-on-primary-container`.

### 2.3 Token categories

| Category  | Prefix               | Section |
| --------- | -------------------- | ------- |
| Color     | `md.sys.color.*`     | §3      |
| Typescale | `md.sys.typescale.*` | §4      |
| Shape     | `md.sys.shape.*`     | §5      |
| Elevation | `md.sys.elevation.*` | §6      |
| State     | `md.sys.state.*`     | §7      |
| Motion    | `md.sys.motion.*`    | §8      |

---

## 3. Color System

### 3.1 Color space: HCT

M3 builds all its colors in **HCT** (Hue, Chroma, Tone):

- **Hue** (0–360) and **Chroma** (colorfulness) come from the **CAM16** color appearance model.
- **Tone** (0–100) is **CIE L\*** (perceived lightness). 0 is black and 100 is white.

**Why it matters:** contrast depends only on tone. A tone gap of **≥ 40** gives roughly 3:1 contrast, and a gap of **≥ 50** gives roughly 4.5:1, **for any hue**. This is what makes dynamic theming accessible automatically.

> **Do not write HCT yourself.** Port or depend on `material-color-utilities` (TS / Java / Dart / C++ / Swift / Go ports exist). It handles CAM16 conversion, gamut mapping, quantization, scoring and the scheme definitions.

### 3.2 Generation pipeline

```
Source color ──► Key colors (6) ──► Tonal palettes (6 × ~18 tones) ──► Scheme roles (light / dark × contrast)
     ▲
     └── optional: Image ─► Quantize (Celebi: Wu + WSMeans, 128 colors) ─► Score ─► best source
```

#### Step 1 — Source color

- Picked by the user, set as the brand color, or extracted from an image (wallpaper, album art).
- Scoring prefers colors that are common in the image **and** have enough chroma (filters out chroma < 5). It also spreads results across different hues.

#### Step 2 — Key colors (default "Tonal Spot" variant)

| Key color       | Hue              | Chroma                                      |
| --------------- | ---------------- | ------------------------------------------- |
| Primary         | source hue       | 36 (≈; older versions used max(source, 48)) |
| Secondary       | source hue       | 16                                          |
| Tertiary        | source hue + 60° | 24                                          |
| Neutral         | source hue       | 6 (≈; older: 4)                             |
| Neutral Variant | source hue       | 8                                           |
| Error           | 25               | 84                                          |

#### Step 3 — Tonal palettes

Each key color becomes a palette: **same hue and chroma, different tone**. Standard tone stops:

```
0, 4, 5, 6, 10, 12, 15, 17, 20, 22, 24, 25, 30, 35, 40, 50, 60, 70, 80, 87, 90, 92, 94, 95, 96, 98, 99, 100
```

If the requested chroma can't be shown at a given tone, the palette is gamut-mapped (chroma is reduced while hue and tone stay fixed).

#### Step 4 — Role mapping (Standard contrast)

P = primary, S = secondary, T = tertiary, E = error, N = neutral, NV = neutral variant.

**Accent roles** (secondary, tertiary and error follow the primary pattern with their own palette):

| Role                       | Light                    | Dark |
| -------------------------- | ------------------------ | ---- |
| `primary`                  | P40                      | P80  |
| `on-primary`               | P100                     | P20  |
| `primary-container`        | P90                      | P30  |
| `on-primary-container`     | P10 (≈ P30 in 2025 spec) | P90  |
| `inverse-primary`          | P80                      | P40  |
| `primary-fixed`            | P90                      | P90  |
| `primary-fixed-dim`        | P80                      | P80  |
| `on-primary-fixed`         | P10                      | P10  |
| `on-primary-fixed-variant` | P30                      | P30  |

_Fixed_ roles stay the same in light and dark mode. Use them for elements that must look the same in both.

**Surface & neutral roles:**

| Role                        | Light       | Dark        |
| --------------------------- | ----------- | ----------- |
| `surface`                   | N98         | N6          |
| `surface-dim`               | N87         | N6          |
| `surface-bright`            | N98         | N24         |
| `surface-container-lowest`  | N100        | N4          |
| `surface-container-low`     | N96         | N10         |
| `surface-container`         | N94         | N12         |
| `surface-container-high`    | N92         | N17         |
| `surface-container-highest` | N90         | N22         |
| `on-surface`                | N10         | N90         |
| `on-surface-variant`        | NV30        | NV80        |
| `outline`                   | NV50        | NV60        |
| `outline-variant`           | NV80        | NV30        |
| `inverse-surface`           | N20         | N90         |
| `inverse-on-surface`        | N95         | N20         |
| `surface-tint`              | = `primary` | = `primary` |
| `scrim`                     | N0          | N0          |
| `shadow`                    | N0          | N0          |

`background` / `on-background` are legacy aliases of `surface` / `on-surface`. `surface-variant` is a legacy role; use `surface-container-highest` instead.

### 3.3 Scheme variants

| Variant                       | Character                                                                   |
| ----------------------------- | --------------------------------------------------------------------------- |
| **Tonal Spot** (default)      | Calm, low-to-mid chroma; primary carries most of the color                  |
| **Neutral**                   | Very low chroma throughout                                                  |
| **Vibrant**                   | High-chroma primary; hues of the other key colors rotate                    |
| **Expressive**                | Primary hue rotated away from the source; playful                           |
| **Fidelity**                  | Primary matches the source color closely; container tone follows the source |
| **Content**                   | Like Fidelity, for colors taken from content (e.g. album art)               |
| **Rainbow** / **Fruit Salad** | Strong hue rotation, decorative                                             |
| **Monochrome**                | Chroma 0 (grayscale)                                                        |

### 3.4 Contrast levels

`contrastLevel ∈ [-1, 1]`: −1 reduced, 0 standard, 0.5 medium, 1 high. Each role has a **DynamicColor** definition with a background and contrast curves. Higher contrast moves tones further apart; for example, in light high-contrast mode `primary` goes from P40 toward P20–P25.

### 3.5 Usage rules

| Use                                                                   | Container                       | Content                                          |
| --------------------------------------------------------------------- | ------------------------------- | ------------------------------------------------ |
| Most prominent action (FAB, filled button)                            | `primary` / `primary-container` | `on-primary` / `on-primary-container`            |
| Selected, less prominent (tonal button, selected chip, nav indicator) | `secondary-container`           | `on-secondary-container`                         |
| Contrasting accent (balance, highlight)                               | `tertiary-container`            | `on-tertiary-container`                          |
| Errors                                                                | `error` / `error-container`     | `on-error` / `on-error-container`                |
| Page background                                                       | `surface`                       | `on-surface`                                     |
| Raised regions (cards, sheets, dialogs, nav)                          | `surface-container-*`           | `on-surface` / `on-surface-variant`              |
| Secondary text, icons                                                 | —                               | `on-surface-variant`                             |
| Important borders (text-field outline)                                | —                               | `outline`                                        |
| Decorative dividers, card outlines                                    | —                               | `outline-variant`                                |
| Snackbar, plain tooltip                                               | `inverse-surface`               | `inverse-on-surface` (action: `inverse-primary`) |
| Modal backdrop                                                        | `scrim` @ 32%                   | —                                                |

### 3.6 Custom / extended colors

To add a brand or semantic color (e.g. `success`):

1. Take its HCT hue.
2. Optionally **harmonize** it: rotate its hue up to 15° toward the source primary (`Blend.harmonize`).
3. Build a tonal palette and map `success`, `on-success`, `success-container`, `on-success-container` with the same tones as primary.

### 3.7 Baseline (static) scheme

Default source **#6750A4**. Light: primary `#6750A4`, on-primary `#FFFFFF`, primary-container `#EADDFF`, on-primary-container `#21005D`, secondary `#625B71`, tertiary `#7D5260`, error `#B3261E`, surface `#FEF7FF`, on-surface `#1D1B20`, on-surface-variant `#49454F`, outline `#79747E`, outline-variant `#CAC4D0`.
Dark: primary `#D0BCFF`, on-primary `#381E72`, primary-container `#4F378B`, on-primary-container `#EADDFF`, surface `#141218`, on-surface `#E6E0E9`.

Generate the rest with the library rather than copying hex values.

---

## 4. Typography

### 4.1 Font tokens

```
md.ref.typeface.brand  = "Roboto"      (used for display / headline / title-large)
md.ref.typeface.plain  = "Roboto"      (used for body / label / title-medium,small)
md.ref.typeface.weight-regular = 400
md.ref.typeface.weight-medium  = 500
md.ref.typeface.weight-bold    = 700
```

Expressive brand font: **Google Sans Flex / Roboto Flex** (variable axes: weight, width, optical size, roundness). You can swap in any variable font.

### 4.2 Type scale

| Role              | Font  | Weight | Size | Line height | Tracking |
| ----------------- | ----- | ------ | ---- | ----------- | -------- |
| `display-large`   | brand | 400    | 57   | 64          | −0.25    |
| `display-medium`  | brand | 400    | 45   | 52          | 0        |
| `display-small`   | brand | 400    | 36   | 44          | 0        |
| `headline-large`  | brand | 400    | 32   | 40          | 0        |
| `headline-medium` | brand | 400    | 28   | 36          | 0        |
| `headline-small`  | brand | 400    | 24   | 32          | 0        |
| `title-large`     | brand | 400    | 22   | 28          | 0        |
| `title-medium`    | plain | 500    | 16   | 24          | 0.15     |
| `title-small`     | plain | 500    | 14   | 20          | 0.1      |
| `body-large`      | plain | 400    | 16   | 24          | 0.5      |
| `body-medium`     | plain | 400    | 14   | 20          | 0.25     |
| `body-small`      | plain | 400    | 12   | 16          | 0.4      |
| `label-large`     | plain | 500    | 14   | 20          | 0.1      |
| `label-medium`    | plain | 500    | 12   | 16          | 0.5      |
| `label-small`     | plain | 500    | 11   | 16          | 0.5      |

Tracking is in px (the spec lists sp/px; on the web, convert to `em` by dividing by the font size if you want it to scale).

**Emphasized variants (Expressive):** every role has an `-emphasized` version with a higher weight (usually 400 → 500, 500 → 600/700). Use it for selected states, key numbers and headings that need extra weight.

### 4.3 Role guidance

| Role     | Use for                                                                                  |
| -------- | ---------------------------------------------------------------------------------------- |
| Display  | Short hero text, large numbers. Mostly on large screens.                                 |
| Headline | Page and section headings, dialog titles (`headline-small`).                             |
| Title    | App bar titles (`title-large`), card and list headers (`title-medium`).                  |
| Body     | Long-form text. `body-large` is the default in text fields and lists.                    |
| Label    | Button text (`label-large`), chips, nav labels (`label-medium`), badges (`label-small`). |

---

## 5. Shape

### 5.1 Corner scale

| Token                                         | Radius                                    |
| --------------------------------------------- | ----------------------------------------- |
| `corner.none`                                 | 0                                         |
| `corner.extra-small`                          | 4                                         |
| `corner.extra-small.top`                      | 4 4 0 0                                   |
| `corner.small`                                | 8                                         |
| `corner.medium`                               | 12                                        |
| `corner.large`                                | 16                                        |
| `corner.large.top` / `.start` / `.end`        | 16 on the named edges                     |
| `corner.large-increased` _(Expressive)_       | 20                                        |
| `corner.extra-large`                          | 28                                        |
| `corner.extra-large.top`                      | 28 28 0 0                                 |
| `corner.extra-large-increased` _(Expressive)_ | 32                                        |
| `corner.extra-extra-large` _(Expressive)_     | 48                                        |
| `corner.full`                                 | 50% of the shortest side (pill or circle) |

### 5.2 Default component mapping

| Shape       | Components                                                                                          |
| ----------- | --------------------------------------------------------------------------------------------------- |
| none        | Full-screen dialog, docked nav drawer edges, top app bar                                            |
| extra-small | Menus (M3 baseline), snackbar, plain tooltip, text field (top corners for filled, all for outlined) |
| small       | Chips, rich tooltip (≈)                                                                             |
| medium      | Cards, small FAB (12)                                                                               |
| large       | FAB (16), nav drawer (modal, end corners), side sheet                                               |
| extra-large | Dialogs, bottom sheets (top), large FAB, search view                                                |
| full        | Buttons, icon buttons, badges, nav indicators, switches, sliders, search bar, progress tracks       |

### 5.3 Shape morphing (Expressive)

- Interactive containers can **morph** between shapes on state change. Examples: a round button turns into a rounded square when pressed; a selected icon button goes from round to square.
- 35 decorative shapes (cookie, clover, burst, pill, arch, soft-burst, etc.) are defined as **rounded polygons** (vertex list + per-vertex rounding + smoothing).
- **Implementation:** represent each shape as a closed list of cubic Béziers with the **same number of segments** (normalize by splitting curves), then interpolate the control points. Android: `androidx.graphics.shapes` (`RoundedPolygon`, `Morph`). Web: SVG `path` interpolation (flubber-style resampling) or `clip-path: path()` driven by a spring.
- Drive morphs with **spatial springs** (§8.3).

---

## 6. Elevation

### 6.1 Levels

| Level | dp  | Default surface role        | Shadow?      | Typical use                                                      |
| ----- | --- | --------------------------- | ------------ | ---------------------------------------------------------------- |
| 0     | 0   | `surface`                   | no           | Page, filled/outlined cards, most components at rest             |
| 1     | 1   | `surface-container-low`     | yes (subtle) | Elevated card, elevated button, modal bottom sheet, modal drawer |
| 2     | 3   | `surface-container`         | optional     | Menus, nav bar, scrolled top app bar, hovered elevated button    |
| 3     | 6   | `surface-container-high`    | yes          | FAB (rest), dialogs (tone only), search view                     |
| 4     | 8   | `surface-container-high`    | yes          | FAB hovered                                                      |
| 5     | 12  | `surface-container-highest` | yes          | Dragged items                                                    |

### 6.2 Rules

- **Tone first.** Pick the surface container role to show hierarchy. Add a shadow only when the element truly floats (FAB, menu, dragged item, elevated button or card).
- The old **surface-tint overlay** (primary blended at 5–14% opacity by level) is **deprecated**. Use container roles.
- Elevation changes on interaction: elevated button 1 → 2 on hover, back to 1 on press; FAB 3 → 4 on hover.

### 6.3 Shadow recipe (web)

Two layers: key (umbra) + ambient (penumbra), using the `shadow` color.

```css
--md-sys-elevation-level1:
  0 1px 2px 0 rgb(0 0 0 / 0.3), 0 1px 3px 1px rgb(0 0 0 / 0.15);
--md-sys-elevation-level2:
  0 1px 2px 0 rgb(0 0 0 / 0.3), 0 2px 6px 2px rgb(0 0 0 / 0.15);
--md-sys-elevation-level3:
  0 1px 3px 0 rgb(0 0 0 / 0.3), 0 4px 8px 3px rgb(0 0 0 / 0.15);
--md-sys-elevation-level4:
  0 2px 3px 0 rgb(0 0 0 / 0.3), 0 6px 10px 4px rgb(0 0 0 / 0.15);
--md-sys-elevation-level5:
  0 4px 4px 0 rgb(0 0 0 / 0.3), 0 8px 12px 6px rgb(0 0 0 / 0.15);
```

Animate elevation changes with the **effects** spring, or `standard` easing at 200–280ms.

---

## 7. Interaction States

### 7.1 State layers

A **state layer** is an overlay that fills the component's container shape. Its color is the component's **content color** (e.g. `on-primary` on a filled button, `primary` on a text button, `on-surface-variant` on a standard icon button), drawn at a fixed opacity:

| State   | Token                                      | Opacity              |
| ------- | ------------------------------------------ | -------------------- |
| Hover   | `md.sys.state.hover.state-layer-opacity`   | **8%**               |
| Focus   | `md.sys.state.focus.state-layer-opacity`   | **10%** (older: 12%) |
| Pressed | `md.sys.state.pressed.state-layer-opacity` | **10%** (older: 12%) |
| Dragged | `md.sys.state.dragged.state-layer-opacity` | **16%**              |

States don't stack additively. Show the strongest active state (e.g. pressed over hover).

### 7.2 Ripple

- Press starts a radial ripple at the pointer position (center for keyboard or unknown input).
- Final radius = distance from the touch point to the farthest corner, plus 10dp padding.
- Grows over about 450ms with a standard/decelerate curve. Opacity = pressed opacity. On release it fades out over about 150–375ms.
- Minimum visible press: even a quick tap shows the ripple for a minimum duration (≈ 225ms) so it never flickers.
- Clip the ripple to the container shape.

### 7.3 Focus indicator

- Shown for **keyboard focus only** (`:focus-visible`), not on pointer click.
- 3dp thick ring, color `secondary`, outer offset 2dp, shape follows the container + offset.
- Moves in with a brief grow animation (≈ 600ms emphasized, thickness 3 → 8 → 3) **(≈)**.

### 7.4 Disabled

| Part                     | Value                  |
| ------------------------ | ---------------------- |
| Content (label, icon)    | `on-surface` @ **38%** |
| Container (filled types) | `on-surface` @ **12%** |
| Outline                  | `on-surface` @ **12%** |
| Elevation                | level 0                |
| State layers             | none                   |

Disabled elements stay focusable only when they need to show a tooltip explaining why they're disabled (`aria-disabled` instead of `disabled`).

### 7.5 Selected / activated

- Toggle components (icon buttons, chips, segmented buttons, nav items) switch container and content roles when selected. Selection usually uses `secondary-container` / `on-secondary-container` or `primary`, and icons often switch from outlined to filled (FILL axis 0 → 1).
- Expressive: selected state may also change **shape** (round → square) and **type weight** (emphasized).

---

## 8. Motion

### 8.1 Easing (classic M3)

| Token                          | cubic-bezier            | Use                                                       |
| ------------------------------ | ----------------------- | --------------------------------------------------------- |
| `easing.emphasized`            | path¹                   | Default for most transitions that start and end on screen |
| `easing.emphasized.decelerate` | `(0.05, 0.7, 0.1, 1.0)` | Elements entering                                         |
| `easing.emphasized.accelerate` | `(0.3, 0.0, 0.8, 0.15)` | Elements leaving                                          |
| `easing.standard`              | `(0.2, 0.0, 0.0, 1.0)`  | Small, utility transitions                                |
| `easing.standard.decelerate`   | `(0.0, 0.0, 0.0, 1.0)`  | Small entering                                            |
| `easing.standard.accelerate`   | `(0.3, 0.0, 1.0, 1.0)`  | Small leaving                                             |
| `easing.linear`                | `(0, 0, 1, 1)`          | Color/opacity loops, progress                             |
| `easing.legacy`                | `(0.4, 0.0, 0.2, 1.0)`  | M2 compatibility                                          |

¹ _Emphasized_ is a two-segment path: `M 0,0 C 0.05,0 0.133333,0.06 0.166666,0.4 C 0.208333,0.82 0.25,1 1,1`. On the web, use `linear()` with sampled points or approximate it with `cubic-bezier(0.2, 0, 0, 1)`.

### 8.2 Duration

| Token   | ms  | Token       | ms   |
| ------- | --- | ----------- | ---- |
| short1  | 50  | long1       | 450  |
| short2  | 100 | long2       | 500  |
| short3  | 150 | long3       | 550  |
| short4  | 200 | long4       | 600  |
| medium1 | 250 | extra-long1 | 700  |
| medium2 | 300 | extra-long2 | 800  |
| medium3 | 350 | extra-long3 | 900  |
| medium4 | 400 | extra-long4 | 1000 |

Guidance: small changes (selection, color) use short; expanding/collapsing components use medium; full-screen transitions use long; exits are about 20–30% shorter than entrances.

### 8.3 Motion physics (M3 Expressive)

Expressive replaces most easing/duration pairs with **spring tokens** that you can interrupt. A spring is defined by **damping ratio** (ζ) and **stiffness** (k), with mass = 1.

**Two kinds:**

- **Spatial** springs move position, size, rotation, scale and shape. They **may overshoot** (ζ < 1).
- **Effects** springs change color, opacity and elevation. They are **critically damped** (ζ = 1), so they never overshoot, because overshooting an opacity or color looks broken.

**Two schemes:**

- **Expressive** (default for most products): bouncy spatial springs.
- **Standard**: little or no bounce, for utilitarian products.

**Three speeds:** fast (small components: switches, buttons), default (partial-screen: sheets, cards), slow (full-screen).

| Token                               | Damping ζ | Stiffness k |
| ----------------------------------- | --------- | ----------- |
| `spring.expressive.spatial.fast`    | 0.6       | 800         |
| `spring.expressive.spatial.default` | 0.8       | 380         |
| `spring.expressive.spatial.slow`    | 0.8       | 200         |
| `spring.standard.spatial.fast`      | 0.9       | 1400        |
| `spring.standard.spatial.default`   | 0.9       | 700         |
| `spring.standard.spatial.slow`      | 0.9       | 300         |
| `spring.*.effects.fast`             | 1.0       | 3800        |
| `spring.*.effects.default`          | 1.0       | 1600        |
| `spring.*.effects.slow`             | 1.0       | 800         |

**(≈)** Values come from the Compose `MotionScheme` implementation. Confirm them before you freeze.

**Spring integration (reference):**

```ts
// semi-implicit Euler; run per frame with dt in seconds
const omega = Math.sqrt(stiffness); // mass = 1
const c = 2 * damping * omega;
velocity += (-stiffness * (x - target) - c * velocity) * dt;
x += velocity * dt;
// settle when |x - target| < threshold && |velocity| < vThreshold
```

On the web you can pre-compute a spring into a CSS `linear()` easing + duration for non-interruptible cases. Use a JS integrator when an animation may be redirected mid-flight (drag release, rapid toggles).

### 8.4 Transition patterns

| Pattern                                | When                                                       | Recipe                                                                                                        |
| -------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| **Container transform**                | Element grows into a new view (card → detail, FAB → sheet) | Morph bounds + shape; cross-fade content at 20–40%; emphasized / spatial default                              |
| **Forward / backward (shared axis X)** | Sibling navigation, steppers                               | Outgoing slides −30dp and fades; incoming slides from +30dp                                                   |
| **Lateral / shared axis Y / Z**        | Vertical lists; parent–child (Z scales 0.8 ↔ 1)            | Same idea, different axis                                                                                     |
| **Top-level (fade through)**           | Switching nav destinations                                 | Outgoing fades 0–35%; incoming fades + scales 0.92 → 1 from 35%                                               |
| **Enter / exit (fade)**                | Dialogs, menus, snackbars                                  | Enter: fade + scale 0.8 → 1 (dialogs), or grow from the anchor (menus); exit faster, fade only                |
| **Predictive back**                    | Back gesture                                               | Current view scales to ≈ 90% and follows the finger; on commit, finish the transition; on cancel, spring back |

### 8.5 Reduced motion

Respect `prefers-reduced-motion` / the OS setting: replace spatial movement with cross-fades, turn off overshoot (use the standard scheme or effects springs), and stop looping decoration.

---

## 9. Layout & Adaptive Design

### 9.1 Window size classes (by width)

| Class       | Width (dp) | Typical                         | Panes          | Navigation                 |
| ----------- | ---------- | ------------------------------- | -------------- | -------------------------- |
| Compact     | < 600      | Phone portrait                  | 1              | Navigation bar (3–5 items) |
| Medium      | 600–839    | Foldable, small tablet portrait | 1 (2 possible) | Navigation rail            |
| Expanded    | 840–1199   | Tablet landscape                | 1–2            | Rail or standard drawer    |
| Large       | 1200–1599  | Desktop                         | 2              | Rail / standard drawer     |
| Extra-large | ≥ 1600     | Large desktop                   | 2–3            | Standard drawer            |

Height classes exist too (compact < 480, medium 480–899, expanded ≥ 900). Use them to avoid tall components in landscape phones.

### 9.2 Spacing & grid

- **Base unit 4dp.** Most spacing is a multiple of 4 (4, 8, 12, 16, 24, 32, 48…).
- **Margins:** compact 16; medium 24; expanded and up 24.
- **Pane spacer** (between panes): 24.
- **Columns** (when used): compact 4, medium 8, expanded and up 12. Gutters equal the margin.
- Body text line length: 40–60 characters ideal; cap content width (≈ 840dp for reading).

### 9.3 Canonical layouts

1. **List–detail:** list pane (≈ 360dp fixed, or 40%) + detail pane. On compact, show one pane at a time with a forward/back transition.
2. **Supporting pane:** main content (≈ 2/3) + supporting content (≈ 1/3, or 360dp). On compact, the supporting content moves into a bottom sheet.
3. **Feed:** a grid of cards with responsive column count (e.g. `repeat(auto-fill, minmax(280px, 1fr))`).

Panes can be **fixed** or **flexible**, and expanded/large layouts may support a **drag handle** to resize panes (Expressive).

### 9.4 Safe areas & bars

- Respect system insets (status bar, nav/gesture bar, display cutout, keyboard IME).
- Draw edge-to-edge: backgrounds extend under system bars; content is padded by insets.

---

## 10. Iconography

- **Material Symbols**, a variable icon font. Axes: **FILL** (0–1), **wght** (100–700), **GRAD** (−25–200), **opsz** (20–48). Styles: Outlined (default), Rounded, Sharp.
- Default icon size **24dp**; 18 inside buttons and chips; 20 in small contexts; 40 for avatars/media in lists.
- Icon color: `on-surface-variant` for inactive or secondary, `on-surface` for primary content, `primary` / `on-*-container` inside colored components.
- Selected state: FILL 0 → 1 (animate the axis over about 200ms if supported).
- Match icon weight to text weight. In dark mode, GRAD −25 helps against halation.
- Directional icons mirror in RTL (back, forward, send); non-directional ones don't (search, settings).

---

## 11. Accessibility

| Requirement        | Spec                                                                                                                                              |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Text contrast      | ≥ 4.5:1 body, ≥ 3:1 for large text (≥ 18pt regular / 14pt bold). Guaranteed by role pairs.                                                        |
| Non-text contrast  | ≥ 3:1 for meaningful UI boundaries and icons (`outline` meets this; `outline-variant` is **decorative only**).                                    |
| Touch target       | ≥ **48 × 48dp**, even if the visible element is smaller (checkbox 18, icon button 40). Extend the hit area invisibly.                             |
| Target spacing     | ≥ 8dp between targets.                                                                                                                            |
| Focus              | Visible focus ring on every interactive element (§7.3); logical tab order; focus trapped in modals and returned on close.                         |
| Text scaling       | Layout must survive 200% font scale. Use sp/rem, allow wrapping, and avoid fixed heights on text containers.                                      |
| Color independence | Never use color alone for meaning; add an icon, text or shape (e.g. error text + icon).                                                           |
| Motion             | Honor reduced-motion (§8.5); nothing flashes more than 3 times per second.                                                                        |
| Semantics          | Proper roles/labels (ARIA on the web): button, switch, tab, dialog, `aria-selected`, `aria-checked`, `aria-expanded`, live regions for snackbars. |
| RTL                | Mirror layout and directional icons; use logical properties (`margin-inline-start`).                                                              |

---

## 12. Components

Each spec gives the M3 **baseline**; Expressive changes are noted with ✦. All colors are system roles; every component also gets state layers (§7), disabled styling (§7.4) and a focus ring (§7.3).

### 12.1 Buttons (common)

| Property           | Value                                                                                                  |
| ------------------ | ------------------------------------------------------------------------------------------------------ |
| Height             | 40 (✦ size scale: XS 32, S 40, M 56, L 96, XL 136)                                                     |
| Shape              | `full` (✦ also `square` = rounded rect; pressed morphs toward square)                                  |
| Horizontal padding | 24 (16 on the icon side when there's a leading icon). Text button: 12 (16 with icon). ✦ S size uses 16 |
| Icon               | 18, gap 8                                                                                              |
| Label              | `label-large` (✦ scales with size: M `title-medium`, L `headline-small`, XL `headline-large`)          |
| Min width          | 48 (touch target)                                                                                      |

| Variant          | Container               | Label/Icon                         | Elevation   | Outline                             |
| ---------------- | ----------------------- | ---------------------------------- | ----------- | ----------------------------------- |
| **Elevated**     | `surface-container-low` | `primary`                          | 1 (hover 2) | —                                   |
| **Filled**       | `primary`               | `on-primary`                       | 0 (hover 1) | —                                   |
| **Filled tonal** | `secondary-container`   | `on-secondary-container`           | 0 (hover 1) | —                                   |
| **Outlined**     | transparent             | `primary` (✦ `on-surface-variant`) | 0           | 1dp `outline` (✦ `outline-variant`) |
| **Text**         | transparent             | `primary`                          | 0           | —                                   |

✦ **Toggle buttons:** each variant can toggle. Unselected filled uses `surface-container`/`on-surface-variant`; selected uses `primary`/`on-primary`, and the shape morphs round ↔ square.

### 12.2 Button groups ✦ (replace segmented buttons)

- **Standard group:** buttons spaced by 8 (S size). Pressing one makes it wider and squeezes its neighbors (spatial fast spring).
- **Connected group:** buttons 2dp apart; inner corners use small radius (8), outer corners full; the selected button morphs to fully round. Supports single and multi-select.
- **Legacy segmented button (M3 baseline):** height 40, `full` outer shape, 1dp `outline` borders, selected segment `secondary-container` + check icon, 2–5 segments.

### 12.3 Icon buttons

| Property  | Value                                                                   |
| --------- | ----------------------------------------------------------------------- |
| Container | 40 (✦ XS 32, S 40, M 56, L 96, XL 136; widths: narrow / default / wide) |
| Icon      | 24                                                                      |
| Shape     | `full` (✦ `square` option; morph on press/select)                       |
| Target    | 48                                                                      |

| Variant  | Unselected                                                                                                        | Selected                                            |
| -------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Standard | icon `on-surface-variant`                                                                                         | icon `primary`                                      |
| Filled   | `primary` / `on-primary` (toggle off: `surface-container-highest` / `primary`)                                    | `primary` / `on-primary`                            |
| Tonal    | `secondary-container` / `on-secondary-container` (toggle off: `surface-container-highest` / `on-surface-variant`) | `secondary-container` / `on-secondary-container`    |
| Outlined | 1dp `outline-variant`, icon `on-surface-variant`                                                                  | `inverse-surface` / `inverse-on-surface`, no border |

### 12.4 Floating action button (FAB)

| Size                          | Container | Icon | Shape                  |
| ----------------------------- | --------- | ---- | ---------------------- |
| FAB                           | 56        | 24   | `large` (16)           |
| ✦ Medium FAB                  | 80        | 28   | `large-increased` (20) |
| Large FAB                     | 96        | 36   | `extra-large` (28)     |
| Small FAB _(deprecated in ✦)_ | 40        | 24   | `medium` (12)          |

- Default colors: `primary-container` / `on-primary-container`. Alternatives: secondary, tertiary, surface (`surface-container-high` / `primary`).
- Elevation 3 (hover 4, pressed 3). With `lowered` set, elevation is 1.
- **Extended FAB:** height 56 (✦ S 56, M 80, L 96), padding 16, icon + `label-large` (✦ larger labels), min width 80. Collapses to a plain FAB on scroll.
- ✦ **FAB menu:** FAB morphs to a close button; 2–6 items appear as tonal pill buttons stacked above (staggered spatial springs).

### 12.5 Text fields

| Property  | Filled                                                        | Outlined                                      |
| --------- | ------------------------------------------------------------- | --------------------------------------------- |
| Height    | 56                                                            | 56                                            |
| Container | `surface-container-highest`                                   | transparent                                   |
| Shape     | `extra-small.top` (4, 4, 0, 0)                                | `extra-small` (4)                             |
| Indicator | bottom line 1dp `on-surface-variant` → 2dp `primary` (focus)  | outline 1dp `outline` → 2dp `primary` (focus) |
| Hover     | indicator `on-surface`; state layer `on-surface` 8%           | outline `on-surface`                          |
| Error     | indicator/outline `error`, label `error`, trailing error icon | same                                          |

Common:

- Horizontal padding 16 (12 next to icons). Icons 24, color `on-surface-variant`.
- Input text `body-large` `on-surface`. Placeholder `on-surface-variant`.
- **Label:** rests in the middle as `body-large` `on-surface-variant`; floats up to `body-small` when focused or filled (`primary` when focused). Outlined: the label sits in a gap cut into the top border. Filled: the label moves to y≈8. Animate over about 150ms standard.
- **Supporting text / counter:** `body-small` `on-surface-variant`, 4 below the field, 16 from the sides.
- Prefix/suffix text: `body-large` `on-surface-variant`.
- Multi-line: grows from a min to a max height, then scrolls.

### 12.6 Chips

| Property | Value                                    |
| -------- | ---------------------------------------- |
| Height   | 32                                       |
| Shape    | `small` (8)                              |
| Padding  | 16 (8 next to an icon or avatar)         |
| Label    | `label-large`                            |
| Icons    | 18; avatar 24 (full)                     |
| Outline  | 1dp `outline-variant` (unselected, flat) |

| Type           | Purpose                            | Notes                                                                               |
| -------------- | ---------------------------------- | ----------------------------------------------------------------------------------- |
| **Assist**     | Smart suggested action             | Leading icon `primary`; label `on-surface`                                          |
| **Filter**     | Toggle a filter                    | Selected: `secondary-container` container, no outline, leading check icon slides in |
| **Input**      | A user-entered item (contact, tag) | Optional avatar; trailing remove icon (18)                                          |
| **Suggestion** | Generated reply/query              | Plain text                                                                          |

Elevated variants: `surface-container-low`, elevation 1, no outline.

### 12.7 Cards

| Variant  | Container                   | Elevation           | Outline               |
| -------- | --------------------------- | ------------------- | --------------------- |
| Elevated | `surface-container-low`     | 1 (hover 2, drag 4) | —                     |
| Filled   | `surface-container-highest` | 0 (hover 1)         | —                     |
| Outlined | `surface`                   | 0 (hover 1)         | 1dp `outline-variant` |

- Shape `medium` (12). Internal padding 16. Gaps between cards 8 (compact) to 16+.
- Whole-card clickable: state layer `on-surface`; inner actions keep their own targets.
- Media is full-bleed at the top and clipped to the card shape.

### 12.8 Lists

| Property         | One-line | Two-line | Three-line |
| ---------------- | -------- | -------- | ---------- |
| Height           | 56       | 72       | 88         |
| Vertical padding | 8        | 8        | 12         |

- Horizontal padding 16; leading-to-text gap 16; text-to-trailing gap 16.
- Leading: icon 24 (`on-surface-variant`), avatar 40, image 56, video 114×64, checkbox/radio/switch.
- Headline `body-large` `on-surface`; supporting `body-medium` `on-surface-variant`; overline `label-small`; trailing text `label-small`.
- Dividers: 1dp `outline-variant`, full-width or inset 16.
- ✦ Expressive lists: items can sit in grouped containers (`surface-container`, `large` outer corners, 2dp gaps, small inner corners), with selected items morphing shape.

### 12.9 Navigation bar (compact)

| Property         | Value                                                                                                     |
| ---------------- | --------------------------------------------------------------------------------------------------------- |
| Height           | 80 (✦ **flexible nav bar**: 64, label beside the icon on wider widths)                                    |
| Container        | `surface-container`, elevation 2 (✦ 0)                                                                    |
| Items            | 3–5, equal width                                                                                          |
| Active indicator | 64×32 (✦ 56×32), `full`, `secondary-container`                                                            |
| Icon             | 24; active `on-secondary-container`, inactive `on-surface-variant`                                        |
| Label            | `label-medium`; active `on-surface` (✦ `secondary`), inactive `on-surface-variant`; 4 below the indicator |
| Badge            | on the icon's top-end                                                                                     |

Indicator animation: it grows horizontally from the center (width 0 → full, about 200ms or a spatial fast spring). Icons switch to filled when active.

### 12.10 Navigation rail (medium+)

| Property              | Value                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------- |
| Width                 | 80 (✦ collapsed 96, **expanded** 220–360 with labels inline, replacing the standard drawer) |
| Container             | `surface` (✦ `surface` or `surface-container`)                                              |
| Item                  | indicator 56×32 `full`; icon 24; label `label-medium` below                                 |
| Spacing               | items 12 apart; optional menu icon + FAB at the top; items align top, center or bottom      |
| ✦ Modal expanded rail | Opens over content with a `scrim`; `large` end corners                                      |

### 12.11 Navigation drawer

| Property       | Value                                                                                              |
| -------------- | -------------------------------------------------------------------------------------------------- |
| Width          | 360 (max)                                                                                          |
| Container      | standard: `surface`; modal: `surface-container-low` + `scrim`, elevation 1                         |
| Shape          | modal: `large` end corners (16)                                                                    |
| Padding        | 12 horizontal (items are inset)                                                                    |
| Item           | height 56, `full` indicator `secondary-container`, padding 16 inside, icon 24, label `label-large` |
| Section header | `title-small` `on-surface-variant`, height 56                                                      |
| Divider        | `outline-variant`, inset 28                                                                        |

✦ Expressive deprecates the drawer in favor of the expanded rail, but keep it for compatibility.

### 12.12 Top app bar

| Variant        | Height                                        | Title                                                   |
| -------------- | --------------------------------------------- | ------------------------------------------------------- |
| Center-aligned | 64                                            | `title-large`, centered                                 |
| Small          | 64                                            | `title-large`, starts at 16 (or after the leading icon) |
| Medium         | 112 (✦ medium flexible 112–136 with subtitle) | `headline-small`, bottom-aligned at 24                  |
| Large          | 152 (✦ large flexible 120–152)                | `headline-medium`, bottom-aligned at 28                 |

- Container `surface`. On scroll, it turns `surface-container` (color change, no shadow; effects spring or about 150ms).
- Leading nav icon and up to 3 trailing action icons (48 targets), color `on-surface` (leading) / `on-surface-variant` (trailing).
- Scroll behaviors: pinned, enter-always (hide on scroll down), exit-until-collapsed (medium/large collapse into small).
- ✦ Optional subtitle (`label-large` / `title-medium`); ✦ search app bar with a pill search field centered.

### 12.13 Bottom app bar _(deprecated in ✦ → docked toolbar)_

Height 80, `surface-container`, elevation 2, up to 4 icon actions + a FAB at the end (elevation 0 while docked).

### 12.14 Toolbars ✦

- **Docked toolbar:** full width, 64 tall, `surface-container`, evenly spaced actions.
- **Floating toolbar:** pill (`full`), 64 tall, elevation 3, 16 from the screen edge. Standard (`surface-container`) or vibrant (`primary-container`) color. Horizontal or vertical. Can pair with a FAB. Hides on scroll.

### 12.15 Dialogs

| Property        | Basic dialog                                          | Full-screen dialog                           |
| --------------- | ----------------------------------------------------- | -------------------------------------------- |
| Container       | `surface-container-high`                              | `surface`                                    |
| Shape           | `extra-large` (28)                                    | none                                         |
| Width           | min 280, max 560                                      | full                                         |
| Padding         | 24                                                    | — (top bar 56 with close icon + text action) |
| Icon (optional) | 24 `secondary`, centered, 16 above the headline       | —                                            |
| Headline        | `headline-small` `on-surface` (centered with an icon) | `title-large`                                |
| Supporting text | `body-medium` `on-surface-variant`                    | —                                            |
| Actions         | text buttons, right-aligned, 8 apart, 24 above        | —                                            |
| Scrim           | `scrim` @ 32%                                         | —                                            |

Enter: fade + scale/translate-y (emphasized decelerate, about 400ms or spatial default). Exit: fade (about 150ms). Trap focus; Esc closes; return focus to the trigger.

### 12.16 Sheets

**Bottom sheet**
| Property | Value |
|---|---|
| Container | `surface-container-low`, elevation 1 (modal) |
| Shape | `extra-large.top` (28) |
| Max width | 640 (centered on larger screens) |
| Drag handle | 32×4, `on-surface-variant` @ 40%, 22 from the top, inside a 48 target |
| Modal scrim | `scrim` @ 32% |
| States | hidden, partially expanded (≈ 50%), expanded; snap with a spatial spring based on release velocity |

**Side sheet**: width 256–400; standard (`surface`) or modal (`surface-container-low`, `large` start corners, scrim); header `title-large`, close icon, actions at the bottom.

### 12.17 Menus

| Property         | Value                                                                                                                                                             |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Container        | `surface-container`, elevation 2                                                                                                                                  |
| Shape            | `extra-small` (4) (✦ `large` (16) with grouped sections)                                                                                                          |
| Width            | min 112, max 280; widths in multiples of 56 (≈)                                                                                                                   |
| Item             | height 48, padding 12, leading/trailing icon 24 `on-surface-variant`, label `label-large` `on-surface`, trailing shortcut text `label-large` `on-surface-variant` |
| Vertical padding | 8                                                                                                                                                                 |
| Divider          | 1dp `outline-variant`, 8 vertical margin                                                                                                                          |
| Position         | anchored to the trigger; flips to stay in the viewport; cascading submenus                                                                                        |
| Motion           | grows from the anchor (scale-y 0.5 → 1 + fade, about 250ms emphasized decelerate)                                                                                 |

✦ Selected item: `tertiary-container` with a rounded-pill highlight; vertical menus with groups separated by gaps instead of dividers.

### 12.18 Snackbar

| Property              | Value                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------ |
| Container             | `inverse-surface`, elevation 3                                                             |
| Shape                 | `extra-small` (4)                                                                          |
| Height                | min 48 (single line), 68 (two lines)                                                       |
| Text                  | `body-medium` `inverse-on-surface`, padding 16                                             |
| Action                | text button, `inverse-primary`                                                             |
| Close icon (optional) | 24, `inverse-on-surface`                                                                   |
| Width                 | compact: screen minus 2×8 margin; larger: min 344, max 672, aligned bottom-start or center |
| Timing                | 4–10s; stays until dismissed if it has an action and accessibility requires it             |
| A11y                  | announced through a polite live region                                                     |

### 12.19 Selection controls

**Checkbox**: box 18, `extra-small`-ish radius 2, outline 2dp `on-surface-variant`. Checked/indeterminate: filled `primary` with an `on-primary` mark. Error uses `error`. State layer circle 40, target 48. The checkmark draws in (path animation, about 150ms).

**Radio button**: outer ring 20, 2dp. Selected: ring `primary` + inner dot 10 `primary`. Unselected: `on-surface-variant`. State layer 40.

**Switch**
| Part | Unselected | Selected |
|---|---|---|
| Track 52×32, `full` | `surface-container-highest`, 2dp `outline` border | `primary`, no border |
| Handle | 16, `outline` (24 with icon) | 24, `on-primary`; icon (16) `on-primary-container` |
| Pressed handle | 28 | 28 |

- Handle slides with a spatial fast spring; state layer 40 circle on the handle.

**Slider**
| Part | M3 baseline | ✦ Expressive |
|---|---|---|
| Active track | 4, `primary` | 16 (XS) up to 120 (XL) thick, `primary`, rounded |
| Inactive track | 4, `secondary-container` (≈ `surface-container-highest`) | same thickness as active |
| Handle | 20 circle `primary` | vertical bar 4×44, `primary`; narrows to 2 when pressed |
| Gap | — | 6 between handle and tracks |
| Value indicator | 28 bubble `inverse-surface`, `label-medium` (≈ `primary` bubble in older spec) | pill above the handle |
| Tick marks | 4 dots, `on-primary` / `on-secondary-container` | stop indicators at the ends |

Variants: continuous, discrete, range, centered (✦), vertical (✦), with inset icon (✦).

### 12.20 Progress indicators

| Property       | Linear                                                 | Circular                             |
| -------------- | ------------------------------------------------------ | ------------------------------------ |
| Size           | track height 4 (✦ wavy: 4 stroke with 10–14 amplitude) | 48 diameter (✦ 40 default, 4 stroke) |
| Active         | `primary`                                              | `primary`                            |
| Track          | `secondary-container`                                  | `secondary-container`                |
| Gap            | 4 between active and track                             | 4                                    |
| Stop indicator | 4 dot `primary` at the end (determinate)               | —                                    |
| Shape          | rounded caps (`full`)                                  | rounded caps                         |

- Indeterminate linear: two segments chase each other (≈ 1.8s cycle). Indeterminate circular: arc rotates while growing and shrinking (≈ 1.3s per rotation, 4-color option).
- ✦ **Wavy** variants: the active indicator is a sine wave whose amplitude ramps in from 0 near 0% and out near 100%. The wave scrolls with phase. Turn it off for reduced motion.
- ✦ **Loading indicator** (short waits, < 5s): a polygon shape morphing through a sequence of 7 decorative shapes while rotating, 38–48 size, `primary` (optionally inside a `primary-container` circle).

### 12.21 Tabs

| Property  | Primary tabs                                                                   | Secondary tabs                     |
| --------- | ------------------------------------------------------------------------------ | ---------------------------------- |
| Height    | 48 (64 with icon + label)                                                      | 48                                 |
| Label     | `title-small`; active `primary`, inactive `on-surface-variant`                 | `title-small`; active `on-surface` |
| Indicator | 3dp, `primary`, rounded top corners (3,3,0,0), as wide as the content (min 24) | 2dp, `primary`, full tab width     |
| Divider   | 1dp `outline-variant` below                                                    | same                               |
| Container | `surface`                                                                      | `surface`                          |

Indicator slides between tabs (spatial or emphasized, about 250ms); fixed or scrollable (52 edge padding, min tab width 90).

### 12.22 Badges

| Size          | Spec                                                                                                          |
| ------------- | ------------------------------------------------------------------------------------------------------------- |
| Small (dot)   | 6 diameter, `error`                                                                                           |
| Large (count) | height 16, min width 16, `full`, padding 4, `label-small` `on-error` on `error`; show "999+" for large counts |

Placement: on the icon's top-end. The small badge's center sits about 6 from the icon edge; the large badge overlaps by about 12×14 **(≈)**.

### 12.23 Tooltips

| Type  | Container                        | Shape             | Text                                                                                                               | Size                                |
| ----- | -------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------- |
| Plain | `inverse-surface`                | `extra-small` (4) | `body-small` `inverse-on-surface`                                                                                  | height 24, padding 8, max width 200 |
| Rich  | `surface-container`, elevation 2 | `medium` (12)     | subhead `title-small` `on-surface-variant`; body `body-medium` `on-surface-variant`; text-button actions `primary` | max width 320, padding 12/16        |

Show on hover (≈ 500ms delay), focus or long-press. Plain tooltips hide after about 1.5s on touch. Rich tooltips can be persistent.

### 12.24 Search

| Part                         | Spec                                                                                                                                                       |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Search bar                   | height 56, `full`, `surface-container-high`, elevation 3 → 0 (✦ 0); leading icon 24 `on-surface`; input `body-large`; trailing avatar/icons; max width 720 |
| Search view (compact)        | full screen, `surface-container-high`, header 72, divider `outline-variant`                                                                                |
| Search view (docked, larger) | `extra-large` (28) shape, min height 240, max 2/3 of screen, attached under the bar                                                                        |

Transition: the bar expands into the view (container transform).

### 12.25 Date & time pickers

**Date picker**

- Docked (anchored to a field, `large` shape) or modal (`extra-large`, 360×568, `surface-container-high`). Full-screen variant on compact.
- Header: supporting text `label-large`, selected date `headline-large` (modal).
- Day cells 40 circles (`full`); selected `primary`/`on-primary`; today outlined 1dp `primary`; range fill `secondary-container`.
- Weekday labels and days `body-large`; month/year menu `label-large`.
- Input mode switches to a text field (`date` mask).

**Time picker**

- Dial: 256 clock face `surface-container-highest`, selector `primary` with a 48 handle; numbers `body-large`.
- Time input boxes 96×80 (`small` shape), `display-large`; selected `primary-container`.
- AM/PM toggle: segmented, `tertiary-container` when selected.
- Vertical (portrait) and horizontal (landscape) layouts; keyboard entry mode.

### 12.26 Carousel

| Layout       | Behavior                                                           |
| ------------ | ------------------------------------------------------------------ |
| Multi-browse | large + medium + small items visible; items resize while scrolling |
| Uncontained  | items keep a fixed size and flow off the edge                      |
| Hero         | one large item + one small "peek" item                             |
| Full-screen  | one item fills the screen; vertical swipe                          |

Items use `extra-large` (28) shape, gaps of 8, and small items shrink to a minimum of about 40–56 wide. Parallax-mask the content while items resize. Snap to items.

### 12.27 Dividers

1dp `outline-variant`. Full-width, inset (16 start), or middle-inset (16 both). Vertical dividers in toolbars/rails.

### 12.28 Split button ✦

A leading action button + a trailing menu button (chevron), joined with a 2dp gap. Inner corners are small (4–8) and outer corners full. When the menu opens, the trailing part morphs to a circle and the chevron rotates 180°. Sizes follow the button size scale. All button color variants are available.

---

## 13. Theming API

### 13.1 Theme object (platform-agnostic)

```ts
interface MaterialTheme {
  colorScheme: ColorScheme;          // all roles in §3.2, resolved to RGBA
  typography:  Record<TypeRole, TextStyle>;  // 15 (+15 emphasized) roles, §4.2
  shapes:      Record<ShapeToken, CornerSpec>; // §5.1
  motion:      MotionScheme;         // springs (§8.3) + easing/duration (§8.1–8.2)
  elevation:   Record<0|1|2|3|4|5, ShadowSpec>;
  state:       { hover: .08; focus: .10; pressed: .10; dragged: .16;
                 disabledContent: .38; disabledContainer: .12 };
}

function createTheme(opts: {
  source: ARGB | { image: ImageData };
  variant?: 'tonalSpot' | 'vibrant' | 'expressive' | 'fidelity' | 'content'
          | 'neutral' | 'monochrome' | 'rainbow' | 'fruitSalad';
  isDark?: boolean;
  contrastLevel?: number;            // -1 .. 1
  customColors?: { name: string; value: ARGB; harmonize?: boolean }[];
  typography?: Partial<...>; shapes?: Partial<...>; motion?: 'expressive' | 'standard';
}): MaterialTheme;
```

### 13.2 Web: CSS custom properties

```css
:root {
  /* color (generated) */
  --md-sys-color-primary: #6750a4;
  --md-sys-color-on-primary: #ffffff;
  --md-sys-color-primary-container: #eaddff;
  --md-sys-color-on-primary-container: #21005d;
  --md-sys-color-surface: #fef7ff;
  --md-sys-color-surface-container: #f3edf7;
  --md-sys-color-on-surface: #1d1b20;
  --md-sys-color-on-surface-variant: #49454f;
  --md-sys-color-outline: #79747e;
  --md-sys-color-outline-variant: #cac4d0;
  /* …all other roles… */

  /* typescale (example) */
  --md-ref-typeface-brand: "Roboto", system-ui, sans-serif;
  --md-ref-typeface-plain: "Roboto", system-ui, sans-serif;
  --md-sys-typescale-label-large-font: var(--md-ref-typeface-plain);
  --md-sys-typescale-label-large-size: 0.875rem;
  --md-sys-typescale-label-large-line-height: 1.25rem;
  --md-sys-typescale-label-large-weight: 500;
  --md-sys-typescale-label-large-tracking: 0.00625rem;

  /* shape */
  --md-sys-shape-corner-none: 0;
  --md-sys-shape-corner-extra-small: 4px;
  --md-sys-shape-corner-small: 8px;
  --md-sys-shape-corner-medium: 12px;
  --md-sys-shape-corner-large: 16px;
  --md-sys-shape-corner-large-increased: 20px;
  --md-sys-shape-corner-extra-large: 28px;
  --md-sys-shape-corner-extra-large-increased: 32px;
  --md-sys-shape-corner-extra-extra-large: 48px;
  --md-sys-shape-corner-full: 9999px;

  /* state */
  --md-sys-state-hover-state-layer-opacity: 0.08;
  --md-sys-state-focus-state-layer-opacity: 0.1;
  --md-sys-state-pressed-state-layer-opacity: 0.1;
  --md-sys-state-dragged-state-layer-opacity: 0.16;

  /* motion */
  --md-sys-motion-easing-standard: cubic-bezier(0.2, 0, 0, 1);
  --md-sys-motion-easing-emphasized-decelerate: cubic-bezier(0.05, 0.7, 0.1, 1);
  --md-sys-motion-easing-emphasized-accelerate: cubic-bezier(0.3, 0, 0.8, 0.15);
  --md-sys-motion-duration-short4: 200ms;
  --md-sys-motion-duration-medium2: 300ms;
  --md-sys-motion-duration-long2: 500ms;
}

@media (prefers-color-scheme: dark) {
  :root {
    /* dark role values */
  }
}
.theme-dark {
  /* explicit override */
}
```

**Component tokens bind to system tokens:**

```css
.md-filled-button {
  --_container-color: var(
    --md-filled-button-container-color,
    var(--md-sys-color-primary)
  );
  --_label-color: var(
    --md-filled-button-label-color,
    var(--md-sys-color-on-primary)
  );
  --_shape: var(
    --md-filled-button-container-shape,
    var(--md-sys-shape-corner-full)
  );
  background: var(--_container-color);
  color: var(--_label-color);
  border-radius: var(--_shape);
  block-size: 40px;
  padding-inline: 24px;
  font: var(--md-sys-typescale-label-large-weight)
    var(--md-sys-typescale-label-large-size) /
    var(--md-sys-typescale-label-large-line-height)
    var(--md-sys-typescale-label-large-font);
}
```

### 13.3 State layer implementation (web)

```css
.md-interactive {
  position: relative;
  overflow: hidden;
  isolation: isolate;
}
.md-interactive::before {
  /* state layer */
  content: "";
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: currentColor;
  opacity: 0;
  pointer-events: none;
  transition: opacity 150ms linear;
}
.md-interactive:hover::before {
  opacity: var(--md-sys-state-hover-state-layer-opacity);
}
.md-interactive:focus-visible::before {
  opacity: var(--md-sys-state-focus-state-layer-opacity);
}
.md-interactive:active::before {
  opacity: var(--md-sys-state-pressed-state-layer-opacity);
}
.md-interactive:focus-visible {
  outline: 3px solid var(--md-sys-color-secondary);
  outline-offset: 2px;
}
.md-interactive:disabled {
  color: rgb(from var(--md-sys-color-on-surface) r g b / 0.38);
}
```

The ripple is a separate absolutely positioned element, created on `pointerdown` and placed at the pointer coordinates.

### 13.4 Scoped theming

Themes must nest: any subtree can get its own source color, dark mode or contrast (e.g. a media card themed from its album art). With CSS variables, set the role variables on the subtree root. With Compose or Flutter, nest the theme provider.

---

## 14. M3 Expressive Additions

Summary of everything Expressive adds on top of baseline M3:

| Area                   | Addition                                                                                                                                                                                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Color**              | Wider token set, deeper tonal palettes; more vivid containers; new defaults for `on-*-container` tones.                                                                                                                         |
| **Type**               | Emphasized variant for each of the 15 roles; variable brand font (Google Sans Flex).                                                                                                                                            |
| **Shape**              | Extra corner tokens (20, 32, 48); 35-shape decorative library; shape morphing on state changes.                                                                                                                                 |
| **Motion**             | Spring-based motion physics: spatial vs effects, expressive vs standard, fast/default/slow (§8.3).                                                                                                                              |
| **New components**     | Button groups (standard + connected), split button, FAB menu, toolbars (docked/floating), loading indicator, medium FAB, XS–XL sizes for buttons and icon buttons, flexible nav bar, expanded nav rail, wavy progress.          |
| **Updated components** | Buttons (sizes, square shape, toggle, morph), icon buttons (widths, sizes), app bars (subtitle, flexible, search), sliders (thick track, bar handle, vertical), menus (rounded, grouped), lists (grouped containers), carousel. |
| **Deprecated**         | Bottom app bar → docked toolbar; navigation drawer → expanded nav rail; small FAB; segmented buttons → connected button groups.                                                                                                 |

**Expressive tactics** (how to apply it):

1. Use **size contrast** to show the main action (one big XL button vs small secondary ones).
2. Use **shape contrast**: a decorative shape behind hero content, round vs square to show state.
3. **Group** related content in containers with tight internal gaps (2dp) and wider external gaps.
4. Use **motion as feedback**: bouncy spatial springs on direct manipulation, effects springs for color.
5. Use **emphasized type** for key information (selected tab, key numbers).
6. Use expressiveness **with restraint**: one or two hero moments per screen; critical flows (forms, settings) stay calm.

---

## 15. Implementation Roadmap & Checklist

### Phase 1 — Foundations

- [ ] Token pipeline: a single source of truth (JSON) that generates CSS / Kotlin / Swift / Dart outputs.
- [ ] Integrate `material-color-utilities`; implement `createTheme()` with variants, dark mode, contrast levels, custom colors.
- [ ] Typescale + font loading (variable font axes).
- [ ] Shape tokens + a `CornerSpec` type that supports per-corner and `full`.
- [ ] Elevation (shadows + container mapping).
- [ ] State layer, ripple, focus ring, disabled utility.
- [ ] Motion: easing/duration tokens + spring integrator + reduced-motion handling.
- [ ] Layout: window size class observer, insets, spacing utilities.

### Phase 2 — Core components

- [ ] Buttons (5 variants), icon buttons (4 variants), FAB / extended FAB
- [ ] Text fields (filled + outlined, all states, label animation)
- [ ] Checkbox, radio, switch, slider
- [ ] Chips (4 types), cards (3), lists, dividers
- [ ] Dialog, bottom sheet, menu, snackbar, tooltip
- [ ] Top app bar (4 variants + scroll behavior), nav bar, nav rail, nav drawer, tabs
- [ ] Progress indicators, badges

### Phase 3 — Advanced

- [ ] Search bar/view, date picker, time picker, side sheet, carousel
- [ ] Adaptive scaffolds (list-detail, supporting pane, feed)
- [ ] Transition patterns (container transform, shared axis, fade through, predictive back)

### Phase 4 — Expressive

- [ ] Spring motion scheme as the default
- [ ] Shape library + morph engine
- [ ] Button size scale, toggle shape morph, button groups, split button
- [ ] FAB menu, toolbars, loading indicator, wavy progress
- [ ] Flexible nav bar, expanded nav rail, flexible app bars
- [ ] Emphasized typescale

### Quality gates (every component)

- [ ] Only system/component tokens; no literals
- [ ] All states: enabled, hovered, focused, pressed, dragged (if applicable), selected, disabled, error
- [ ] Light, dark, high contrast, and 3+ arbitrary source colors look correct
- [ ] 48dp target; keyboard operable; screen-reader roles/labels; RTL mirrored
- [ ] 200% text scale doesn't clip
- [ ] Reduced motion respected
- [ ] Visual regression snapshots against the official reference (Figma M3 Design Kit / Material catalog app)

---

## 16. Reference Implementations

| Resource                                                                              | Use it for                                                                                                                    |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| **material-color-utilities** (GitHub: `material-foundation/material-color-utilities`) | HCT, quantization, scoring, schemes, DynamicColor. **Port; don't rewrite.**                                                   |
| **Jetpack Compose Material3** (`androidx.compose.material3`)                          | The most complete and current source of token values (`tokens/*.kt`), including Expressive and `MotionScheme`.                |
| **material-web** (GitHub: `material-components/material-web`)                         | Web Components implementation; token Sass files are a ready-made CSS variable map. (Maintenance mode; Expressive is in labs.) |
| **Flutter `material` library**                                                        | A second token source; `ColorScheme.fromSeed` implementation.                                                                 |
| **Material Components for Android (Views)**                                           | Legacy; useful for older behavior. In maintenance mode since 2026.                                                            |
| **Material Theme Builder** (Figma plugin + web)                                       | Generates schemes and exports tokens (CSS, Compose, Flutter, JSON) for checking your output.                                  |
| **Figma M3 Design Kit**                                                               | Visual ground truth for pixel comparison.                                                                                     |
| **Material Symbols** (Google Fonts)                                                   | Icon font with variable axes.                                                                                                 |
| **m3.material.io**                                                                    | Canonical guidance and per-component token tables.                                                                            |

> **Verification tip:** for any component, open `androidx/compose/material3/tokens/<Component>Tokens.kt`. Every value in §12 can be checked there by name (e.g. `FilledButtonTokens.ContainerHeight`, `NavigationBarTokens.ActiveIndicatorWidth`). When this document and the Compose tokens disagree, the **Compose tokens win**.
