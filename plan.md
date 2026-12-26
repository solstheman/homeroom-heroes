# Homeroom Heroes (Working Title) — Implementation Plan

A mobile-first, single-player tactical 3v3 card battler steeped in 90s/2000s middle school nostalgia. You command a trio of friends navigating the social battleground of middle school, drawing cards each round from evolving 6-card decks and drafting upgrades from booster packs after each victory to ultimately take down the Principal and Vice Principals.

---

## 1. Vision & Architecture Overview

```mermaid
flowchart TD
    subgraph UI_Layer ["Presentation Layer (Mobile React + Framer Motion)"]
        TopBar["Top HUD: Round Counter, Battle Status, Log & Sound Toggle"]
        CardPickView["Full-Screen 3-Row Card Pick Stage (GameCard)"]
        ArenaContainer["2-Side Arena View + Center Vector Divider"]
        PlayerCol["Left: Player Squad + END TURN Button"]
        EnemyCol["Right: Opponent Squad + Color-Coded Intent"]
        InspectorModal["Long-Press Card & Unit Inspector Modal"]
        PackDraftScreen["3x3 Square Booster Pack Draft & Swap Screen"]
        CelebrationScreen["Final Boss Victory Celebration Screen"]
    end

    subgraph Core_Engine ["Pure TypeScript Engine (100% Portable & Zero DOM Deps)"]
        CombatState["Battle State Machine (CARD_PICK / PLAYER_TURN / ENEMY_TURN / RESOLUTION)"]
        DeckCycle["Per-Kid Draw & Discard Pile Cycle"]
        ImmediateExec["Immediate Click-to-Act Execution + Undo Snapshots"]
        EnemyAI["Top-Down Enemy AI & Intent Projection"]
        PassiveResolver["Triggers, Taunt, Revenge, Underdog & Persistent Shield Logic"]
        GauntletProgress["4-Stage Gauntlet, Encounter Retry & Booster Draft"]
    end

    subgraph Data_Layer ["Portable JSON Schemas"]
        CardCatalogJSON["cards.json (ATK, Declarative Effects & Flavor)"]
        HeroCatalogJSON["heroes.json (Intrinsic DEF & 6-Card Starter Decks)"]
        EncounterCatalogJSON["encounters.json (Rival Intrinsic DEF & Cards)"]
        GlobalStateJSON["RunStateJSON (Portable JSON Global Run State)"]
        AudioSynthesizer["Web Audio FX Synthesizer (audio.ts)"]
    end

    UI_Layer <--> Core_Engine
    Core_Engine <--> Data_Layer
```

### Architecture: Zero Tech Debt & Portability
* **Pure TypeScript Engine**: `src/engine/` contains zero DOM, CSS, or React imports.
* **Portable JSON Global State**: The entire campaign run, decks, pending booster packs, and active combat state (including `roundHistory` snapshots) are stored in a single pure JSON structure (`RunStateJSON`). It serializes trivially to `localStorage`, can be exported/imported as a file, and transfers intact to Capacitor/Android or any other platform.

---

## 2. Core Game Loop & Named Phases

Combat flows through four clearly named, intuitive phases each round:

```mermaid
stateDiagram-v2
    [*] --> CardPickPhase: Load Encounter & Draw 2 Cards per Living Hero
    
    state CardPickPhase {
        DrawChoices: Draw 2 cards from each kid's remaining drawPile (reshuffle discardPile when needed)
        SelectAndSwap: Tap card to select, re-tap to unselect, or tap other card to swap
    }

    CardPickPhase --> PlayerTurn: All living kids selected -> Tap 'START ROUND'
    
    state PlayerTurn {
        EnemyIntentsLocked: Enemies lock top-down targets (0 -> 1 -> 2) & show color-coded intent
        ImmediateAction: Tap un-acted Hero -> Tap Enemy to attack immediately (snapshot saved)
        InspectVectors: Tap Enemy (with no hero selected) to toggle intent vector arrow
    }

    PlayerTurn --> EnemyTurn: Tap 'END TURN' below Player Squad
    
    state EnemyTurn {
        TopDownStrikes: Surviving enemies execute committed actions top-down (0 -> 1 -> 2)
        ImmediateKO: Any unit reaching 0 HP (currentHp <= 0) is knocked out immediately
    }

    EnemyTurn --> ResolutionCheck
    
    state ResolutionCheck <<choice>>
    ResolutionCheck --> VictoryScreen: All enemy kids knocked out
    ResolutionCheck --> DefeatScreen: All player kids knocked out
    ResolutionCheck --> CardPickPhase: Surviving kids discard used card & draw for next round

    VictoryScreen --> PackDraft: Stages 1-3 -> Open 3x3 Booster Pack & upgrade decks
    VictoryScreen --> RunCelebration: Stage 4 (The Administration) -> Victory Celebration!
    PackDraft --> CardPickPhase: Advance to next gauntlet fight
    DefeatScreen --> CardPickPhase: Retry current encounter or restart full run
```

