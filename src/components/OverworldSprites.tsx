import React from 'react';
import { OverworldDirection, OverworldTileType } from '../models/types';
import {
  getNpcSpriteRects,
  getPlayerSpriteRects,
  getTileSpriteRects,
  PixelRect,
  SPRITE_SIZE,
} from '../models/overworldSprites';

interface PixelSvgProps {
  rects: PixelRect[];
  className?: string;
  ariaLabel?: string;
}

const PixelSvg: React.FC<PixelSvgProps> = React.memo(
  ({ rects, className, ariaLabel }) => (
    <svg
      viewBox={`0 0 ${SPRITE_SIZE} ${SPRITE_SIZE}`}
      shapeRendering="crispEdges"
      className={className}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
    >
      {rects.map((rect, idx) => (
        <rect
          key={idx}
          x={rect.x}
          y={rect.y}
          width={rect.width}
          height={rect.height}
          fill={rect.fill}
        />
      ))}
    </svg>
  )
);

interface OverworldTileSpriteProps {
  tileType: OverworldTileType;
  className?: string;
}

export const OverworldTileSprite: React.FC<OverworldTileSpriteProps> =
  React.memo(({ tileType, className = 'ow-tile-svg' }) => (
    <PixelSvg rects={getTileSpriteRects(tileType)} className={className} />
  ));

interface OverworldPlayerSpriteProps {
  facing: OverworldDirection;
  stepFrame: 0 | 1;
  className?: string;
}

export const OverworldPlayerSprite: React.FC<OverworldPlayerSpriteProps> =
  React.memo(({ facing, stepFrame, className = 'ow-player-svg' }) => (
    <PixelSvg
      rects={getPlayerSpriteRects(facing, stepFrame)}
      className={className}
      ariaLabel={`Hero facing ${facing.toLowerCase()}`}
    />
  ));

interface OverworldNpcSpriteProps {
  nodeId: string;
  label?: string;
  className?: string;
}

export const OverworldNpcSprite: React.FC<OverworldNpcSpriteProps> = React.memo(
  ({ nodeId, label, className = 'ow-npc-svg' }) => (
    <PixelSvg
      rects={getNpcSpriteRects(nodeId)}
      className={className}
      ariaLabel={label}
    />
  )
);
