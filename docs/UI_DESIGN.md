# UI_DESIGN.md — Poetic Storytelling UI & Senior Accessibility Spec (v3.0)

> **Art Direction**: *Moonlight and warm gold leaf printed directly onto twilight air—never boxy software forms.* Inspired by *Monument Valley*, *Journey*, and *Sky: Children of the Light*.

---

## 1. Core Visual Rules

| Element | v3.0 Design Specification | Emotional & Senior Ergonomic Purpose |
|---|---|---|
| **Frameless Canvas** | Eliminate opaque beige modal walls. Float Warm Ivory (`#F5EFE2`) and Soft Gold (`#F5C76B`) text over subtle radial twilight vignettes (`rgba(8, 13, 26, 0.54)`), maintaining **`>= 10.5:1` WCAG AAA contrast**. | Lets the living sky, moon, and water breathe across 100% of the screen while keeping characters razor-sharp for aging eyes. |
| **Sacred SVG Emblems** | Pair every selectable mode/pace row (`>= 78px` tall) with a crisp `1.75px` geometric SVG emblem (Origami Boat, Twin Lotus Boats, Rippling Diamond, Star Compass) + soft horizontal gold light-wash when selected. | Replaces rectangular HTML buttons with ceremonial, gallery-grade iconography. |
| **Ceremonial Filigree** | Frame chapter transitions and titles with symmetrical hairline dividers and a central hollow diamond (`──── ◇ ────`). | Treats the player's life story with literary reverence and calm pacing. |
| **Poetic Lyric Ribbon** | Present mid-voyage life reflections inside a translucent angled frosted-paper banner (`clip-path` ribbon, `28px` serif, `1000ms` fade) above the boat wake. | Evokes deep nostalgic resonance across Childhood, Youth, Family, and Golden Dawn without blocking incoming starlight cues. |
| **Typography Scale** | Hero Title: `54px` (`letter-spacing: 0.24em`); Chapter Title: `40px`; Emblem Row Title: `28px`; Lyric Ribbon: `28px`; Minimum Caption / Key Hint: **`20px`**. | Honors Chinese calligraphic poise while exceeding senior readability standards. |

---

## 2. Four-Act Life Narrative Arc (`2:22` Voyage)

| Act & Time | Ceremonial Title | Sky -> Horizon Palette | Emotional Memory Evoked |
|---|---|---|---|
| **第一章 (`0:00–0:35`)** | `垂髫之年 · 纸船听雨` | `#091024` -> `#1D2D50` (Starry Indigo) | Grandma's palm-leaf fan, folding a first paper boat on a summer stream. |
| **第二章 (`0:35–1:12`)** | `青衿韶华 · 微风轻衫` | `#121B38` -> `#35497A` (Velvet Dusk) | Bicycle bells beneath sycamore trees, train whistles, youthful dreams. |
| **第三章 (`1:12–1:50`)** | `烟火流年 · 万家灯火` | `#1F1833` -> `#7A4942` (Warm Amber Plum) | Warm kitchen light under rainy eaves, standing side-by-side through seasons. |
| **第四章 (`1:50–2:22`)** | `岁月澄明 · 满船星河` | `#3B241E` -> `#D99B43` (Sacred Golden Dawn) | Looking back over a golden river: life was swift, yet every ripple shone. |

---

## 3. Three-Key Mapping & Dockside Lantern Ritual

| Mode | Left (`左桨 · 拨雾`) | Center (`心灯 · 照夜`) | Right (`右桨 · 拾星`) | Touch / Hardware |
|---|---|---|---|---|
| **1P (`独棹星河`)** | `A` or `←` | `Space`, `S`, or `↓` | `D` or `→` | 3 luminous watermarked lantern zones along bottom edge (`>= 84px` tall). |
| **2P (`同舟共济`) — P1** | `A` | `S` | `D` | Left 3 lantern touch zones or USB 3-button box #1. |
| **2P (`同舟共济`) — P2** | `J` or `←` | `K` or `↓` | `L` or `→` | Right 3 lantern touch zones or USB 3-button box #2 (zero `Space` ghosting). |
