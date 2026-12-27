import { OverworldDirection, OverworldTileType } from './types';

export type SpriteGrid = readonly string[];
export type SpritePalette = Readonly<Record<string, string>>;

export interface PixelRect {
  x: number;
  y: number;
  width: number;
  height: number;
  fill: string;
}

export const SPRITE_SIZE = 16;

const GB_PALETTE: SpritePalette = {
  K: '#161826',
  W: '#f7f3df',
  S: '#f5d0a9',
  D: '#d4a373',
  R: '#d9383a',
  r: '#9e2326',
  B: '#256bd4',
  b: '#184791',
  G: '#2a9d54',
  g: '#1a6636',
  L: '#7bc96f',
  Y: '#f5b935',
  y: '#c48914',
  P: '#7838c9',
  p: '#4d2285',
  C: '#4b79b8',
  c: '#2d4d7a',
  T: '#c9b48a',
  t: '#a68f63',
  M: '#dfd1a7',
  m: '#b8a472',
  H: '#ece4c7',
  h: '#d4caa4',
  N: '#343a54',
  n: '#4e5678',
  A: '#8f3548',
  a: '#682131',
  O: '#b57b3d',
  o: '#7d5022',
  E: '#23533a',
  e: '#163826',
  X: '#c8bfa6',
  x: '#a59b82',
};

export function mirrorSpriteGrid(grid: SpriteGrid): SpriteGrid {
  return grid.map((row) => row.split('').reverse().join(''));
}

export function compileSpriteGrid(
  grid: SpriteGrid,
  palette: SpritePalette = GB_PALETTE
): PixelRect[] {
  if (grid.length !== SPRITE_SIZE) {
    throw new Error(`Expected ${SPRITE_SIZE} rows, received ${grid.length}.`);
  }

  const rects: PixelRect[] = [];

  for (let y = 0; y < SPRITE_SIZE; y++) {
    const row = grid[y];
    if (row.length !== SPRITE_SIZE) {
      throw new Error(
        `Row ${y} expected length ${SPRITE_SIZE}, received ${row.length}.`
      );
    }

    let x = 0;
    while (x < SPRITE_SIZE) {
      const ch = row[x];
      if (ch === '.') {
        x += 1;
        continue;
      }

      const fill = palette[ch];
      if (!fill) {
        throw new Error(`Unknown palette key '${ch}' at (${x},${y}).`);
      }

      let runLength = 1;
      while (x + runLength < SPRITE_SIZE && row[x + runLength] === ch) {
        runLength += 1;
      }

      rects.push({ x, y, width: runLength, height: 1, fill });
      x += runLength;
    }
  }

  return rects;
}

const PLAYER_DOWN_0: SpriteGrid = [
  '....KKKKKKKK....',
  '...KRRRRRRRRK...',
  '..KRRRRWWRRRRK..',
  '..KRRRRRRRRRRK..',
  '..KKKKKKKKKKKK..',
  '...KSSSSSSSSK...',
  '...KSKSSSSKSK...',
  '...KSSSSSSSSK...',
  '....KDDDDDDK....',
  '...KRRRRRRRRK...',
  '..KSRRWWRRRRSK..',
  '..KSRRRRRRRRSK..',
  '...KKBBBBBBKK...',
  '....KBBKKBBK....',
  '....KBBKKBBK....',
  '....KKKK.KKK....',
];

const PLAYER_DOWN_1: SpriteGrid = [
  '....KKKKKKKK....',
  '...KRRRRRRRRK...',
  '..KRRRRWWRRRRK..',
  '..KRRRRRRRRRRK..',
  '..KKKKKKKKKKKK..',
  '...KSSSSSSSSK...',
  '...KSKSSSSKSK...',
  '...KSSSSSSSSK...',
  '....KDDDDDDK....',
  '...KRRRRRRRRK...',
  '..KSRRWWRRRRSK..',
  '...KRRRRRRRRK...',
  '...KKBBBBBBKK...',
  '...KBBK..KBBK...',
  '...KKK....KBBK..',
  '..........KKKK..',
];