---

## 3. Core Mechanics & Refined Rules

### A. Per-Round Card Draw, Deck Cycling & Intrinsic Defense
- **6-Card Decks & Draw/Discard Cycle**:
  - Each hero brings a **6-card deck** into battle.
  - At the start of every round (`CARD_PICK`), each living kid draws **2 cards** from their remaining `drawPile` (parameterized via `DEFAULT_ROUND_CARD_CHOICES` for future flexibility).
  - Each round's used card is discarded into `discardPile` when the round begins. When `drawPile` has fewer cards than needed for the draw, remaining cards are kept and `discardPile` is shuffled to supply the rest and replenish `drawPile`.
- **Intrinsic Unit Health & Damage**:
  - **Max Health (`baseDef`)** is intrinsic to each hero (`heroes.json`) and enemy (`encounters.json`), rather than tied to cards (e.g., Leo 8, Maya 9, Sam 7).
  - Units start battles at full health (`currentHp === baseDef`, e.g., `8/8`) and lose health down to `0` across rounds as they take unblocked damage.
  - **Persistent Shields**: `BattleSlot.shieldTokens` and `applyDamageWithShield` absorb incoming damage before `currentHp` and persist across rounds until absorbed by damage or knockout.
- **Immediate Destruction & Knockout**:
  - Immediately after any attack (including `REVENGE` counter damage), if `currentHp <= 0`, that character is knocked out (`0/8`) for the remainder of the battle (canceling pending enemy turn actions and immediately evaluating Victory/Defeat).

### B. Immediate Action Execution & Top-Down Enemy Intents
1. **Card Selection Phase (`CARD_PICK`)**:
   - Full-screen 3-row layout displays both drawn cards for all 3 heroes simultaneously using the unified `GameCard` component.
   - Tapping a card selects it and dims the other card; tapping the chosen card (or `↩ Undo`) unselects it, and tapping the other card swaps the selection immediately.
   - Once all living heroes have a card picked, **`▶ START ROUND`** appears at the bottom (and hides again if a selection is undone).
