import * as THREE from 'three';

import type {
  ApartmentFloorPattern,
  ApartmentVisualProfile,
  ApartmentWallPattern
} from './types';

export interface RoomVisualMaterials {
  floor: THREE.MeshStandardMaterial;
  wall: THREE.MeshStandardMaterial;
  ceiling: THREE.MeshStandardMaterial;
  trim: THREE.MeshStandardMaterial;
  accentHex: string;
  addBathroomTileBand: boolean;
}

function safeColor(hex: string, fallback: string): string {
  try {
    // Color constructor validates and normalizes any valid css color string.
    return `#${new THREE.Color(hex).getHexString()}`;
  } catch {
    return fallback;
  }
}

class PatternTextureFactory {
  private readonly cache = new Map<string, THREE.CanvasTexture>();

  getTexture(pattern: ApartmentFloorPattern | ApartmentWallPattern, baseHex: string, accentHex: string): THREE.Texture {
    const key = `${pattern}|${baseHex}|${accentHex}`;
    const existing = this.cache.get(key);
    if (existing) {
      return existing;
    }

    const texture = this.buildTexture(pattern, baseHex, accentHex);
    this.cache.set(key, texture);
    return texture;
  }

  dispose(): void {
    for (const texture of this.cache.values()) {
      texture.dispose();
    }
    this.cache.clear();
  }

  private buildTexture(
    pattern: ApartmentFloorPattern | ApartmentWallPattern,
    baseHex: string,
    accentHex: string
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Unable to create texture context.');
    }

    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (pattern === 'WOOD_PLANK') {
      this.drawWoodPlanks(ctx, canvas.width, canvas.height, baseHex, accentHex);
    } else if (pattern === 'MOSAIC_DOT') {
      this.drawMosaicDots(ctx, canvas.width, canvas.height, baseHex, accentHex);
    } else if (pattern === 'CONCRETE_WASH') {
      this.drawConcreteWash(ctx, canvas.width, canvas.height, baseHex, accentHex);
    } else if (pattern === 'PINK_TILE_BAND') {
      this.drawPinkTiles(ctx, canvas.width, canvas.height, baseHex, accentHex);
    } else if (pattern === 'CABINET_GRID') {
      this.drawCabinetGrid(ctx, canvas.width, canvas.height, baseHex, accentHex);
    } else {
      this.drawPlaster(ctx, canvas.width, canvas.height, baseHex, accentHex);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  private drawWoodPlanks(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    baseHex: string,
    accentHex: string
  ): void {
    const plankWidth = Math.floor(width / 6);
    for (let x = 0; x < width; x += plankWidth) {
      ctx.fillStyle = x % (plankWidth * 2) === 0 ? baseHex : accentHex;
      ctx.fillRect(x, 0, plankWidth, height);

      ctx.strokeStyle = 'rgba(34, 20, 10, 0.28)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }

    for (let y = 0; y < height; y += 40) {
      ctx.strokeStyle = 'rgba(44, 24, 12, 0.2)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y + 4);
      ctx.stroke();
    }
  }

  private drawMosaicDots(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    baseHex: string,
    accentHex: string
  ): void {
    const cell = 12;
    for (let y = 0; y < height; y += cell) {
      for (let x = 0; x < width; x += cell) {
        const useAccent = (x / cell + y / cell) % 2 === 0;
        ctx.fillStyle = useAccent ? accentHex : baseHex;
        ctx.fillRect(x, y, cell - 1, cell - 1);
      }
    }
  }

  private drawConcreteWash(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    baseHex: string,
    accentHex: string
  ): void {
    const gradient = ctx.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, baseHex);
    gradient.addColorStop(1, accentHex);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = 'rgba(20, 20, 24, 0.18)';
    ctx.lineWidth = 2;
    for (let y = 20; y < height; y += 34) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y + 8);
      ctx.stroke();
    }
  }

  private drawPinkTiles(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    baseHex: string,
    accentHex: string
  ): void {
    const tile = 24;
    for (let y = 0; y < height; y += tile) {
      for (let x = 0; x < width; x += tile) {
        ctx.fillStyle = baseHex;
        ctx.fillRect(x, y, tile - 1, tile - 1);
        ctx.strokeStyle = 'rgba(82, 58, 72, 0.22)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, tile - 2, tile - 2);
      }
    }

    ctx.fillStyle = accentHex;
    ctx.fillRect(0, Math.floor(height * 0.46), width, Math.floor(height * 0.06));
  }

  private drawCabinetGrid(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    baseHex: string,
    accentHex: string
  ): void {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 2;

    const panelWidth = Math.floor(width / 4);
    for (let x = panelWidth; x < width; x += panelWidth) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }

    const panelHeight = Math.floor(height / 3);
    for (let y = panelHeight; y < height; y += panelHeight) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  }

  private drawPlaster(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    baseHex: string,
    accentHex: string
  ): void {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 1;
    for (let y = 8; y < height; y += 14) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y + 2);
      ctx.stroke();
    }
  }
}

export class RoomVisualFactory {
  private readonly textures = new PatternTextureFactory();

  createMaterials(roomColorHex: string, profile: ApartmentVisualProfile | null): RoomVisualMaterials {
    const floorHex = safeColor(profile?.floorColor ?? roomColorHex, roomColorHex);
    const wallHex = safeColor(profile?.wallColor ?? '#d7d7d4', '#d7d7d4');
    const ceilingHex = safeColor(profile?.ceilingColor ?? '#ece9e2', '#ece9e2');
    const trimHex = safeColor(profile?.trimColor ?? '#f2efea', '#f2efea');
    const accentHex = safeColor(profile?.accentColor ?? '#222326', '#222326');

    const floorPattern = profile?.floorPattern ?? 'WOOD_PLANK';
    const wallPattern = profile?.wallPattern ?? 'PLASTER_CREAM';

    const floorMap = this.textures.getTexture(floorPattern, floorHex, accentHex);
    floorMap.repeat.set(2.6, 2.6);

    const wallMap = this.textures.getTexture(wallPattern, wallHex, trimHex);
    wallMap.repeat.set(2.1, 1.2);

    const floor = new THREE.MeshStandardMaterial({
      color: floorHex,
      map: floorMap,
      roughness: 0.82,
      metalness: 0.02
    });

    const wall = new THREE.MeshStandardMaterial({
      color: wallHex,
      map: wallMap,
      roughness: 0.9,
      metalness: 0.01
    });

    const ceiling = new THREE.MeshStandardMaterial({
      color: ceilingHex,
      roughness: 0.97,
      metalness: 0.01
    });

    const trim = new THREE.MeshStandardMaterial({
      color: trimHex,
      roughness: 0.9,
      metalness: 0.02
    });

    return {
      floor,
      wall,
      ceiling,
      trim,
      accentHex,
      addBathroomTileBand: wallPattern === 'PINK_TILE_BAND'
    };
  }

  dispose(): void {
    this.textures.dispose();
  }
}