const PLAYER_UP_0: SpriteGrid = [
  '....KKKKKKKK....',
  '...KRRRRRRRRK...',
  '..KRRRRRRRRRRK..',
  '..KRRRRrrRRRRK..',
  '..KKKKKKKKKKKK..',
  '...KooooooooK...',
  '...KooooooooK...',
  '....KKKKKKKK....',
  '...KRRYYYYRRK...',
  '..KSRRYyyYRRSK..',
  '..KSRRYyyYRRSK..',
  '...KRRYYYYRRK...',
  '...KKBBBBBBKK...',
  '....KBBKKBBK....',
  '....KBBKKBBK....',
  '....KKKK.KKK....',
];

const PLAYER_UP_1: SpriteGrid = [
  '....KKKKKKKK....',
  '...KRRRRRRRRK...',
  '..KRRRRRRRRRRK..',
  '..KRRRRrrRRRRK..',
  '..KKKKKKKKKKKK..',
  '...KooooooooK...',
  '...KooooooooK...',
  '....KKKKKKKK....',
  '...KRRYYYYRRK...',
  '..KSRRYyyYRRSK..',
  '...KRRYYYYRRK...',
  '...KRRYYYYRRK...',
  '...KKBBBBBBKK...',
  '...KBBK..KBBK...',
  '...KKK....KBBK..',
  '..........KKKK..',
];

const PLAYER_LEFT_0: SpriteGrid = [
  '....KKKKKKKK....',
  '...KRRRRRRRRK...',
  '.KKKRRRRRRRRK...',
  '.KRRRRRRRRRRK...',
  '..KKKKKKKKKKK...',
  '...KSSSSSSooK...',
  '...KSKSSSSooK...',
  '...KSSSSSSooK...',
  '....KDDDDDKK....',
  '...KRRRRRYYYK...',
  '...KSRRRRYyyK...',
  '...KSRRRRYyyK...',
  '....KBBBBYYK....',
  '....KBBKKBBK....',
  '....KBBKKBBK....',
  '...KKKK..KKK....',
];

const PLAYER_LEFT_1: SpriteGrid = [
  '....KKKKKKKK....',
  '...KRRRRRRRRK...',
  '.KKKRRRRRRRRK...',
  '.KRRRRRRRRRRK...',
  '..KKKKKKKKKKK...',
  '...KSSSSSSooK...',
  '...KSKSSSSooK...',
  '...KSSSSSSooK...',
  '....KDDDDDKK....',
  '...KRRRRRYYYK...',
  '..KSRRRRRYyyK...',
  '...KRRRRRYyyK...',
  '....KBBBBYYK....',
  '...KBBK..KBBK...',
  '..KBBK....KBBK..',
  '..KKK......KKK..',
];

const PLAYER_RIGHT_0 = mirrorSpriteGrid(PLAYER_LEFT_0);
const PLAYER_RIGHT_1 = mirrorSpriteGrid(PLAYER_LEFT_1);

const PLAYER_GRIDS: Record<OverworldDirection, readonly [SpriteGrid, SpriteGrid]> = {
  DOWN: [PLAYER_DOWN_0, PLAYER_DOWN_1],
  UP: [PLAYER_UP_0, PLAYER_UP_1],
  LEFT: [PLAYER_LEFT_0, PLAYER_LEFT_1],
  RIGHT: [PLAYER_RIGHT_0, PLAYER_RIGHT_1],
};

