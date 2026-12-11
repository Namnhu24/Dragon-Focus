import React, { useEffect, useRef } from 'react';
import { getCreatureSpecies } from '../data/gameData';
import {
  STAGE_HEIGHT,
  STAGE_WIDTH,
  getBuildingSprite,
  getCreatureSpriteFrame,
  getCreatureStage256Frame,
  getItemSprite,
  getPlayerSpriteFrame,
} from '../pixel/pixelSprites';
import {
  BuildingType,
  CreatureAnimState,
  Direction4,
  ItemId,
} from '../types/game';

interface CreaturePixelCanvasProps {
  speciesId: string;
  animState?: CreatureAnimState;
  facing?: Direction4;
  size?: number;
  variant?: 'square' | 'stage256';
  className?: string;
  showAura?: boolean;
}

export const CreaturePixelCanvas: React.FC<CreaturePixelCanvasProps> = ({
  speciesId,
  animState = 'idle',
  facing = 'down',
  size = 64,
  variant = 'square',
  className = '',
  showAura = true,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sp = getCreatureSpecies(speciesId);
  const isStage256 = variant === 'stage256';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const animMeta =
      sp.spriteSheet.animations[animState] ?? sp.spriteSheet.animations.idle;
    let frame = 0;
    let rafId = 0;
    let lastTick = performance.now();

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingEnabled = false;
      const sprite = isStage256
        ? getCreatureStage256Frame(speciesId, animState, frame, facing)
        : getCreatureSpriteFrame(speciesId, animState, frame, facing);
      ctx.drawImage(sprite, 0, 0, canvas.width, canvas.height);
    };

    draw();

    const step = (now: number) => {
      if (now - lastTick >= animMeta.frameDurationMs) {
        frame = (frame + 1) % animMeta.frames;
        lastTick = now;
        draw();
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [speciesId, animState, facing, sp, isStage256]);

  if (isStage256) {
    return (
      <div
        className={`relative inline-flex items-center justify-center overflow-hidden rounded-lg border border-[#324A3C] bg-[#111916] ${className}`}
        style={{ width: STAGE_WIDTH, maxWidth: '100%', aspectRatio: `${STAGE_WIDTH} / ${STAGE_HEIGHT}` }}
      >
        <canvas
          ref={canvasRef}
          width={STAGE_WIDTH}
          height={STAGE_HEIGHT}
          className="w-full h-full block pixelated"
          style={{ imageRendering: 'pixelated' }}
        />
      </div>
    );
  }

  return (
    <div
      className={`relative inline-flex items-center justify-center ${className}`}
      style={{ width: size, height: size }}
    >
      {showAura && (
        <div
          className="absolute inset-2 rounded-full blur-md pointer-events-none"
          style={{ background: sp.colors.glow }}
        />
      )}
      <canvas
        ref={canvasRef}
        width={96}
        height={96}
        className="relative z-10 pixelated"
        style={{ width: size, height: size, imageRendering: 'pixelated' }}
      />
    </div>
  );
};

interface BuildingPixelCanvasProps {
  type: BuildingType;
  level?: number;
  rotation?: 0 | 90 | 180 | 270;
  cropStage?: 'empty' | 'sprout' | 'ready';
  size?: number;
  className?: string;
}

export const BuildingPixelCanvas: React.FC<BuildingPixelCanvasProps> = ({
  type,
  level = 1,
  rotation = 0,
  cropStage,
  size = 48,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    const sprite = getBuildingSprite(type, level, rotation, cropStage);
    ctx.drawImage(sprite, 0, 0, canvas.width, canvas.height);
  }, [type, level, rotation, cropStage]);

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      className={`pixelated ${className}`}
      style={{ width: size, height: size, imageRendering: 'pixelated' }}
    />
  );
};

interface ItemPixelCanvasProps {
  itemId: ItemId;
  size?: number;
  className?: string;
}

export const ItemPixelCanvas: React.FC<ItemPixelCanvasProps> = ({
  itemId,
  size = 28,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    const sprite = getItemSprite(itemId);
    ctx.drawImage(sprite, 0, 0, canvas.width, canvas.height);
  }, [itemId]);

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      className={`pixelated ${className}`}
      style={{ width: size, height: size, imageRendering: 'pixelated' }}
    />
  );
};

export const PlayerAvatarCanvas: React.FC<{
  size?: number;
  direction?: Direction4;
}> = ({ size = 36, direction = 'down' }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    const sprite = getPlayerSpriteFrame(direction, 0, false);
    ctx.drawImage(sprite, 0, 0, canvas.width, canvas.height);
  }, [direction]);

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      className="pixelated"
      style={{ width: size, height: size, imageRendering: 'pixelated' }}
    />
  );
};
