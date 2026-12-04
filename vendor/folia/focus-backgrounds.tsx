import React, { Suspense, lazy, useEffect } from 'react';
import {
 DEFAULT_LATENT_BACKGROUND_TUNING,
 DEFAULT_MONET_BACKGROUND_TUNING,
 DEFAULT_NOMAND_BACKGROUND_TUNING,
 DEFAULT_SORA_BACKGROUND_TUNING,
} from './upstream-src/types';

// The six Folia shell backgrounds, confined to MineLink's disposable focus renderer.
// Only the selected mode is mounted. No store/model/bootstrap from the Folia app is started.
const Latent = lazy(() => import('./upstream-src/components/visualizer/backgrounds/latent/LatentBackground'));
const Monet = lazy(() => import('./upstream-src/components/visualizer/backgrounds/monet/MonetBackgroundLayer'));
const Nomand = lazy(() => import('./upstream-src/components/visualizer/backgrounds/nomand/NomandBackgroundLayer'));
const Sora = lazy(() => import('./upstream-src/components/visualizer/backgrounds/sora/SoraBackground'));
const Url = lazy(() => import('./upstream-src/components/visualizer/backgrounds/url/UrlBackgroundLayer'));
const Geometry = lazy(() => import('./upstream-src/components/visualizer/backgrounds/common/GeometricBackground'));
const Fluid = lazy(() => import('./upstream-src/components/visualizer/backgrounds/common/FluidBackground'));

function MonetFocus(props: any) {
 useEffect(() => () => {
  // The painter is a module singleton upstream; release its idle caches and worker on mode exit.
  void import('./upstream-src/components/visualizer/monet/monetBackgroundPipeline').then(module => module.disposeMonetBackgroundPipeline());
 }, []);
 return <Monet {...props} />;
}

export default function FocusBackground({ mode = 'latent', theme, coverUrl, audioPower, audioBands, seed,
 staticMode = false, paused = false, isDaylight = false, tuning = {}, customImage = null,
 urlItems, urlSelectedId }: any) {
 const base = { theme, coverUrl, audioPower, audioBands, seed, staticMode, paused, isDaylight, blendMs: 900 };
 let layer: React.ReactNode;
 switch (mode) {
  case 'common':
   layer = <>
    {tuning.useCoverColorBg && <Fluid theme={theme} coverUrl={coverUrl} />}
    <div className="absolute inset-0 z-0 transition-all duration-1000" style={{backgroundColor:theme.backgroundColor,opacity:tuning.useCoverColorBg ? tuning.opacity ?? .75 : 1}} />
    {!staticMode && <Geometry {...base} hideShapes={tuning.disableGeometricBackground ?? false} disableVignette={tuning.disableVignette ?? false} />}
   </>;
   break;
  case 'monet':
   layer = <MonetFocus {...base} monetBackgroundImage={customImage} tuning={{...DEFAULT_MONET_BACKGROUND_TUNING,...tuning}} />;
   break;
  case 'nomand':
   layer = <Nomand {...base} monetBackgroundImage={customImage} tuning={{...DEFAULT_NOMAND_BACKGROUND_TUNING,...tuning}} />;
   break;
  case 'sora':
   layer = <div className="absolute inset-0 z-0" style={{backgroundColor:isDaylight ? '#fff' : '#000'}}>
    {!(tuning.blank ?? DEFAULT_SORA_BACKGROUND_TUNING.blank) && <Sora {...base} paused={paused || staticMode} />}
   </div>;
   break;
  case 'url':
   layer = <Url urlBackgroundList={urlItems ?? tuning.items ?? []} urlBackgroundSelectedId={urlSelectedId ?? tuning.selectedId ?? null} />;
   break;
  default:
   layer = <Latent {...base} tuning={{...DEFAULT_LATENT_BACKGROUND_TUNING,...tuning}} />;
 }
 return <div className="folia-original-background absolute inset-0 z-0 overflow-hidden" data-background-mode={mode} style={{backgroundColor:theme.backgroundColor,pointerEvents:'none'}}>
  <Suspense fallback={<div className="absolute inset-0" style={{backgroundColor:theme.backgroundColor}} />}>{layer}</Suspense>
 </div>;
}