2. **Player Turn (`PLAYER_TURN`)**:
   - Enemies lock in **top-down** activation order (`0 → 1 → 2`) and targets at the start of the turn.
   - Enemy cards display their intent directly (`🎯 <Hero> • <X> DMG`, color-coded to the targeted hero's color, plus ally buff info if applicable). Tapping an enemy (with no hero selected) toggles SVG intent vector arrows across the arena.
   - Selecting an un-acted hero (re-tapping untoggles) and tapping an enemy executes that attack **immediately** with Framer Motion lunge/flash/shake choreography, assigning dynamic action order (`1st`, `2nd`, `3rd`) for `ORDER_BONUS` and `BUFF_NEXT_ALLY`, and saving a pre-action snapshot onto `roundHistory` for future Undo support.
   - Requires explicitly pressing **`END TURN`** (placed below the player squad) before enemies act.
3. **Enemy Turn (`ENEMY_TURN`)**:
   - Surviving enemies execute their committed actions sequentially in top-down slot order (`0 → 1 → 2`), with each strike choreographed one by one.
   - After surviving enemies finish, surviving heroes retain remaining health (`currentHp`) and transition to the next round's `CARD_PICK`.

### C. Clean Card Ability Design & Shared Card Language
- **Single Ability Principle**: Standard cards have **at most 1 focused ability** to keep combat fast and readable.
- **Unified `GameCard` Component**: The same collectible card component is used across Booster Pack choices, Kid Decks, and Round Card Picks so cards look identical everywhere in the game.

### D. Portable JSON Schema & Global Run State
The entire game state is 100% JSON-serializable, portable, and easily saved/restored:

```json
{
  "runId": "run_1727360000",
  "currentEncounterIndex": 1,
  "squad": [
    {
      "kidId": "leo",
      "name": "Leo",
      "baseDef": 8,
      "deck": ["strike_vanguard", "hallway_tackle", "quick_jab", "pocket_sand", "rally_shout", "monkey_bars_drop"],
      "activeCardId": "strike_vanguard"
    }
  ],
  "pendingBoosterPack": null,
  "activeBattle": {
    "round": 2,
    "phase": "PLAYER_TURN",
    "playerActionsTaken": 1,
    "roundHistory": [],
    "playerSlots": [
      {
        "kidId": "leo",
        "cardId": "strike_vanguard",
        "baseDef": 8,
        "currentHp": 5,
        "shieldTokens": 0,
        "hasActed": true,
        "isKnockedOut": false,
        "drawPile": ["hallway_tackle", "quick_jab", "pocket_sand", "rally_shout", "monkey_bars_drop"],
        "discardPile": ["strike_vanguard"]
      }
    ],
    "enemySlots": [],
    "combatLog": ["Action #1: Leo hits Monitor Tim for 5 damage [0/5 HP]."]
  }
}
```

### E. Mobile Portrait Layout & Long-Press Inspection
Optimized for single-handed mobile portrait play (390px–430px wide):

- **Top HUD**: Stage badge, encounter title, round counter, turn indicator, live combat log ticker, sound toggle, full log modal, and restart button.
- **Decluttered Arena**:
  - **Left Column (Player Squad)**: 3 clean hero cards (`ATK`, `currentHp/baseDef`, pip bar, `READY` / `SELECTED` / `✓ ACTED` status) with the **`END TURN`** button directly underneath.
  - **Center Divider (`24px`)**: Sleek vertical divider and SVG layer for toggled enemy intent / ally-buff arrows.
  - **Right Column (Opponent Squad)**: 3 rival cards with color-coded intent message (`🎯 <Hero> • <X> DMG`) and non-pulsing target highlights when inspected.
- **Long-Press Detailed Inspector**:
  - Long-pressing (or right-clicking on desktop) any arena card opens `CardInspectorModal` showing active modifiers, remaining health pips, ability details, and enemy intent breakdown without cluttering the arena cards.

### F. Nostalgic 4-Stage Gauntlet & 3×3 Squad Booster Packs
- **Gauntlet Encounters**:
  - **Battle 1: Hallway Patrol** (Hallway monitors & rule-sticklers) $\rightarrow$ Booster Pack Draft
  - **Battle 2: Math Olympians** (Chess & puzzle club, calculation combos) $\rightarrow$ Booster Pack Draft
  - **Battle 3: The School Bullies** (Aggro, heavy hits, Taunt blockade) $\rightarrow$ Booster Pack Draft
  - **Battle 4 (BOSS): The Administration** (VP Briggs, VP Martinez & Principal Vance) $\rightarrow$ Victory Celebration Screen!
- **3×3 Squad Booster Pack (`PackDraftScreen`)**:
  - Displays 1 row of 3 square booster card choices above 2 rows of 3 square deck cards (`6` cards total).
  - Uses an explicit 2-step flow: pick a booster card, then pick which deck card to swap out (no auto-default swap).
  - Enforces reviewing all 3 heroes via tabs (`Leo`, `Maya`, `Sam`) and a single contextual footer button (`SKIP`, `NEXT →`, or `START STAGE X →`).
  - > [!NOTE]
    > **Draft Tuning Consideration**: This may be scaled down to **1 total card pick** per booster pack in future iterations depending on playtesting balance and run pace.

---

## 4. Implementation Milestones

### Milestone 1: Pure TypeScript Core Engine & Test Suite (Sprint 1)
- [x] Portable JSON schemas (`cards.json`, `heroes.json`, `encounters.json`).
- [x] Portable `RunStateJSON` global state machine.
- [x] Pure TypeScript battle engine:
  - Per-round `CARD_PICK` draw/discard cycling (`drawPile` / `discardPile`).
  - **Player Turn**: Immediate click-to-act execution with `roundHistory` Undo snapshots.
  - **Enemy Turn**: Top-down (`0 → 1 → 2`) committed AI intents and sequential execution.
  - **Immediate Knockouts & Resolution**: Intrinsic `baseDef`, round-shield logic, revenge/underdog/taunt passives, and win/defeat checks.
- [x] Vitest unit test suite covering card draw/discard cycling, immediate actions, undo, shields, ordering, and passives.

### Milestone 2: Arena, Card Pick & Inspector UI (Sprint 2)
- [x] Mobile portrait viewport container (390px–430px wide, centered on desktop).
- [x] Full-screen 3-row `CardPickScreen` with toggle-off, direct swap, and dynamic `START ROUND` button.
- [x] Decluttered arena layout: Left player squad + `END TURN` below, slim center vector divider, right rival squad with color-coded intent lines, and Top HUD.
- [x] Long-press `CardInspectorModal` showing base stats, modifier breakdown, intrinsic DEF pips, and ability text.

### Milestone 3: Combat Feedback, Juice & Audio Synthesizer (Sprint 3)
- [x] Framer Motion combat choreography:
  - Immediate player lunges and sequential top-down enemy attack lunges across the center line.
  - Red hit flash and arena screen shake on heavy hits/knockouts.
  - Floating damage/taunt/counter callouts and animated KO stamp slams.
- [x] Web Audio API synthesizer for retro sound effects (card snaps, attack hits, buffs, knockouts, school bell, victory chime).

### Milestone 4: Squad Pack Draft & The Administration Boss Gauntlet (Sprint 4)
- [x] Squad Booster Pack screen (`3×3` square `GameCard` grid, 2-step swap, all-3-hero review with `SKIP` / `NEXT →`).
- [x] 4-stage gauntlet: Hallway Patrol $\rightarrow$ Math Olympians $\rightarrow$ School Bullies $\rightarrow$ The Administration (Principal & 2 VPs).
- [x] Encounter retry, run restart, and final victory celebration screens.
- [x] LocalStorage run persistence across battles, drafts, and completed runs using `RunStateJSON`.

---

## 5. Game Ideas & Brainstorming

This section collects potential mechanics and tuning ideas for consideration:

* **Defense-as-Offense ("Bulwark / Shield Bash")**:
  - Because DEF remains static and damage accumulates via tokens, cards could feature abilities like: *"Shield Slam: Deals damage equal to this card's DEF instead of ATK"* or crew passives like *"Bulwark Leader: Allies deal damage equal to their DEF"*, enabling tanky kids to deal massive burst damage.
* **Draft Reward Pacing**:
  - Compare full squad drafting (1 card per kid per booster) vs. single draft pick (1 card total per booster) to evaluate draft tension and game length.
* **Scapegoat / Decoy Synergies**:
  - Pairing cards that draw hits (Taunt/Distraction) with allies that gain buffs on teammate knockouts ("Last Kid Standing").
* **Detention Deck / Status Conditions**:
  - Temporary debuffs like "Hall Pass Revoked" (delayed action) or "Paper Airplane" (random target disruption).

---

## 6. Future Work & UI Polish TODOs

- [x] **Undo Button UI**: Surface `undoLastPlayerAction` in the HUD/Arena to step back through player actions within a round.
- [x] **Auto-End Turn Setting Toggle**: Add a settings toggle allowing players to optionally skip pressing **End Turn** once all living kids have acted.
- [x] **Order / Synergy Bonus Preview Display**: Show a visual indicator on player cards when a conditional bonus (e.g., `ORDER_BONUS` or pending `Rally Shout` buff) is currently possible for the next action.
- [ ] **AI Enemy Logic & Move Selection API**: Create an API integration to use AI for enemy logic, targeting, and move selection.
- [ ] **Player Strategy Synergies**: Create synergies among players' strategies to make combat more tactical and fun.
- [ ] **Stage & Card-Flow Animations**: Add animations to explain what is happening at each stage (e.g., drawing two cards from a deck before each round, discarding the unchosen card).
- [ ] **Challenge-Type Card Themes**: Create distinct card themes for each challenge type.
- [ ] **Themed Teams & Boss Gyms ("Pokémon Gym" / "Zelda Dungeon" Style)**: Build distinct enemy group archetypes with matching strategies for both basic overworld encounters and bosses:
  - **Basic Overworld Group Archetypes**: Repeatable encounters against themed cliques (e.g., *Bullies* who brute-force with pure high-ATK cards and no synergy, *Skater Kids* who focus on poison/damage-over-time), with each defeated group awarding a booster pack.
  - **Boss Teams (Gym Progression)**: Harder, signature themed boss encounters that employ more complex strategies; beating all boss teams is required to win the game (like Pokémon Gyms). Boss battles also award upgraded booster packs (e.g., guaranteed rare per kid, all rares, or higher rarity odds).
- [ ] **Overworld**: Create an overworld for navigating between themed areas, repeatable basic clique encounters (to earn booster packs), and boss/gym encounters.
- [x] **Persistent Shields Across Rounds**: Persist shield tokens across rounds instead of clearing them at round end so shields on enemies actually absorb incoming player damage on the next turn.
- [ ] **Card Power Rating & Rarity System**: Create a card power rating system to balance the game, assign rarity to stronger cards, and estimate card strength in a vacuum before playtesting (e.g., a vanilla 2 ATK card with no powers rates 2, a vanilla 4 ATK card rates 4; ability/power weights to be designed and fine-tuned).
- [ ] **Early-2000s Monster/TCG Card Flavor Overhaul**: Separate the framing theme from the in-universe card game — keep the surrounding story and characters middle-school themed, while re-theming the cards themselves as nostalgic early-2000s monsters/collectible creatures (rather than middle-school actions/items).
- [ ] **Retro Easter-Egg Mini-Game (Nokia Snake)**: Add a hidden 90s/early-2000s easter-egg mini-game (e.g., playing Snake on a classic Nokia-style monochrome LCD phone screen).