const NPC_HALL_PATROL: SpriteGrid = [
  '....KKKKKKKK....',
  '...KCCCCCCCCK...',
  '..KCCCCYYCCCCK..',
  '..KKKKKKKKKKKK..',
  '...KSSSSSSSSK...',
  '...KSKSSSSKSK...',
  '...KSSSSSSSSK...',
  '....KDDDDDDK....',
  '...KYYYYYYYYK...',
  '..KSYYCCCCYYSK..',
  '..KSYYCCCCYYSK..',
  '...KYYYYYYYYK...',
  '...KKNNNNNNKK...',
  '....KNNKKNNK....',
  '....KNNKKNNK....',
  '....KKKKKKKK....',
];

const NPC_MATH_CLUB: SpriteGrid = [
  '....KKKKKKKK....',
  '...KooooooooK...',
  '..KooKooooKooK..',
  '..KooooooooooK..',
  '...KSSSSSSSSK...',
  '..KKWKKSSKKWKK..',
  '..KKWKKSSKKWKK..',
  '...KSSSSSSSSK...',
  '...KBBBBBBBBK...',
  '..KSBWWWWWWBSK..',
  '..KSBWWBBWWBSK..',
  '...KBBBBBBBBK...',
  '...KKttttttKK...',
  '....KttKKttK....',
  '....KttKKttK....',
  '....KKKKKKKK....',
];

const NPC_SCHOOL_BULLIES: SpriteGrid = [
  '...KK.KKKK.KK...',
  '...KKKKKKKKKK...',
  '..KKKrrrrrrKKK..',
  '..KrrrrrrrrrrK..',
  '...KSSSSSSSSK...',
  '...KKSKSSKSKK...',
  '...KSSSSSSSSK...',
  '....KDDDDDDK....',
  '..KKNNNNNNNNKK..',
  '..KSNNRRRRNNSK..',
  '..KSNNRRRRNNSK..',
  '...KNNNNNNNNK...',
  '...KKbbbbbbKK...',
  '....KbbKKbbK....',
  '....KbbKKbbK....',
  '...KKKK..KKKK...',
];

const NPC_ADMINISTRATION: SpriteGrid = [
  '....KK.KK.KK....',
  '...KYYYYYYYYK...',
  '...KYYRYYRYYK...',
  '...KKKKKKKKKK...',
  '...KSSSSSSSSK...',
  '..KKNKKSSKKNKK..',
  '...KSSDDDDSSK...',
  '....KDDDDDDK....',
  '..KKNNNNNNNNKK..',
  '..KNNWWrrWWNNK..',
  '..KNNNWrrWNNNK..',
  '..KNNNNrrNNNNK..',
  '...KKNNNNNNKK...',
  '....KNNKKNNK....',
  '....KNNKKNNK....',
  '...KKKKKKKKKK...',
];

const NPC_DEFAULT: SpriteGrid = [
  '....KKKKKKKK....',
  '...KPPPPPPPPK...',
  '..KPPPPPPPPPPK..',
  '..KKKKKKKKKKKK..',
  '...KSSSSSSSSK...',
  '...KSKSSSSKSK...',
  '...KSSSSSSSSK...',
  '....KDDDDDDK....',
  '...KPPPPPPPPK...',
  '..KSPWWWWWWPSK..',
  '..KSPPPPPPPPSK..',
  '...KKNNNNNNKK...',
  '....KNNKKNNK....',
  '....KNNKKNNK....',
  '....KKKKKKKK....',
  '................',
];

const NPC_GRIDS: Record<string, SpriteGrid> = {
  node_hallway_patrol: NPC_HALL_PATROL,
  node_math_olympians: NPC_MATH_CLUB,
  node_school_bullies: NPC_SCHOOL_BULLIES,
  node_administration: NPC_ADMINISTRATION,
};

