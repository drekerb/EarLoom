// Build the attributed Folia modules and the MineLink host adapter. No source is fetched during builds.
import {build} from 'esbuild';
import {readFile,writeFile,mkdir,readdir,copyFile,unlink} from 'node:fs/promises';
import path from 'node:path';
const product=process.cwd();
const hostPath=name=>path.join(product,'vendor/folia/host',name);
const folia0727=path.join(product,'vendor/folia/upstream-0.7.27');
const folia0727Redirects={
 'components/visualizer/VisualizerShell': 'VisualizerShell.tsx',
 'components/visualizer/machi/MachiCameraBar': 'focus-only.ts',
 'stores/useAppViewStore': 'focus-only.ts',
 'stores/motionSignals': 'runtime.ts',
 'stores/useVisualizerSettingsStore': 'runtime.ts',
 'hooks/usePlayerBottomBarBottomPx': 'runtime.ts',
 'services/lucideIconResolver': 'icons.ts',
 'services/analysis/drumHits': 'optional-assets.ts',
 'services/analysis/vocalEnvelope': 'optional-assets.ts',
 'utils/lyrics/parserCore': 'interlude.ts',
};
const redirects=[
 [/[/\\]VisualizerShell\.tsx$/,hostPath('VisualizerShell.tsx')],
 [/[/\\]stores[/\\]motionSignals\.ts$/,hostPath('runtime.ts')],
 [/[/\\]stores[/\\]useVisualizerSettingsStore\.ts$/,hostPath('runtime.ts')],
 [/[/\\]hooks[/\\]usePlayerBottomBarBottomPx\.ts$/,hostPath('runtime.ts')],
 [/[/\\]hooks[/\\]useReducedMotionFor\.ts$/,hostPath('runtime.ts')],
 [/[/\\]services[/\\]lucideIconResolver\.ts$/,hostPath('icons.ts')],
 [/[/\\]services[/\\]temperaLayerImages\.ts$/,hostPath('optional-assets.ts')],
 [/[/\\]services[/\\]analysis[/\\]drumHits\.ts$/,hostPath('optional-assets.ts')],
 [/[/\\]utils[/\\]lyrics[/\\]parserCore\.ts$/,hostPath('interlude.ts')],
];
const hostAdapter={name:'minelink-isolated-focus-host',setup(api){
 api.onResolve({filter:/^\./},args=>{
  if(!args.importer.startsWith(folia0727+path.sep))return;
  const imported=path.relative(folia0727,path.resolve(args.resolveDir,args.path)).split(path.sep).join('/');
  const redirect=folia0727Redirects[imported];
  if(redirect)return {path:hostPath(redirect)};
 });
 api.onResolve({filter:/^@\/mods\/folium\/registries\/tunings$/},()=>({path:hostPath('modulation.ts')}));
 api.onLoad({filter:/upstream-src.*\.(ts|tsx)$/},async(args)=>{const match=redirects.find(([re])=>re.test(args.path));if(!match)return;return {contents:await readFile(match[1],'utf8'),loader:match[1].endsWith('tsx')?'tsx':'ts',resolveDir:path.dirname(match[1])};});
}};
await mkdir('public/folia-full',{recursive:true});
for(const folder of ['avatar','emo']){const source='vendor/folia/upstream-src/components/visualizer/cappella/'+folder,target='public/folia-full/cappella-'+folder;await mkdir(target,{recursive:true});for(const name of await readdir(source))if(/\.(png|jpe?g|gif|webp|svg)$/i.test(name))await copyFile(path.join(source,name),path.join(target,name));}

const full=await build({entryPoints:{entry:'vendor/folia/entry.tsx'},bundle:true,splitting:true,format:'esm',platform:'browser',target:'chrome130',outdir:'public/folia-full',entryNames:'[name]',chunkNames:'[name]-[hash]',outExtension:{'.js':'.mjs'},minify:true,metafile:true,plugins:[hostAdapter],loader:{'.png':'dataurl'},banner:{js:'/* Folia original lyric styles (AGPL-3.0), chthollyphile/folia-major. Source and attribution: vendor/folia. Isolated MineLink host adapter. */'},legalComments:'eof',define:{'process.env.NODE_ENV':'"production"','import.meta.env.DEV':'false','import.meta.env.PROD':'true','import.meta.env.BASE_URL':'"/folia-full/"'}});
await writeFile('public/folia-focus.mjs',"// Lazy isolated focus entry. Heavy styles load only inside the focus iframe.\nexport {createFoliaFocus} from './folia-full/entry.mjs';\n");
await writeFile('vendor/folia/build-manifest.json',JSON.stringify(full.metafile,null,2));
const worker='vendor/folia/upstream-src/components/visualizer/monet/monetBackground.worker.ts';
await build({entryPoints:[worker],bundle:true,format:'esm',platform:'browser',target:'chrome130',outfile:'public/folia-full/monet-background.worker.js',minify:true});
// Tailwind is generated from the upstream visualizer source, not loaded from a CDN or main page.
const {default:postcss}=await import('postcss');const {default:tailwind}=await import('@tailwindcss/postcss');
const css=await postcss([tailwind()]).process('@import "tailwindcss" source(none);\n@source "./upstream-src/components/visualizer";\n@source "./upstream-0.7.27/components/visualizer";\n@source "./host";\n@theme {--font-sans: "Segoe UI", "Microsoft YaHei", sans-serif;--font-serif:"SimSun", Georgia, serif;}\n',{from:path.join(product,'vendor/folia/focus-generated.css')});

