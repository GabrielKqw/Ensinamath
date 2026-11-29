import type { Point, Size } from "./whiteboard";

export interface SurfaceTransform {
  readonly scale: number;
  readonly offset: Point;
}

export interface CanvasLayout {
  readonly fit: SurfaceTransform;
  readonly pixels: Size;
  readonly transform: { readonly scale: Point; readonly offset: Point };
}

const maxPixelRatio = 3;
const maxBitmapSide = 4096;
// Two RGBA surfaces at this limit have a combined nominal size of 32 MiB.
const maxBitmapPixels = 4_194_304;

function isPositiveFinite(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function isValidSize(size: Size): boolean {
  return isPositiveFinite(size.width) && isPositiveFinite(size.height);
}

function isFinitePoint(point: Point): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y);
}

function canTransform(point: Point, { scale, offset }: SurfaceTransform): boolean {
  return isFinitePoint(point) && isPositiveFinite(scale) && isFinitePoint(offset);
}

export function fitDrawingSurface(logical: Size, surface: Size): SurfaceTransform | null {
  if (!isValidSize(logical) || !isValidSize(surface)) return null;

  const scale = Math.min(surface.width / logical.width, surface.height / logical.height);
  const fitted = { width: logical.width * scale, height: logical.height * scale };
  if (!isValidSize(fitted)) return null;

  const offset = {
    x: Math.max(0, (surface.width - fitted.width) / 2),
    y: Math.max(0, (surface.height - fitted.height) / 2),
  };
  // Extreme aspect ratios can make distinct edges round to the same coordinate.
  if (offset.x + fitted.width === offset.x || offset.y + fitted.height === offset.y) {
    return null;
  }

  return { scale, offset };
}

export function fitCanvasSurface(logical: Size, surface: Size, devicePixelRatio: number): CanvasLayout | null {
  const fit = fitDrawingSurface(logical, surface);
  if (!fit) return null;

  const ratio = Math.min(
    isPositiveFinite(devicePixelRatio) ? devicePixelRatio : 1,
    maxPixelRatio,
    maxBitmapSide / Math.max(surface.width, surface.height),
    Math.sqrt(maxBitmapPixels / surface.width / surface.height),
  );
  const width = surface.width * ratio;
  const height = surface.height * ratio;
  const rounded = { width: Math.round(width), height: Math.round(height) };
  const pixels = rounded.width * rounded.height <= maxBitmapPixels
    ? rounded : { width: Math.floor(width), height: Math.floor(height) };
  if (!isValidSize(pixels)) return null;

  // Canvas scales back to its CSS box, so compensate each axis for bitmap rounding.
  const xRatio = pixels.width / surface.width;
  const yRatio = pixels.height / surface.height;
  const scale = { x: fit.scale * xRatio, y: fit.scale * yRatio };
  const offset = { x: fit.offset.x * xRatio, y: fit.offset.y * yRatio };
  if (!isPositiveFinite(scale.x) || !isPositiveFinite(scale.y) || !isFinitePoint(offset)) return null;
  return { fit, pixels, transform: { scale, offset } };
}

export function toSurfacePoint(point: Point, transform: SurfaceTransform): Point | null {
  if (!canTransform(point, transform)) return null;

  const { scale, offset } = transform;
  const result = { x: point.x * scale + offset.x, y: point.y * scale + offset.y };
  return isFinitePoint(result) ? result : null;
}

export function toLogicalPoint(point: Point, transform: SurfaceTransform): Point | null {
  if (!canTransform(point, transform)) return null;

  const { scale, offset } = transform;
  const result = { x: (point.x - offset.x) / scale, y: (point.y - offset.y) / scale };
  return isFinitePoint(result) ? result : null;
}

export function toDrawingPoint(
  point: Point,
  logical: Size,
  transform: SurfaceTransform,
): Point | null {
  if (!isValidSize(logical)) return null;
  const end = toSurfacePoint({ x: logical.width, y: logical.height }, transform);
  const result = toLogicalPoint(point, transform);
  if (!end || !result || point.x < transform.offset.x || point.y < transform.offset.y ||
      point.x > end.x || point.y > end.y) return null;

  // The inverse can round a point on the far edge slightly past the logical size.
  return { x: Math.min(result.x, logical.width), y: Math.min(result.y, logical.height) };
}