const TILE_WALL: SpriteGrid = [
  'KKKKKKKKKKKKKKKK',
  'nnnnnnnKnnnnnnnK',
  'nnnnnnnKnnnnnnnK',
  'NNNNNNNKNNNNNNNK',
  'KKKKKKKKKKKKKKKK',
  'nnnKnnnnnnnKnnnn',
  'nnnKnnnnnnnKnnnn',
  'NNNKNNNNNNNKNNNN',
  'KKKKKKKKKKKKKKKK',
  'nnnnnnnKnnnnnnnK',
  'nnnnnnnKnnnnnnnK',
  'NNNNNNNKNNNNNNNK',
  'KKKKKKKKKKKKKKKK',
  'nnnKnnnnnnnKnnnn',
  'NNNKNNNNNNNKNNNN',
  'KKKKKKKKKKKKKKKK',
];

const TILE_HALLWAY: SpriteGrid = [
  'HHHHHHHHhhhhhhhh',
  'HHHHHHHHhhhhhhhh',
  'HHHHHHHHhhhhhhhh',
  'HHHHHHHHhhhhhhhh',
  'HHHHHHHHhhhhhhhh',
  'HHHHHHHHhhhhhhhh',
  'HHHHHHHHhhhhhhhh',
  'HHHHHHHHhhhhhhhh',
  'hhhhhhhhHHHHHHHH',
  'hhhhhhhhHHHHHHHH',
  'hhhhhhhhHHHHHHHH',
  'hhhhhhhhHHHHHHHH',
  'hhhhhhhhHHHHHHHH',
  'hhhhhhhhHHHHHHHH',
  'hhhhhhhhHHHHHHHH',
  'hhhhhhhhHHHHHHHH',
];

const TILE_FLOOR: SpriteGrid = [
  'MMMMMMMMMMMMMMMM',
  'MMMMMMMMMMMMMMMM',
  'MMmMMMMMMMMMMMMM',
  'mmmmmmmmmmmmmmmm',
  'MMMMMMMMMMMMMMMM',
  'MMMMMMMMMMmMMMMM',
  'MMMMMMMMMMMMMMMM',
  'mmmmmmmmmmmmmmmm',
  'MMMMMMMMMMMMMMMM',
  'MMMMmMMMMMMMMMMM',
  'MMMMMMMMMMMMMMMM',
  'mmmmmmmmmmmmmmmm',
  'MMMMMMMMMMMMMMMM',
  'MMMMMMMMMMMMmMMM',
  'MMMMMMMMMMMMMMMM',
  'mmmmmmmmmmmmmmmm',
];

const TILE_CARPET: SpriteGrid = [
  'aaaaaaaaaaaaaaaa',
  'aYYYYYYYYYYYYYYa',
  'aYAAAAAAAAAAAAYa',
  'aYAaaAAAAAAaaAYa',
  'aYAaAAAAAAAAaAYa',
  'aYAAAAAAAAAAAAYa',
  'aYAAAAaAAaAAAAYa',
  'aYAAAAaaaaAAAAYa',
  'aYAAAAaaaaAAAAYa',
  'aYAAAAaAAaAAAAYa',
  'aYAAAAAAAAAAAAYa',
  'aYAaAAAAAAAAaAYa',
  'aYAaaAAAAAAaaAYa',
  'aYAAAAAAAAAAAAYa',
  'aYYYYYYYYYYYYYYa',
  'aaaaaaaaaaaaaaaa',
];

const TILE_GRASS: SpriteGrid = [
  'LLLLLLLLLLLLLLLL',
  'LLgLLGLLLLgLLGLL',
  'LLGgGLLLLLGgGLLL',
  'LLLGGLLLLLLGGLLL',
  'LLLLLLLLLLLLLLLL',
  'LLLLLgLLGLLLLLLL',
  'LLLLLGgGLLLLgLLG',
  'LLLLLLGGLLLLGgGL',
  'LLLLLLLLLLLLLGGL',
  'LgLLGLLLLLLLLLLL',
  'LGgGLLLLLgLLGLLL',
  'LLGGLLLLLGgGLLLL',
  'LLLLLLLLLLGGLLLL',
  'LLLLgLLGLLLLgLLG',
  'LLLLGgGLLLLLGgGL',
  'LLLLLLLLLLLLLLLL',
];