// Chromium ignores @property registrations in a shadow tree. Restore the
// generated utility defaults there without affecting the normal focus iframe.
const shadowDefaults=postcss.rule({selector:':host *, :host *::before, :host *::after, :host *::backdrop'});
css.root.walkAtRules('property',property=>{
 if(!property.params.startsWith('--tw-'))return;
 const initial=property.nodes.find(node=>node.type==='decl'&&node.prop==='initial-value');
 shadowDefaults.append({prop:property.params,value:initial?.value??'initial'});
});
css.root.append(postcss.atRule({name:'layer',params:'properties',nodes:[shadowDefaults]}));
await writeFile('public/folia-full/upstream.css',css.root.toString()+'\n'+`html,body,.folia-focus-root{width:100%;height:100%;margin:0;overflow:hidden}.folia-original-mode{position:absolute;inset:0;z-index:2}.focus-render-error{position:absolute;inset:30%;color:white;text-align:center}.focus-render-error small{display:block;font-size:12px;opacity:.6;margin-top:1rem}.folia-original-mode.folia-no-glow *{text-shadow:none!important}.focus-renderer-body .folia-focus-root{isolation:isolate}.focus-render-loading{position:absolute;inset:0}`);

await build({entryPoints:['vendor/folia/timing.ts'],bundle:true,format:'esm',platform:'browser',target:'chrome130',outfile:'public/folia-timing.mjs',minify:true});

// Remove obsolete generated chunks only after a successful complete build.
// They are disk leftovers, not evidence that two renderers were running.
const chunkDirectory=path.resolve(product,'public/folia-full');
const liveOutputs=new Set(Object.keys(full.metafile.outputs).map(file=>path.resolve(product,file)));
for(const name of await readdir(chunkDirectory)){
 if(!/^[A-Za-z][A-Za-z0-9_-]*-[A-Z0-9]{8}\.mjs$/.test(name))continue;
 const file=path.resolve(chunkDirectory,name);
 if(!file.startsWith(chunkDirectory+path.sep)||liveOutputs.has(file))continue;
 const contents=await readFile(file,'utf8');
 if(!contents.startsWith('/* Folia original lyric styles (AGPL-3.0)'))continue;
 await unlink(file);
}
const zustandFolder=(await readdir('node_modules/.pnpm')).find(name=>name.startsWith('zustand@5.0.16_'));
if(!zustandFolder)throw Error('The locked Zustand dependency is missing. Install the workspace dependencies before building Folia controls.');
const chromeSource='vendor/folia/upstream-src';
const {default:chromeLocale}=await import('./vendor/folia/upstream-src/i18n/locales/zh-CN.ts');
const chromeTranslations={
 timeline:chromeLocale.timeline,
 player:Object.fromEntries(Object.entries(chromeLocale.player).filter(([key])=>key.startsWith('loop'))),
 ui:{cancel:chromeLocale.ui.cancel},
 options:Object.fromEntries(Object.entries(chromeLocale.options).filter(([key])=>key==='save'||key.startsWith('playerControlSlotAction_')||key.startsWith('playerBottomBar'))),
};
const chromeAdapters={name:'minelink-folia-controls',setup(api){
 api.onLoad({filter:/zh-CN\.ts$/},()=>({contents:'export default '+JSON.stringify(chromeTranslations),loader:'js'}));
 api.onResolve({filter:/^zustand$/},()=>({path:path.join(product,'node_modules/.pnpm',zustandFolder,'node_modules/zustand/esm/index.mjs')}));
 api.onResolve({filter:/\/stores\/usePlayerChromeSettingsStore$/},()=>({path:hostPath('chrome-store.ts')}));
 api.onResolve({filter:/\/services\/ponder\/loopShuffleHint$/},()=>({path:hostPath('no-ponder.ts')}));
 api.onResolve({filter:/\/mods\/folium\/registries\/progress$/},()=>({path:hostPath('chrome-no-mods.ts')}));
 api.onResolve({filter:/\/hooks\/usePlayerOverlayLayout$/},()=>({path:hostPath('chrome-no-mods.ts')}));
 api.onResolve({filter:/^\.\/SongHeader$/},args=>args.importer.endsWith('PanelShell.tsx')?{path:'folded-song-height',namespace:'minelink-panel'}:null);
 api.onLoad({filter:/^folded-song-height$/,namespace:'minelink-panel'},()=>({contents:'export const FOLDED_PX=48;'}));
}};
await build({entryPoints:['vendor/folia/host/focus-chrome.tsx'],bundle:true,format:'esm',platform:'browser',
 target:'chrome130',outfile:'public/folia-full/focus-chrome.mjs',minify:true,plugins:[chromeAdapters],
 banner:{js:'/* Folia playback and settings controls (AGPL-3.0). Source and attribution: vendor/folia. */'},
 define:{'process.env.NODE_ENV':'"production"'}});
const controlsCss=await postcss([tailwind()]).process([
 '@import "tailwindcss" source(none);',
 ...['components/FloatingPlayerControls.tsx','components/ProgressBar.tsx','components/floating-player','components/modal/LyricsTimelineModal.tsx','components/modal/settings/kit','components/panelTab/shell','components/panelTab/controls/QuickTile.tsx'].map(name=>'@source "./upstream-src/'+name+'";')
].join('\n'),{from:path.join(product,chromeSource,'../chrome-generated.css')});
const controlsDefaults=postcss.rule({selector:':host *, :host *::before, :host *::after, :host *::backdrop'});
controlsCss.root.walkAtRules('property',property=>{
 if(!property.params.startsWith('--tw-'))return;
 const initial=property.nodes.find(node=>node.type==='decl'&&node.prop==='initial-value');
 controlsDefaults.append({prop:property.params,value:initial?.value??'initial'});
});
controlsCss.root.append(postcss.atRule({name:'layer',params:'properties',nodes:[controlsDefaults]}));
await writeFile('public/folia-full/focus-chrome-utilities.css',controlsCss.root.toString());
