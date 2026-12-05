import React, { useEffect, useState } from 'react';
import { BattleState } from '../models/types';
import { HERO_CATALOG } from '../data/catalogs';
import { getEnemyIntentInfo } from '../engine/battleEngine';

interface TargetingVectorsProps {
  battle: BattleState;
  inspectedEnemyIndex: number | null;
  arenaContainerRef: React.RefObject<HTMLDivElement | null>;
}

interface AttackVector {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  damage: number;
  color: string;
}

interface BuffVector {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  amount: number;
}

interface ShieldVector {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  amount: number;
  isSelf: boolean;
}

export const TargetingVectors: React.FC<TargetingVectorsProps> = ({
  battle,
  inspectedEnemyIndex,
  arenaContainerRef,
}) => {
  const [attackVector, setAttackVector] = useState<AttackVector | null>(null);
  const [buffVector, setBuffVector] = useState<BuffVector | null>(null);
  const [shieldVector, setShieldVector] = useState<ShieldVector | null>(null);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const updateCoordinates = () => {
      if (!arenaContainerRef.current || inspectedEnemyIndex === null) {
        setAttackVector(null);
        setBuffVector(null);
        setShieldVector(null);
        return;
      }

      const intent = getEnemyIntentInfo(battle, inspectedEnemyIndex);
      if (!intent) {
        setAttackVector(null);
        setBuffVector(null);
        setShieldVector(null);
        return;
      }

      const containerRect = arenaContainerRef.current.getBoundingClientRect();
      setDimensions({ width: containerRect.width, height: containerRect.height });

      const enemyElem = document.getElementById(`enemy-slot-${inspectedEnemyIndex}`);
      if (!enemyElem) {
        setAttackVector(null);
        setBuffVector(null);
        setShieldVector(null);
        return;
      }
      const eRect = enemyElem.getBoundingClientRect();

      if (intent.intentKind === 'SHIELD' && intent.effectiveTargetIndex !== null) {
        setAttackVector(null);
        const allyElem = document.getElementById(
          `enemy-slot-${intent.effectiveTargetIndex}`
        );
        if (allyElem) {
          const aRect = allyElem.getBoundingClientRect();
          const isSelf = intent.effectiveTargetIndex === inspectedEnemyIndex;
          setShieldVector({
            x1: eRect.left - containerRect.left,
            y1: eRect.top + eRect.height * (isSelf ? 0.35 : 0.6) - containerRect.top,
            x2: aRect.left - containerRect.left,
            y2: aRect.top + aRect.height * (isSelf ? 0.72 : 0.4) - containerRect.top,
            amount: intent.projectedShield,
            isSelf,
          });
        } else {
          setShieldVector(null);
        }
      } else {
        setShieldVector(null);
        if (intent.effectiveTargetIndex !== null) {
          const playerElem = document.getElementById(
            `player-slot-${intent.effectiveTargetIndex}`
          );
          const targetSlot = battle.playerSlots[intent.effectiveTargetIndex];
          const targetHero = targetSlot
            ? HERO_CATALOG.find((h) => h.id === targetSlot.kidId)
            : null;
          const targetColor = targetHero?.color || '#f43f5e';

          if (playerElem) {
            const pRect = playerElem.getBoundingClientRect();
            setAttackVector({
              x1: eRect.left - containerRect.left,
              y1: eRect.top + eRect.height / 2 - containerRect.top,
              x2: pRect.right - containerRect.left,
              y2: pRect.top + pRect.height / 2 - containerRect.top,
              damage: intent.projectedDamage,
              color: targetColor,
            });
          } else {
            setAttackVector(null);
          }
        } else {
          setAttackVector(null);
        }
      }

      if (intent.buffTargetIndex !== null && intent.buffAmount > 0) {
        const allyElem = document.getElementById(`enemy-slot-${intent.buffTargetIndex}`);
        if (allyElem) {
          const aRect = allyElem.getBoundingClientRect();
          setBuffVector({
            x1: eRect.left - containerRect.left,
            y1: eRect.top + eRect.height * 0.7 - containerRect.top,
            x2: aRect.left - containerRect.left,
            y2: aRect.top + aRect.height * 0.3 - containerRect.top,
            amount: intent.buffAmount,
          });
        } else {
          setBuffVector(null);
        }
      } else {
        setBuffVector(null);
      }
    };

    updateCoordinates();
    window.addEventListener('resize', updateCoordinates);
    const timer = setTimeout(updateCoordinates, 40);
    return () => {
      window.removeEventListener('resize', updateCoordinates);
      clearTimeout(timer);
    };
  }, [battle, inspectedEnemyIndex, arenaContainerRef]);

  if (
    inspectedEnemyIndex === null ||
    (!attackVector && !buffVector && !shieldVector) ||
    dimensions.width === 0
  ) {
    return null;
  }

  return (
    <svg
      className="targeting-vectors-svg"
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: dimensions.width,
        height: dimensions.height,
        pointerEvents: 'none',
        zIndex: 14,
      }}
      viewBox={`0 0 ${dimensions.width} ${dimensions.height}`}
    >
      <defs>
        <marker
          id="intent-arrowhead-attack"
          markerWidth="7"
          markerHeight="7"
          refX="6"
          refY="3.5"
          orient="auto"
        >
          <polygon
            points="0 0, 7 3.5, 0 7"
            fill={attackVector?.color || '#f43f5e'}
          />
        </marker>
        <marker
          id="intent-arrowhead-buff"
          markerWidth="7"
          markerHeight="7"
          refX="6"
          refY="3.5"
          orient="auto"
        >
          <polygon points="0 0, 7 3.5, 0 7" fill="#10b981" />
        </marker>
        <marker
          id="intent-arrowhead-shield"
          markerWidth="7"
          markerHeight="7"
          refX="6"
          refY="3.5"
          orient="auto"
        >
          <polygon points="0 0, 7 3.5, 0 7" fill="#22d3ee" />
        </marker>
      </defs>

      {attackVector && (() => {
        const dx = attackVector.x2 - attackVector.x1;
        const cx1 = attackVector.x1 + dx * 0.45;
        const cy1 = attackVector.y1;
        const cx2 = attackVector.x1 + dx * 0.55;
        const cy2 = attackVector.y2;
        const pathData = `M ${attackVector.x1} ${attackVector.y1} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${attackVector.x2} ${attackVector.y2}`;
        const midX = (attackVector.x1 + attackVector.x2) / 2;
        const midY = (attackVector.y1 + attackVector.y2) / 2;
        const vectorColor = attackVector.color;

        return (
          <g>
            <path
              d={pathData}
              fill="none"
              stroke={vectorColor}
              strokeWidth="4"
              strokeOpacity="0.25"
            />
            <path
              d={pathData}
              fill="none"
              stroke={vectorColor}
              strokeWidth="2.5"
              strokeDasharray="6 4"
              className="targeting-line"
              markerEnd="url(#intent-arrowhead-attack)"
            />
            <rect
              x={midX - 18}
              y={midY - 10}
              width="36"
              height="20"
              rx="10"
              fill="#121824"
              stroke={vectorColor}
              strokeWidth="1.5"
            />
            <text
              x={midX}
              y={midY + 3.5}
              textAnchor="middle"
              fill="#f8fafc"
              fontSize="9"
              fontWeight="800"
              fontFamily="var(--font-mono)"
            >
              ⚔️{attackVector.damage}
            </text>
          </g>
        );
      })()}

      {shieldVector && (() => {
        const arcOffset = shieldVector.isSelf ? -34 : -26;
        const ctrlX = Math.min(shieldVector.x1, shieldVector.x2) + arcOffset;
        const midY = (shieldVector.y1 + shieldVector.y2) / 2;
        const pathData = `M ${shieldVector.x1} ${shieldVector.y1} Q ${ctrlX} ${midY}, ${shieldVector.x2} ${shieldVector.y2}`;
        const badgeX = ctrlX + 4;

        return (
          <g>
            <path
              d={pathData}
              fill="none"
              stroke="#22d3ee"
              strokeWidth="4"
              strokeOpacity="0.22"
            />
            <path
              d={pathData}
              fill="none"
              stroke="#22d3ee"
              strokeWidth="2.5"
              strokeDasharray="5 3"
              className="targeting-line"
              markerEnd="url(#intent-arrowhead-shield)"
            />
            <rect
              x={badgeX - 18}
              y={midY - 10}
              width="36"
              height="20"
              rx="10"
              fill="#0f172a"
              stroke="#22d3ee"
              strokeWidth="1.5"
            />
            <text
              x={badgeX}
              y={midY + 3.5}
              textAnchor="middle"
              fill="#a5f3fc"
              fontSize="9"
              fontWeight="800"
              fontFamily="var(--font-mono)"
            >
              🔰+{shieldVector.amount}
            </text>
          </g>
        );
      })()}

      {buffVector && (() => {
        const arcOffset = -22;
        const midX = Math.min(buffVector.x1, buffVector.x2) + arcOffset;
        const midY = (buffVector.y1 + buffVector.y2) / 2;
        const pathData = `M ${buffVector.x1} ${buffVector.y1} Q ${midX} ${midY}, ${buffVector.x2} ${buffVector.y2}`;

        return (
          <g>
            <path
              d={pathData}
              fill="none"
              stroke="#10b981"
              strokeWidth="2.5"
              strokeDasharray="5 3"
              className="targeting-line"
              markerEnd="url(#intent-arrowhead-buff)"
            />
            <rect
              x={midX - 18}
              y={midY - 9}
              width="36"
              height="18"
              rx="9"
              fill="#0f172a"
              stroke="#10b981"
              strokeWidth="1.5"
            />
            <text
              x={midX}
              y={midY + 3}
              textAnchor="middle"
              fill="#6ee7b7"
              fontSize="8.5"
              fontWeight="800"
              fontFamily="var(--font-mono)"
            >
              +{buffVector.amount}ATK
            </text>
          </g>
        );
      })()}
    </svg>
  );
};