const TILE_COURTYARD: SpriteGrid = [
  'XXXXXXXXXXXXXXxX',
  'XXXXXXXXXXXXXXxX',
  'XXXXXXXXXXXXXXxX',
  'XXXXXXXXXXXXXXxX',
  'XXXXXXXXXXXXXXxX',
  'XXXXXXXXXXXXXXxX',
  'XXXXXXXXXXXXXXxX',
  'xxxxxxxxxxxxxxxx',
  'XXXXXXxXXXXXXXXX',
  'XXXXXXxXXXXXXXXX',
  'XXXXXXxXXXXXXXXX',
  'XXXXXXxXXXXXXXXX',
  'XXXXXXxXXXXXXXXX',
  'XXXXXXxXXXXXXXXX',
  'XXXXXXxXXXXXXXXX',
  'xxxxxxxxxxxxxxxx',
];

const TILE_DOOR: SpriteGrid = [
  'oooooooooooooooK',
  'oYYYYYYYYYYYYYoK',
  'oYoooooooooooYoK',
  'oYoYYYYYYYYYoYoK',
  'oYoYoooooooYoYoK',
  'oYoYoYYYYYoYoYoK',
  'oYoYoYoooYoYoYoK',
  'oYoYoYoYoYoYoYoK',
  'oYoYoYoYoYoYoYoK',
  'oYoYoYoooYoYoYoK',
  'oYoYoYYYYYoYoYoK',
  'oYoYoooooooYoYoK',
  'oYoYYYYYYYYYoYoK',
  'oYoooooooooooYoK',
  'oYYYYYYYYYYYYYoK',
  'KKKKKKKKKKKKKKKK',
];

const TILE_LOCKER: SpriteGrid = [
  'KKKKKKKKKKKKKKKK',
  'KCCCCCCKKCCCCCCK',
  'KCccccCKKCccccCK',
  'KCCCCCCKKCCCCCCK',
  'KCccccCKKCccccCK',
  'KCCCCCCKKCCCCCCK',
  'KCCCCCCKKCCCCCCK',
  'KCCCCCYKKCCCCCYK',
  'KCCCCCCKKCCCCCCK',
  'KCCCCCCKKCCCCCCK',
  'KCCCCCCKKCCCCCCK',
  'KCCCCCCKKCCCCCCK',
  'KCccccCKKCccccCK',
  'KCCCCCCKKCCCCCCK',
  'KccccccKKccccccK',
  'KKKKKKKKKKKKKKKK',
];

const TILE_DESK: SpriteGrid = [
  'MMMMMMMMMMMMMMMM',
  'MKKKKKKKKKKKKKKM',
  'MKOOOOOOOOOOOOKM',
  'MKOOWWWWOOOOOOKM',
  'MKOOWbbWOOOOOOKM',
  'MKOOWWWWOOOOOOKM',
  'MKOOOOOOOOOOOOKM',
  'MKooooooooooooKM',
  'MKKKKKKKKKKKKKKM',
  'MMKooKMMMMKooKMM',
  'MMKooKMMMMKooKMM',
  'MMKooKMMMMKooKMM',
  'MMKooKMMMMKooKMM',
  'MMKKKKMMMMKKKKMM',
  'MMMMMMMMMMMMMMMM',
  'mmmmmmmmmmmmmmmm',
];

const TILE_CHALKBOARD: SpriteGrid = [
  'KKKKKKKKKKKKKKKK',
  'KOOOOOOOOOOOOOOK',
  'KOEEEEEEEEEEEEOK',
  'KOEeEEWWEEWEEEOK',
  'KOEEEEEWEEEEEEOK',
  'KOEEEEWWEEWWEEOK',
  'KOEEEEEEEEEEEEOK',
  'KOEEWWWWWEEEEEOK',
  'KOEEEEEEEEEEEEOK',
  'KOEEEEEEEEWWEEOK',
  'KOEEEEEEEEEEEEOK',
  'KOeeeeeeeeeeeeOK',
  'KOOOWWOOOOYYOOOK',
  'KooooooooooooooK',
  'KKKKKKKKKKKKKKKK',
  'MMMMMMMMMMMMMMMM',
];

