// A disposed GPU texture can still retain its canvas backing store until GC.
// Keep the raster unchanged while live, then return both CPU and GPU storage.
export function ownCanvasTexture(texture, canvas) {
  const release = () => {
    texture.removeEventListener('dispose', release);
    canvas.width = 1;
    canvas.height = 1;
  };
  texture.addEventListener('dispose', release);
  return texture;
}
