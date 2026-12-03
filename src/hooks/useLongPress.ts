import { useRef, useCallback } from 'react';
import type React from 'react';

interface UseLongPressOptions {
  onLongPress: () => void;
  onClick?: (e: React.MouseEvent | React.PointerEvent) => void;
  delayMs?: number;
}

/**
 * Pointer-based long-press handler that works uniformly across touch and mouse.
 * Suppresses the trailing click when a long-press fires, and supports desktop right-click.
 */
export function useLongPress({
  onLongPress,
  onClick,
  delayMs = 380,
}: UseLongPressOptions) {
  const timerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      longPressTriggeredRef.current = false;
      startPosRef.current = { x: e.clientX, y: e.clientY };

      clearTimer();
      timerRef.current = window.setTimeout(() => {
        longPressTriggeredRef.current = true;
        onLongPress();
      }, delayMs);
    },
    [clearTimer, delayMs, onLongPress]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!startPosRef.current || timerRef.current === null) return;
      const dx = Math.abs(e.clientX - startPosRef.current.x);
      const dy = Math.abs(e.clientY - startPosRef.current.y);
      if (dx > 10 || dy > 10) {
        clearTimer();
      }
    },
    [clearTimer]
  );

  const handlePointerUpOrCancel = useCallback(() => {
    clearTimer();
    startPosRef.current = null;
  }, [clearTimer]);

  const handleClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      if (longPressTriggeredRef.current) {
        longPressTriggeredRef.current = false;
        return;
      }
      onClick?.(e);
    },
    [onClick]
  );

  const handleContextMenu = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      clearTimer();
      onLongPress();
    },
    [clearTimer, onLongPress]
  );

  return {
    onPointerDown: handlePointerDown,
    onPointerMove: handlePointerMove,
    onPointerUp: handlePointerUpOrCancel,
    onPointerLeave: handlePointerUpOrCancel,
    onPointerCancel: handlePointerUpOrCancel,
    onClick: handleClick,
    onContextMenu: handleContextMenu,
  };
}
