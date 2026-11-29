import { fitCanvasSurface } from "./geometry";
import type { CanvasLayout } from "./geometry";
import type { Size } from "./whiteboard";

export function observeCanvasSurface(
  canvas: HTMLCanvasElement,
  logical: Size,
  onLayout: (layout: CanvasLayout | null) => void,
) {
  let measured: (Size & { density: number }) | null = null;
  let layout: CanvasLayout | null = null;

  function measure({ width, height }: Size = canvas.getBoundingClientRect()) {
    const density = window.devicePixelRatio;
    const sameSize = measured?.width === width && measured.height === height;
    if (sameSize && Object.is(measured?.density, density)) return layout?.fit ?? null;

    const next = fitCanvasSurface(logical, { width, height }, density);
    const sameBitmap = next?.pixels.width === layout?.pixels.width && next?.pixels.height === layout?.pixels.height;
    const changed = !measured || (next !== null || layout !== null) && (!sameSize || !sameBitmap);
    measured = { width, height, density };
    if (changed) {
      layout = next;
      onLayout(layout);
    }
    return layout?.fit ?? null;
  }

  const observer = new ResizeObserver(() => measure());
  observer.observe(canvas);

  let watchedDensity = window.devicePixelRatio;
  let resolution = window.matchMedia(`(resolution: ${watchedDensity}dppx)`);
  function updateDensity() {
    if (Object.is(watchedDensity, window.devicePixelRatio)) return;
    resolution.removeEventListener("change", updateDensity);
    watchedDensity = window.devicePixelRatio;
    resolution = window.matchMedia(`(resolution: ${watchedDensity}dppx)`);
    resolution.addEventListener("change", updateDensity);
    measure();
  }
  resolution.addEventListener("change", updateDensity);
  window.addEventListener("resize", updateDensity);
  measure();

  return {
    measure,
    disconnect() {
      observer.disconnect();
      resolution.removeEventListener("change", updateDensity);
      window.removeEventListener("resize", updateDensity);
    },
  };
}
