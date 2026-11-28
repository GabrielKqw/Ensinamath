const localImages = new Map([
  ["/content/figures/right-triangle.svg", { width: 360, height: 180 }],
]);

export function resolveContentImage(src: string) {
  const dimensions = localImages.get(src);
  return dimensions ? { src, ...dimensions } : null;
}
