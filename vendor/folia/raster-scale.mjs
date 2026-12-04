// Round UP, so camera motion never asks a cached raster for missing detail.
// Sixteen stable font sizes per octave avoid a fresh glyph cache entry every frame.
export function resolveLiveRasterScale(scale){
 const value=Number.isFinite(scale)&&scale>0?scale:1e-3;
 return 2**(Math.ceil(Math.log2(value)*16-1e-9)/16);
}
