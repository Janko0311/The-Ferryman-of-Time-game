# AGENTS.md — "The Ferryman of Time" (《光阴渡口》) v3.0

## 0. Phased Execution Gate (STRICT SCOPE LOCK)

| Phase | Status | Allowed Scope | Strictly Forbidden |
|---|---|---|---|
| **Phase 1: Poetic Storytelling UI, Atmospheric Stage & Core Loop** | **COMPLETE (v3.0 signed off)** | Vite + React + TS; Frameless Sacred Minimalist UI (`docs/UI_DESIGN.md`); 4-Act Life Memoir (`StoryScript.ts`); SVG Sacred Emblems; Dockside Lantern Ritual (`KeyGuideOverlay`); Dual-clock `AudioEngine` (`bgm.mp3` + **82 BPM 2:22 fallback**); `TelemetryStore` (hidden Caregiver export); Starry-to-Golden-Dawn 2D Canvas stage (original v3.0 `PaperStage2D`, now superseded by Phase 2 `OrigamiStage3D.tsx` + `GameplayCueOverlay.tsx`). | **DO NOT** render opaque beige form cards, boxy HTML button grids, or arcade score HUDs. |
| **Phase 2: 3D Pop-up Origami & Blender MCP** | **ACTIVE** | Procedural `.glb` origami assets (`docs/BLENDER_PIPELINE.md`, `scripts/blender_build_origami.py`), `@react-three/fiber` morph targets (`Basis` -> `Popped`), single wide camera Co-op boats (`OrigamiStage3D.tsx`), transparent gameplay cue overlay (`GameplayCueOverlay.tsx`). | Breaking 3-key input rules, adding failure states, or exposing clinical metrics to players. |

---

## 1. Emotional North Star & Hard Constraints

- **Core Soul**: *The Ferryman of Time* (《光阴渡口》) is an interactive poetic memoir for older adults. Though life seems brief, every ordinary season holds luminous moments worth savoring. Rowing a paper boat from starry dusk into golden dawn awakens memories of childhood, youth, family warmth, and serene reflection—leaving warmth lingering in the heart long after the screen dims.
- **HARD CONSTRAINTS**:
  1. **Strict 3-Button Input**: Single-player uses ONLY 3 actions (`LEFT`, `CENTER`, `RIGHT`). Co-op ("同舟共济") uses 3 keys per player (`P1` Left Boat, `P2` Right Boat).
  2. **Zero Failure State**: Never display "MISS", health bars, timers, or harsh buzzers. Missed beats only soften water glow and low-pass audio warmth momentarily. Every player receives a dignified, deeply affirming ending.
  3. **Frameless Senior-Accessible Simplified Chinese UI**: All player-facing text MUST be **Simplified Chinese (简体中文)** floating over atmospheric dark/twilight vignettes (`>= 10.5:1` WCAG AAA contrast, `>= 20px` caption floor, `28px–52px` primary serif text, zero `#FFFFFF` glare). Keep code, comments, and clinical CSV headers in English.

---

## 2. Project Architecture

```text
ferryman-of-time/
├── AGENTS.md                    # v3.0 Master Spec & Phase Gate
├── docs/
│   ├── UI_DESIGN.md             # Sacred Minimalism UI, SVG Emblems & Poetic Copy Deck
│   └── BLENDER_PIPELINE.md      # Phase 2 Procedural 3D Origami Spec (ACTIVE)
├── scripts/
│   └── blender_build_origami.py # Headless/live Blender builder -> public/models/*.glb
├── public/
│   ├── audio/                   # Optional bgm.mp3 (2:22) & beatmap.json
│   ├── models/                  # Draco-compressed origami .glb (boat + 4 memory props)
│   └── draco/                   # Self-hosted Draco WASM/JS decoder for GLTFLoader
└── src/
    ├── core/                    # Pure TypeScript (Zero React imports)
    │   ├── AudioEngine.ts       # Web Audio BiquadFilter + 82 BPM pentatonic piano fallback
    │   ├── DemoBeatmap.ts       # 2:22 (142s) 82 BPM beatmap with chapter breathing pauses
    │   ├── InputManager.ts      # IME-safe KeyboardEvent.code + touch/USB 3-key mapper
    │   ├── JudgmentSystem.ts    # Tier hit windows + <65ms elderly tremor-bounce grace
    │   ├── StoryScript.ts       # 4 Life Chapters + timed poetic subtitle ribbons
    │   └── TelemetryStore.ts    # Silent ms motor logger & JSON/CSV clinical exporter
    ├── state/
    │   └── useGameStore.ts      # Zustand store (transient 60fps reads via getState())
    ├── stage/
    │   ├── OrigamiStage3D.tsx   # R3F 3D stage: sky/water shaders, origami props, Bloom + dawn clamp
    │   └── GameplayCueOverlay.tsx # 60fps tick + chapter/lyric sync + 2D lantern cues over 3D scene
    ├── styles/
    │   └── tokens.css           # Sacred diamond filigree, frosted lyric ribbon & emblems
    ├── types/
    │   └── contracts.ts         # Canonical TypeScript schemas
    └── ui/
        ├── MainMenu.tsx         # Frameless SVG emblem menu over living twilight river
        ├── KeyGuideOverlay.tsx  # Poetic dockside lantern ritual ("试桨启航")
        ├── GameplayHUD.tsx      # Ceremonial chapter cards + lyric ribbons + ghost key bar
        ├── MemoryPostcard.tsx   # Literary keepsake epilogue + 3s vermilion seal gate
        └── CaregiverDrawer.tsx  # Hidden clinical motor report & JSON/CSV download
```

---

## 3. Gerontechnology & Performance Guardrails

1. **Tremor Grace (`< 65ms`)**: Micro-double-taps (`4–8Hz` benign hand tremor) on the same key within `65ms` are forgiven in gameplay (`JudgmentSystem`) while logged (`isTremorBounce: true`) in `TelemetryStore`.
2. **60fps Loop Purity**: Never call React `setState` on every animation frame. Read `useGameStore.getState()` inside `requestAnimationFrame`; only notify React when `activeChapterId`, `activeLyricText`, or `screen` changes.
3. **Caregiver Gate**: Zero clinical terms (`ms`, `SD`, `asymmetry`, `tremor`) appear on player screens. Unlock `CaregiverDrawer` only via a **3-second press-and-hold on the vermilion seal (`时光印记`)** on the ending screen or `Shift + Alt + D`.