const TILE_GRIDS: Record<OverworldTileType, SpriteGrid> = {
  wall: TILE_WALL,
  hallway: TILE_HALLWAY,
  floor: TILE_FLOOR,
  carpet: TILE_CARPET,
  grass: TILE_GRASS,
  courtyard: TILE_COURTYARD,
  door: TILE_DOOR,
  locker: TILE_LOCKER,
  desk: TILE_DESK,
  chalkboard: TILE_CHALKBOARD,
};

const COMPILED_PLAYER_SPRITES: Record<
  OverworldDirection,
  readonly [PixelRect[], PixelRect[]]
> = {
  DOWN: [
    compileSpriteGrid(PLAYER_GRIDS.DOWN[0]),
    compileSpriteGrid(PLAYER_GRIDS.DOWN[1]),
  ],
  UP: [
    compileSpriteGrid(PLAYER_GRIDS.UP[0]),
    compileSpriteGrid(PLAYER_GRIDS.UP[1]),
  ],
  LEFT: [
    compileSpriteGrid(PLAYER_GRIDS.LEFT[0]),
    compileSpriteGrid(PLAYER_GRIDS.LEFT[1]),
  ],
  RIGHT: [
    compileSpriteGrid(PLAYER_GRIDS.RIGHT[0]),
    compileSpriteGrid(PLAYER_GRIDS.RIGHT[1]),
  ],
};

const COMPILED_NPC_SPRITES: Record<string, PixelRect[]> = Object.fromEntries(
  Object.entries(NPC_GRIDS).map(([id, grid]) => [id, compileSpriteGrid(grid)])
);

const COMPILED_DEFAULT_NPC = compileSpriteGrid(NPC_DEFAULT);

const COMPILED_TILE_SPRITES: Record<OverworldTileType, PixelRect[]> = {
  wall: compileSpriteGrid(TILE_GRIDS.wall),
  hallway: compileSpriteGrid(TILE_GRIDS.hallway),
  floor: compileSpriteGrid(TILE_GRIDS.floor),
  carpet: compileSpriteGrid(TILE_GRIDS.carpet),
  grass: compileSpriteGrid(TILE_GRIDS.grass),
  courtyard: compileSpriteGrid(TILE_GRIDS.courtyard),
  door: compileSpriteGrid(TILE_GRIDS.door),
  locker: compileSpriteGrid(TILE_GRIDS.locker),
  desk: compileSpriteGrid(TILE_GRIDS.desk),
  chalkboard: compileSpriteGrid(TILE_GRIDS.chalkboard),
};

export function getPlayerSpriteRects(
  facing: OverworldDirection,
  stepFrame: 0 | 1
): PixelRect[] {
  return COMPILED_PLAYER_SPRITES[facing][stepFrame];
}

export function getNpcSpriteRects(nodeId: string): PixelRect[] {
  return COMPILED_NPC_SPRITES[nodeId] ?? COMPILED_DEFAULT_NPC;
}

export function getTileSpriteRects(tileType: OverworldTileType): PixelRect[] {
  return COMPILED_TILE_SPRITES[tileType];
}

export function getAllTileGrids(): Readonly<Record<OverworldTileType, SpriteGrid>> {
  return TILE_GRIDS;
}

export function getAllPlayerGrids(): Readonly<
  Record<OverworldDirection, readonly [SpriteGrid, SpriteGrid]>
> {
  return PLAYER_GRIDS;
}

export function getAllNpcGrids(): Readonly<Record<string, SpriteGrid>> {
  return NPC_GRIDS;
}
