import React,{forwardRef} from 'react';
import {resolveThemeFontStack,resolveThemeFontWeight} from '../upstream-src/utils/fontStacks';
// Replace only Folia's app shell/mod slots; the actual lyric renderer remains unchanged.
export default forwardRef<HTMLDivElement,any>(function VisualizerShell({theme,children,className='',visualizerOpacity=1,sharedProps},ref){return <div ref={ref} className={'w-full h-full flex flex-col items-center justify-center overflow-hidden relative '+className} style={{backgroundColor:'transparent',fontFamily:resolveThemeFontStack(theme),fontWeight:resolveThemeFontWeight(theme,400),opacity:sharedProps?.visualizerOpacity??visualizerOpacity}}>{children}</div>;});
