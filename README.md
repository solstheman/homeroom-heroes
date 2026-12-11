# Homeroom Heroes

A mobile-first, single-player tactical 3v3 card battler set in 90s/2000s middle school. Command a trio of friends (**Leo**, **Maya**, and **Sam**) through a 4-stage schoolyard gauntlet, drawing cards each round from evolving 6-card decks and drafting upgrades between battles.

---

## Gameplay Overview

### Your Squad
Each hero has intrinsic Defense (`baseDef`) and starts with a 6-card deck:
- **Leo — The Recess Captain** (`8 DEF`)
- **Maya — The Planner** (`9 DEF`)
- **Sam — The Prankster** (`7 DEF`)

### Combat Loop
Each round flows through four phases:
1. **Card Pick (`CARD_PICK`)**: Each living hero draws 2 cards from their `drawPile` (reshuffling `discardPile` when depleted). Tap a card to select it, tap the selected card again (or `↩ Undo`) to unselect, or tap the other card to swap directly. Once all living heroes have chosen, tap **`▶ START ROUND`**.
2. **Player Turn (`PLAYER_TURN`)**:
   - Enemies lock in their **top-down** targets (`0 → 1 → 2`) and display color-coded intents (`🎯 <Hero> • <X> DMG`) directly on their cards. Tap an enemy (with no hero selected) to toggle SVG targeting arrows across the arena.
   - Tap an un-acted hero and tap an enemy to strike **immediately** with lunge/hit-flash/shake choreography and synthesized Web Audio FX.
   - Long-press (or right-click on desktop) any unit card to open the detailed `CardInspectorModal`.
   - Tap **`END TURN`** beneath the player squad when ready.
3. **Enemy Turn (`ENEMY_TURN`)**: Surviving enemies execute their committed actions sequentially top-down (`0 → 1 → 2`).
4. **Resolution & Knockouts**: Units start at full health (`currentHp === baseDef`, e.g. `8/8`) and lose health when hit; reaching `0` HP (`0/8`) knocks a unit out immediately.

### 4-Stage Gauntlet & Booster Drafts
1. **Stage 1: Hallway Patrol** *(Monitor Tim, Monitor Becky, Captain Ned)* → Booster Pack
2. **Stage 2: Math Olympians** *(Eugene, Beatrice, Chester)* → Booster Pack
3. **Stage 3: The School Bullies** *(Butch, Spike, Crusher)* → Booster Pack
4. **Stage 4 (Boss): The Administration** *(VP Briggs, VP Martinez, Principal Vance)* → Run Victory Screen

Between stages 1–3, the **3×3 Booster Pack Draft** shows 3 square booster choices above each hero's 6-card deck using the unified `GameCard` component. Pick a booster card, then choose which deck card to replace (or use the contextual **`SKIP` / `NEXT →`** button to step through Leo, Maya, and Sam).

---

## Architecture

- **`src/engine/`**: Pure TypeScript game engine (`battleEngine.ts`, `runManager.ts`) with zero DOM/React dependencies, plus Web Audio synthesizer (`audio.ts`).
- **`src/data/`**: Portable JSON catalogs (`cards.json`, `heroes.json`, `encounters.json`) and catalog helpers (`catalogs.ts`).
- **`src/models/`**: Shared types (`types.ts`), squad metadata (`squad.ts`), and combat animation definitions (`combatFeedback.ts`).
- **`src/components/`**: Mobile-portrait React UI (`390px–430px`) powered by Framer Motion (`CardPickScreen.tsx`, `Arena.tsx`, `PackDraftScreen.tsx`, `GameCard.tsx`, `CardInspectorModal.tsx`, etc.).
- **`tests/`**: Vitest unit test suite (`battleEngine.test.ts`).

The entire campaign and combat state lives in a single JSON-serializable `RunStateJSON` structure persisted automatically to `localStorage` (`homeroom_heroes_run_state_v6`).

For full architecture diagrams, rules documentation, and upcoming work, see [plan.md](./plan.md).

---

## Getting Started

### Prerequisites
- Node.js & npm

### Install & Run

```bash
npm install
npm run dev
```

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run dev:host` | Expose the dev server on your LAN for mobile browser testing |
| `npm test` | Run the Vitest unit test suite (`vitest run`) |
| `npm run build` | Type-check (`tsc -b`) and build for production (`vite build`) |
| `npm run lint` | Run ESLint across the project |
| `npm run preview` | Preview the production build locally |
| `npm run cap:sync` | Build `dist/` and sync web assets into native Capacitor projects |
| `npm run cap:android` | Build, sync, and open the Android project in Android Studio |

### Android Mobile App (Capacitor)
Capacitor is configured in [capacitor.config.ts](./capacitor.config.ts) (`com.homeroomheroes.app`) with the native Android project in `android/`.

1. Build and sync updated web assets into Android:
   ```bash
   npm run cap:sync
   ```
2. Open in Android Studio to build/run on a device or emulator:
   ```bash
   npx cap open android
   ```
