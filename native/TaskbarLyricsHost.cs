using System;using System.Collections.Generic;using System.Diagnostics;using System.Drawing;using System.Drawing.Drawing2D;using System.IO;using System.Runtime.InteropServices;using System.Text;using System.Threading;using System.Web.Script.Serialization;using System.Windows.Forms;
// Taskbar embedding approach informed by ANYNC/TaskbarLyrics (MIT); see adjacent license.
internal static class TaskbarProgram{[STAThread]static void Main(){try{SetProcessDpiAwarenessContext(new IntPtr(-4));}catch{}Application.EnableVisualStyles();Application.Run(new TaskbarSurface());}[DllImport("user32.dll")]static extern bool SetProcessDpiAwarenessContext(IntPtr x);}
internal sealed class TaskbarSurface:Form{
 readonly double[] smoothSpectrum=new double[24];
 RectangleF spectrumBounds;
 Bitmap surfaceBuffer;Graphics surfaceGraphics;
 void ReleaseSurfaceBuffer(){if(surfaceGraphics!=null){surfaceGraphics.Dispose();surfaceGraphics=null;}if(surfaceBuffer!=null){surfaceBuffer.Dispose();surfaceBuffer=null;}}
 readonly JavaScriptSerializer json=new JavaScriptSerializer(){MaxJsonLength=8*1024*1024};readonly StreamWriter output=new StreamWriter(Console.OpenStandardOutput(),new UTF8Encoding(false)){AutoFlush=true};readonly System.Windows.Forms.Timer timer=new System.Windows.Forms.Timer();Dictionary<string,object> prefs=new Dictionary<string,object>();List<Dictionary<string,object>> lines=new List<Dictionary<string,object>>();double position,duration;bool paused=true;DateTime received=DateTime.UtcNow;string title="Earloom",artist="",imagePath="",status="",trackId="",lineKey="",lastLyric="",previousLyric="",lastSecond="",previousSecond="";DateTime secondChanged=DateTime.MinValue;DateTime lineChanged=DateTime.MinValue;Image cover;TaskbarPlaybackPanel panel;Rectangle coverHit;bool opened;readonly bool mirror;readonly Action<object> forward;readonly List<TaskbarSurface> mirrors=new List<TaskbarSurface>();Dictionary<string,object> lastState;string displayKey="";IntPtr taskbar;static volatile int shellAutoHide=-1;static int readingAppBar;int ticks;string floatingLayer="window";int reportedShellState=-2;bool enabled=true,reportNextPaint;double[] spectrum=new double[5];
 bool taskbarOverlay;
 DateTime enteredTrigger=DateTime.MinValue,leftTrigger=DateTime.MinValue;
 bool hoverOpened;
 Rectangle lastPlacement=Rectangle.Empty;
 IntPtr lastPlacementParent;
 bool foregroundFullscreen;
 bool sentToBottom;
 public TaskbarSurface(bool readInput=true,bool isMirror=false,Action<object> forwardEvent=null){mirror=isMirror;forward=forwardEvent;FormBorderStyle=FormBorderStyle.None;ShowInTaskbar=false;DoubleBuffered=true;BackColor=Color.Black;Width=320;Height=44;var h=Handle;MouseClick+=(s,e)=>ClickLyrics(e);timer.Interval=40;timer.Tick+=(s,e)=>Tick();timer.Start();if(readInput)new Thread(Read){IsBackground=true}.Start();Shown+=(s,e)=>Attach();FormClosed+=(s,e)=>{timer.Stop();timer.Dispose();ReleaseSurfaceBuffer();CloseMirrors();ClosePanel();if(cover!=null)cover.Dispose();};}
 void Tick(){
  ticks++;
  if(ticks%50==0){
   if(!mirror){SyncDisplays();RefreshShellAutoHide();}
   Attach();
  }else if(ticks%4==0&&enabled&&!ShouldHide()){
   if(Text(prefs,"presentation","embedded")=="embedded"){
    RECT bounds;
    if(TaskbarStatus(ResolveTaskbar(),out bounds)!=status)Attach();
   }else if(ticks%8==0&&Visible)ApplyFloatingOrder();
  }
  RefreshHoverPanel();
  if(!paused||(DateTime.UtcNow-lineChanged).TotalMilliseconds<560||(DateTime.UtcNow-secondChanged).TotalMilliseconds<560)DrawSurface();
 }
 protected override bool ShowWithoutActivation{get{return true;}}protected override CreateParams CreateParams{get{var p=base.CreateParams;p.ExStyle|=0x08080080;return p;}}
 void Emit(object value){try{if(forward!=null){var kind=Convert.ToString(value.GetType().GetProperty("type").GetValue(value,null));if(kind=="control"||kind=="settings"||kind=="position")forward(value);}else output.WriteLine(json.Serialize(value));}catch{}}
 static double Num(Dictionary<string,object>d,string k,double v){try{return d.ContainsKey(k)?Convert.ToDouble(d[k]):v;}catch{return v;}}static new string Text(Dictionary<string,object>d,string k,string v){return d.ContainsKey(k)?Convert.ToString(d[k]):v;}static bool Flag(Dictionary<string,object>d,string k,bool v){try{return d.ContainsKey(k)?Convert.ToBoolean(d[k]):v;}catch{return v;}}
 void Read(){try{using(var input=new StreamReader(Console.OpenStandardInput())){string line;while((line=input.ReadLine())!=null){var value=json.Deserialize<Dictionary<string,object>>(line);BeginInvoke((Action)(()=>Apply(value)));}}}catch{}try{BeginInvoke((Action)(()=>Close()));}catch{}}
 void Apply(Dictionary<string,object>d){string type=Text(d,"type","");if(type=="quit"){Close();return;}if(type=="panel-closed"){desktopPanel=false;if(!mirror)foreach(var child in mirrors)child.Apply(d);return;}if(type=="spectrum"){int i=0;if(d.ContainsKey("bands"))foreach(var v in (System.Collections.IEnumerable)d["bands"]){if(i>=spectrum.Length)break;spectrum[i++]=Math.Max(0,Math.Min(1,Convert.ToDouble(v)));}return;}if(type=="style"){reportNextPaint=true;prefs=d;string performance=Text(prefs,"performance","balanced");timer.Interval=performance=="lowest"?75:performance=="low"?55:performance=="high"?25:40;enabled=Flag(d,"enabled",true);if(!Flag(prefs,"controlPanel",true))ClosePanel();if(!mirror){SyncDisplays(true);RefreshShellAutoHide();}Attach();UpdatePanel();DrawSurface();}if(type=="state"){var prior=lastState;lastState=new Dictionary<string,object>(d);if(!d.ContainsKey("lines")&&prior!=null&&prior.ContainsKey("lines"))lastState["lines"]=prior["lines"];if(!mirror)foreach(var child in mirrors)child.Apply(d);opened=Flag(d,"opened",false);position=Num(d,"position",0);duration=Num(d,"duration",0);paused=Flag(d,"paused",true);received=DateTime.UtcNow;string nextTrack=Text(d,"trackId","");trackId=nextTrack;title=Text(d,"title","Earloom");artist=Text(d,"artist","");if(d.ContainsKey("lines")){lines.Clear();foreach(var item in (System.Collections.IEnumerable)d["lines"]){var row=item as Dictionary<string,object>;if(row!=null)lines.Add(row);}}string path=Text(d,"cover","");if(path!=imagePath){imagePath=path;if(cover!=null){cover.Dispose();cover=null;}try{if(File.Exists(path))using(var source=Image.FromFile(path))cover=new Bitmap(source,128,128);}catch{}}if((enabled&&!ShouldHide())!=Visible)Attach();UpdatePanel();DrawSurface();}}

 bool CanDragLyrics(){return taskbar==IntPtr.Zero&&Text(prefs,"presentation","embedded")=="floating"&&!IsFloatingClickThrough();}
 Point dragStart,dragOrigin;
 bool pointerDown,dragging,skipClick;
 protected override void OnMouseDown(MouseEventArgs e){
  base.OnMouseDown(e);
  if(e.Button!=MouseButtons.Left||!CanDragLyrics())return;
  skipClick=dragging=false;pointerDown=true;dragStart=Cursor.Position;dragOrigin=Location;Capture=true;
 }
 protected override void OnMouseMove(MouseEventArgs e){
  base.OnMouseMove(e);
  if(!pointerDown||!CanDragLyrics())return;
  var cursor=Cursor.Position;
  int dx=cursor.X-dragStart.X,dy=cursor.Y-dragStart.Y;
  if(!dragging&&Math.Abs(dx)<4&&Math.Abs(dy)<4)return;
  dragging=skipClick=true;ClosePanel();
  var area=SelectedScreen().WorkingArea;
  int x=Math.Max(area.Left,Math.Min(area.Right-Width,dragOrigin.X+dx));
  int y=Math.Max(area.Top,Math.Min(FloatingBottom(area,ResolveTaskbar())-Height,dragOrigin.Y+dy));
  SetWindowPos(Handle,IntPtr.Zero,x,y,0,0,0x10u|0x4u|0x1u);
 }
 protected override void OnMouseUp(MouseEventArgs e){
  if(e.Button==MouseButtons.Left&&pointerDown){
   pointerDown=false;Capture=false;
   if(dragging){
    dragging=false;
    var area=SelectedScreen().WorkingArea;
    int anchor=FloatingAnchor(area,Width,Text(prefs,"position","left"));
    int offset=Left-anchor;
    int verticalOffset=Math.Max(0,FloatingBottom(area,ResolveTaskbar())-Height-Top);
    prefs["offset"]=offset;prefs["verticalOffset"]=verticalOffset;
    lastPlacement=Bounds;
    Emit(new{type="position",offset=offset,verticalOffset=verticalOffset});
   }
  }
  base.OnMouseUp(e);
 }
 protected override void OnMouseCaptureChanged(EventArgs e){
  base.OnMouseCaptureChanged(e);
  if(!Capture&&pointerDown){pointerDown=dragging=false;lastPlacement=Rectangle.Empty;Attach();}
 }
 static int FloatingAnchor(Rectangle area,int width,string side){return side=="center"?area.Left+(area.Width-width)/2:side=="right"?area.Right-width-12:area.Left+12;}
 int FloatingBottom(Rectangle area,IntPtr shell){
  RECT edge;
  if(shellAutoHide==0)return area.Bottom;
  var screen=SelectedScreen().Bounds;
  var reserve=GetWindowRect(shell,out edge)&&edge.Right-edge.Left>edge.Bottom-edge.Top
   ?Math.Max(24,Math.Min(110,edge.Bottom-edge.Top)):48;
  return Math.Min(area.Bottom,screen.Bottom-reserve);
 }
 bool ShowsProgressLine(){
  return Text(prefs,"theme","transparent")!="transparent"&&Flag(prefs,"progressLine",true)&&opened&&duration>0&&Width>=30;
 }
 void PaintProgress(Graphics g){
  if(!ShowsProgressLine())return;
  double elapsed=position+(paused?0:(DateTime.UtcNow-received).TotalSeconds);
  int x=8,w=Width-16,y=Height-2;
  using(var track=new SolidBrush(Color.FromArgb(64,ColorOf("unsung","#788599"))))g.FillRectangle(track,x,y,w,1);
  using(var fill=new SolidBrush(ColorOf("sung","#3478c8")))g.FillRectangle(fill,x,y,(float)(w*Math.Max(0,Math.Min(1,elapsed/duration))),1);
 }
 void ClickLyrics(MouseEventArgs e){
  if(e.Button==MouseButtons.Left&&skipClick){skipClick=false;return;}
  if(IsFloatingClickThrough())return;
  if(e.Button==MouseButtons.Right){Emit(new{type="settings"});return;}
  if(e.Button!=MouseButtons.Left)return;
  if(Text(prefs,"panelTrigger","click")=="click"&&CanTriggerPanel(e.Location)){
   if(PanelOpen)ClosePanel();else OpenPanel(false);
  }
 }
 bool PanelOpen{get{return desktopPanel||panel!=null&&!panel.IsDisposed;}}
 bool CanTriggerPanel(Point point){
  if(!opened||string.IsNullOrEmpty(trackId)||!Flag(prefs,"controlPanel",true)||!ClientRectangle.Contains(point))return false;
  return coverHit.Contains(point)?Flag(prefs,"panelCover",true):Flag(prefs,"panelLyrics",false);
 }
 void RefreshHoverPanel(){
  if(Text(prefs,"panelTrigger","click")!="hover"||!Visible||IsFloatingClickThrough())return;
  Point cursor=Cursor.Position;
  bool trigger=CanTriggerPanel(PointToClient(cursor));
  if(trigger){
   leftTrigger=DateTime.MinValue;
   if(enteredTrigger==DateTime.MinValue)enteredTrigger=DateTime.UtcNow;
   else if(!PanelOpen&&(DateTime.UtcNow-enteredTrigger).TotalMilliseconds>=300&&!hoverOpened){
    hoverOpened=true;OpenPanel(true);
   }
   return;
  }
  enteredTrigger=DateTime.MinValue;hoverOpened=false;
  if(!PanelOpen)return;
  if((desktopPanel?desktopPanelBounds:panel.Bounds).Contains(cursor)){leftTrigger=DateTime.MinValue;return;}
  if(leftTrigger==DateTime.MinValue)leftTrigger=DateTime.UtcNow;
  else if((DateTime.UtcNow-leftTrigger).TotalMilliseconds>=450&&(desktopPanel||!panel.Capture))ClosePanel();
 }
 Screen SelectedScreen(){
  string selected=Text(prefs,"monitor","primary");int index;
  var screens=Screen.AllScreens;
  return selected.StartsWith("display:")&&int.TryParse(selected.Substring(8),out index)&&index>=0&&index<screens.Length
   ?screens[index]:Screen.PrimaryScreen;
 }
 void UseParent(IntPtr parent){
  if(parent==IntPtr.Zero){
   if(GetAncestor(Handle,2)!=Handle){
    Hide();
    SetParent(Handle,IntPtr.Zero);
    int current=GetWindowLong(Handle,-16);
    SetWindowLong(Handle,-16,(current&~0x40000000)|unchecked((int)0x80000000));
   }
   return;
  }
  if(GetParent(Handle)==parent)return;
  Hide();
  SetWindowPos(Handle,new IntPtr(-2),0,0,0,0,0x10u|0x1u|0x2u|0x200u);
  int style=GetWindowLong(Handle,-16);
  SetWindowLong(Handle,-16,(style|0x40000000)&0x7fffffff);
  SetParent(Handle,parent);
 }
 [StructLayout(LayoutKind.Sequential)]
 struct APPBARDATA{public int Size;public IntPtr Handle;public uint Callback,Edge;public RECT Bounds;public IntPtr Param;}
 [DllImport("shell32.dll")]static extern UIntPtr SHAppBarMessage(uint message,ref APPBARDATA data);
 void RefreshShellAutoHide(){
  if(Interlocked.Exchange(ref readingAppBar,1)!=0)return;
  ThreadPool.QueueUserWorkItem(_=>{
   try{
    var data=new APPBARDATA{Size=Marshal.SizeOf(typeof(APPBARDATA))};
    int value=(int)(SHAppBarMessage(4,ref data).ToUInt64()&1);
    if(value==shellAutoHide)return;
    shellAutoHide=value;
    if(!IsDisposed&&IsHandleCreated)BeginInvoke((Action)(()=>{Attach();foreach(var child in mirrors)child.Attach();}));
   }catch(InvalidOperationException){}finally{Interlocked.Exchange(ref readingAppBar,0);}
  });
 }
 string TaskbarStatus(IntPtr parent,out RECT bounds){
  bounds=new RECT();
  if(parent==IntPtr.Zero||!GetWindowRect(parent,out bounds))return "unavailable";
  int width=bounds.Right-bounds.Left,height=bounds.Bottom-bounds.Top;
  if(height<=0||width<height)return "unavailable";
  var monitor=SelectedScreen().Bounds;
  var visible=Rectangle.Intersect(monitor,Rectangle.FromLTRB(bounds.Left,bounds.Top,bounds.Right,bounds.Bottom));
  return IsWindowVisible(parent)&&visible.Width>8&&visible.Height>=Math.Max(1,height-4)?"embedded":"taskbar-hidden";
 }
 void HideSurface(string state){
  Hide();ClosePanel();ReleaseSurfaceBuffer();Report(state);
 }
 [DllImport("user32.dll")]static extern bool IsWindowVisible(IntPtr handle);
 void Attach(){
  if(dragging)return;
  if(!mirror)using(var process=Process.GetCurrentProcess())
   Emit(new{type="memory",workingSet=process.WorkingSet64,privateBytes=process.PrivateMemorySize64,displays=DisplayOptions()});
  if(!enabled||ShouldHide()){HideSurface(enabled?"idle":"off");return;}
  bool floating=Text(prefs,"presentation","embedded")=="floating";
  if(shellAutoHide<0)return;
  string side=Text(prefs,"position","left");
  int desired=(int)Num(prefs,"width",320),offset=(int)Num(prefs,"offset",0);
  IntPtr shellTaskbar=ResolveTaskbar();
  // An Explorer child can prevent an auto-hiding taskbar from retracting.
  // Keep that layout inside the taskbar bounds with a separate, non-activating window.
  taskbarOverlay=!floating&&shellAutoHide==1;
  IntPtr parent=floating||taskbarOverlay?IntPtr.Zero:shellTaskbar;
  int x,y,w,h;
  if(floating){
   var area=SelectedScreen().WorkingArea;
   h=Math.Min(area.Height,Math.Max(46,(int)Num(prefs,"size",16)*2+12));
   w=Math.Min(desired,Math.Max(1,area.Width-24));
   x=FloatingAnchor(area,w,side);
   x=Math.Max(area.Left,Math.Min(area.Right-w,x+offset));
   y=Math.Max(area.Top,FloatingBottom(area,shellTaskbar)-h-(int)Num(prefs,"verticalOffset",16));
  }else{
   RECT bounds;
   string state=TaskbarStatus(shellTaskbar,out bounds);
   if(state!="embedded"){
    if(taskbarOverlay)UseParent(IntPtr.Zero);
    HideSurface(state);return;
   }
   int full=bounds.Right-bounds.Left;
   h=bounds.Bottom-bounds.Top;
   int reserve=(int)Math.Min(150,full*.10),gap=(int)Math.Max(120,full/2-280-reserve);
   w=Math.Min(desired,Flag(prefs,"autoFit",true)?gap:full);
   x=side=="center"?(full-w)/2:side=="right"?full/2+280:reserve;
   int horizontal=(int)Num(prefs,"embeddedOffset",0);
   x=Math.Max(0,Math.Min(full-w,x+horizontal));
   int offsetY=(int)Num(prefs,"embeddedY",0),padding=Math.Min(Math.Abs(offsetY),Math.Max(0,h-22));
   y=offsetY>0?padding:0;
   h-=padding;
   if(taskbarOverlay){x+=bounds.Left;y+=bounds.Top;}
  }
  UseParent(parent);
  if(parent==IntPtr.Zero?GetAncestor(Handle,2)!=Handle:GetParent(Handle)!=parent){HideSurface("unavailable");return;}
  taskbar=parent;
  floatingLayer=Text(prefs,"floatingLayer",Flag(prefs,"floatingTop",false)?"fullscreen":"window");
  var requested=new Rectangle(x,y,w,h);
  if(requested!=lastPlacement||lastPlacementParent!=parent){
   SetWindowPos(Handle,IntPtr.Zero,x,y,w,h,0x10u|0x4u);
   lastPlacement=requested;lastPlacementParent=parent;
   reportNextPaint=true;
  }
  if(floating)ApplyFloatingOrder();
  else{foregroundFullscreen=false;UpdateInputStyle();}
  if(!Visible)Show();
  if(taskbarOverlay)SetWindowPos(Handle,new IntPtr(-1),0,0,0,0,0x10u|0x1u|0x2u|0x200u);
  Report(floating?"floating":"embedded");
  if(reportNextPaint)DrawSurface();
 }
 bool IsFloatingClickThrough(){return Text(prefs,"presentation","embedded")=="floating"&&(Flag(prefs,"floatingClickThrough",false)||(foregroundFullscreen&&Flag(prefs,"gameClickThrough",true)));}
 protected override void WndProc(ref Message message){
  if(message.Msg==0x84&&IsFloatingClickThrough()){
   message.Result=new IntPtr(-1);
   return;
  }
  base.WndProc(ref message);
 }
 void UpdateInputStyle(){
  int current=GetWindowLong(Handle,-20);
  int next=IsFloatingClickThrough()?current|0x20:current&~0x20;
  if(next!=current)SetWindowLong(Handle,-20,next);
  if(IsFloatingClickThrough()&&PanelOpen)ClosePanel();
 }
 void ApplyFloatingOrder(){
  var front=GetForegroundWindow();var desktop=GetShellWindow();
  var name=new StringBuilder(128);GetClassName(front,name,name.Capacity);
  bool desktopActive=front==desktop||name.ToString()=="Progman"||name.ToString()=="WorkerW";
  var target=SelectedScreen().Bounds;
  bool coversScreen=front!=IntPtr.Zero&&front!=Handle&&!desktopActive&&!IsIconic(front)&&CoversScreen(front,target);
  foregroundFullscreen=coversScreen;
  UpdateInputStyle();
  bool top=floatingLayer=="fullscreen"||(floatingLayer=="window"&&!coversScreen)||(floatingLayer=="desktop"&&desktopActive);
  bool wasTop=(GetWindowLong(Handle,-20)&8)!=0;
  const uint flags=0x10u|0x1u|0x2u|0x200u;
  // A full-screen topmost window can enter ahead of us while both windows keep WS_EX_TOPMOST.
  bool behindGame=top&&coversScreen&&(GetWindowLong(front,-20)&8)!=0&&AboveLyrics(front);
  if(top!=wasTop||behindGame)SetWindowPos(Handle,new IntPtr(top?-1:-2),0,0,0,0,flags);
  if(!top&&!sentToBottom)SetWindowPos(Handle,new IntPtr(1),0,0,0,0,flags);
  sentToBottom=!top;
 }
 static bool CoversScreen(IntPtr window,Rectangle screen){
  RECT bounds;
  if(DwmGetWindowAttribute(window,9,out bounds,Marshal.SizeOf(typeof(RECT)))==0&&CoversBounds(bounds,screen))return true;
  return GetWindowRect(window,out bounds)&&CoversBounds(bounds,screen);
 }
 static bool CoversBounds(RECT bounds,Rectangle screen){
  return bounds.Left<=screen.Left+2&&bounds.Top<=screen.Top+2&&bounds.Right>=screen.Right-2&&bounds.Bottom>=screen.Bottom-2;
 }
 bool AboveLyrics(IntPtr window){
  for(var previous=GetWindow(Handle,3);previous!=IntPtr.Zero;previous=GetWindow(previous,3))
   if(previous==window)return true;
  return false;
 }
 void OpenPanel(bool hovering){
  if(PanelOpen||IsFloatingClickThrough()||!opened||string.IsNullOrEmpty(trackId))return;
  if(Flag(prefs,"desktopPopup",false)){
   var top=PointToScreen(Point.Empty);
   var work=Screen.FromPoint(top).WorkingArea;
   const int width=500,height=184;
   int left=Math.Max(work.Left,Math.Min(work.Right-width,top.X));
   int above=top.Y>=work.Top+height+8?top.Y-height-6:top.Y+Height+6;
   desktopPanelBounds=new Rectangle(left,Math.Max(work.Top,Math.Min(work.Bottom-height,above)),width,height);
   desktopPanel=true;leftTrigger=DateTime.MinValue;
   Emit(new{type="popup",open=true,x=desktopPanelBounds.X,y=desktopPanelBounds.Y,width=width,height=height,hover=hovering});
   return;
  }
  panel=new TaskbarPlaybackPanel((action,value)=>{
   if(opened&&!string.IsNullOrEmpty(trackId))Emit(new{type="control",action=action,position=value,trackId=trackId});
  },()=>Emit(new{type="settings"}));
  panel.FormClosed+=(s,e)=>{if(panel==s)panel=null;};
  UpdatePanel();
  var location=PointToScreen(Point.Empty);
  var area=Screen.FromPoint(location).WorkingArea;
  int x=Math.Max(area.Left,Math.Min(area.Right-panel.Width,location.X));
  int y=location.Y>=area.Top+panel.Height+8?location.Y-panel.Height-6:Math.Max(area.Top,location.Y+Height+6);
  panel.Location=new Point(x,Math.Min(area.Bottom-panel.Height,y));
  leftTrigger=DateTime.MinValue;
  panel.ShowPanel(hovering);
 }
 object[] DisplayOptions(){var screens=Screen.AllScreens;var result=new object[screens.Length];for(int i=0;i<screens.Length;i++)result[i]=new{id="display:"+i,label="显示器 "+(i+1)+(screens[i].Primary?" · 主显示器":""),device=screens[i].DeviceName};return result;}
 void CloseMirrors(){foreach(var child in mirrors){child.Close();child.Dispose();}mirrors.Clear();}
 void SyncDisplays(bool refresh=false){var screens=Screen.AllScreens;string key=enabled&&Text(prefs,"monitor","primary")=="all"?string.Join("|",Array.ConvertAll(screens,screen=>screen.DeviceName+screen.Bounds.ToString())):Text(prefs,"monitor","primary")+enabled; if(key==displayKey){if(refresh)foreach(var child in mirrors){var style=new Dictionary<string,object>(prefs);style["monitor"]=child.prefs["monitor"];style["type"]="style";child.Apply(style);}return;}displayKey=key;CloseMirrors();if(!enabled||Text(prefs,"monitor","primary")!="all")return;for(int i=0;i<screens.Length;i++){if(screens[i].Primary)continue;var child=new TaskbarSurface(false,true,Emit);mirrors.Add(child);var style=new Dictionary<string,object>(prefs);style["monitor"]="display:"+i;style["type"]="style";child.Apply(style);if(lastState!=null)child.Apply(lastState);}}
 IntPtr ResolveTaskbar(){string selected=Text(prefs,"monitor","primary");if(selected=="primary"||selected=="all")return FindWindow("Shell_TrayWnd",null);int index;var screens=Screen.AllScreens;if(!selected.StartsWith("display:")||!int.TryParse(selected.Substring(8),out index)||index<0||index>=screens.Length)return IntPtr.Zero;var target=screens[index];IntPtr found=IntPtr.Zero;EnumWindows((handle,parameter)=>{var name=new StringBuilder(128);GetClassName(handle,name,name.Capacity);if((name.ToString()=="Shell_TrayWnd"||name.ToString()=="Shell_SecondaryTrayWnd")&&Screen.FromHandle(handle).DeviceName==target.DeviceName){found=handle;return false;}return true;},IntPtr.Zero);return found;}
 [DllImport("user32.dll")]static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")]static extern IntPtr GetShellWindow();
 [DllImport("user32.dll")]static extern bool IsIconic(IntPtr window);
 [DllImport("dwmapi.dll")]static extern int DwmGetWindowAttribute(IntPtr window,int attribute,out RECT bounds,int size);
 delegate bool EnumWindowProc(IntPtr handle,IntPtr parameter);
 [DllImport("user32.dll")]static extern bool EnumWindows(EnumWindowProc callback,IntPtr parameter);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern int GetClassName(IntPtr handle,StringBuilder name,int count);
 bool desktopPanel;Rectangle desktopPanelBounds;
 bool ShouldHide(){return (Flag(prefs,"autoHide",true)&&(!opened||string.IsNullOrEmpty(trackId)))||(Flag(prefs,"hidePaused",false)&&paused&&opened);}
 void ClosePanel(){if(desktopPanel){desktopPanel=false;Emit(new{type="popup",open=false});}if(panel!=null){var old=panel;panel=null;old.Close();old.Dispose();}}
 void UpdatePanel(){if(panel!=null&&!panel.IsDisposed){string style=Text(prefs,"panelStyle","custom"); panel.ApplyAppearance(style=="theme"?ColorOf("panelThemeAccent","#afe4d1"):ColorOf("panelAccent","#f2e0a6"), style=="theme"?ColorOf("panelThemeBackground","#0b1410"):ColorOf("panelBackground","#282116"),style=="apple");panel.UpdatePlayback(title,artist,cover,position,duration,paused);}}
 void Report(string value){if(value==status&&reportedShellState==shellAutoHide)return;status=value;reportedShellState=shellAutoHide;Emit(new{type="status",status=value,parent=value=="embedded"?taskbar.ToInt64():0,taskbarOverlay=value=="embedded"&&taskbarOverlay,shellAutoHide=shellAutoHide==1,pid=Process.GetCurrentProcess().Id});}
 Color ColorOf(string key,string fallback){try{return ColorTranslator.FromHtml(Text(prefs,key,fallback));}catch{return ColorTranslator.FromHtml(fallback);}}
 protected override void OnPaintBackground(PaintEventArgs e){}
 protected override void OnPaint(PaintEventArgs e){DrawSurface();}
 void DrawSurface(){spectrumBounds=RectangleF.Empty;if((status!="embedded"&&status!="floating")||Width<1||Height<1)return;if(surfaceBuffer==null||surfaceBuffer.Width!=Width||surfaceBuffer.Height!=Height){ReleaseSurfaceBuffer();surfaceBuffer=new Bitmap(Width,Height,System.Drawing.Imaging.PixelFormat.Format32bppArgb);surfaceGraphics=Graphics.FromImage(surfaceBuffer);}var bitmap=surfaceBuffer;surfaceGraphics.ResetTransform();surfaceGraphics.ResetClip();PaintLyrics(surfaceGraphics);{var screen=GetDC(IntPtr.Zero);var memory=CreateCompatibleDC(screen);var handle=bitmap.GetHbitmap(Color.FromArgb(0));var old=SelectObject(memory,handle);try{var size=new SIZE{Width=Width,Height=Height};var source=new POINT();var blend=new BLEND{Operation=0,Flags=0,Alpha=(byte)(Math.Max(.25,Math.Min(1,Num(prefs,"opacity",1)))*255),Format=1};bool painted=UpdateLayeredWindow(Handle,screen,IntPtr.Zero,ref size,memory,ref source,0,ref blend,2);if(reportNextPaint||ticks%50==0){reportNextPaint=false;int error=painted?0:Marshal.GetLastWin32Error();RECT bounds;GetWindowRect(Handle,out bounds);Emit(new{type="render",painted=painted,error=error,renderStatus=status,window=Handle.ToInt64(),topLevel=GetAncestor(Handle,2)==Handle,layer=status=="floating"?floatingLayer:"embedded",topmost=(GetWindowLong(Handle,-20)&8)!=0,clickThrough=IsFloatingClickThrough(),bounds=new{x=bounds.Left,y=bounds.Top,width=bounds.Right-bounds.Left,height=bounds.Bottom-bounds.Top},progressLine=ShowsProgressLine(),showNext=Flag(prefs,"showNext",false),showTranslation=Flag(prefs,"showTranslation",false),singleLine=Flag(prefs,"singleLine",false),wordScanning=Flag(prefs,"wordScanning",true),panelTrigger=Text(prefs,"panelTrigger","click"),scroll=Flag(prefs,"scroll",true),spectrum=Text(prefs,"spectrum","off"),spectrumBounds=new{x=spectrumBounds.X,y=spectrumBounds.Y,w=spectrumBounds.Width,h=spectrumBounds.Height},lyricOffset=Num(prefs,"lyricOffset",0),width=Width,height=Height});}}finally{SelectObject(memory,old);DeleteObject(handle);DeleteDC(memory);ReleaseDC(IntPtr.Zero,screen);}}}
 void PaintLyrics(Graphics g){g.SmoothingMode=SmoothingMode.AntiAlias;g.TextRenderingHint=System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;g.Clear(Color.Transparent);string theme=Text(prefs,"theme","transparent");if(theme=="system"){try{theme=Convert.ToInt32(Microsoft.Win32.Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize","SystemUsesLightTheme",0))==1?"light":"dark";}catch{theme="dark";}}if(theme!="transparent")using(var b=new SolidBrush(Color.FromArgb((int)(255*Math.Max(.1,Math.Min(1,Num(prefs,"tint",.65)))),ColorOf("background",theme=="light"?"#f4f6fa":"#17251f")))){int r=(int)Math.Min(Height/2,Num(prefs,"radius",6));if(r<1)g.FillRectangle(b,0,0,Width,Height);else using(var shape=new GraphicsPath()){shape.AddArc(0,0,r*2,r*2,180,90);shape.AddArc(Width-r*2-1,0,r*2,r*2,270,90);shape.AddArc(Width-r*2-1,Height-r*2-1,r*2,r*2,0,90);shape.AddArc(0,Height-r*2-1,r*2,r*2,90,90);shape.CloseFigure();g.FillPath(b,shape);}}PaintProgress(g);coverHit=Rectangle.Empty;int left=8,right=8;if(Flag(prefs,"showCover",true)&&cover!=null){int size=Math.Min((int)Num(prefs,"coverSize",32),Height-8);int gap=(int)Num(prefs,"coverGap",8);bool coverRight=Text(prefs,"coverPosition","left")=="right";var coverRect=new Rectangle(coverRight?Width-size-6:6,(Height-size)/2,size,size);coverHit=coverRect;var clip=g.Save();int corner=Math.Min(size/2,(int)Num(prefs,"coverRadius",6));if(corner>0)using(var shape=new GraphicsPath()){shape.AddArc(coverRect.Left,coverRect.Top,corner*2,corner*2,180,90);shape.AddArc(coverRect.Right-corner*2,coverRect.Top,corner*2,corner*2,270,90);shape.AddArc(coverRect.Right-corner*2,coverRect.Bottom-corner*2,corner*2,corner*2,0,90);shape.AddArc(coverRect.Left,coverRect.Bottom-corner*2,corner*2,corner*2,90,90);shape.CloseFigure();g.SetClip(shape);g.DrawImage(cover,coverRect);}else g.DrawImage(cover,coverRect);g.Restore(clip);if(coverRight)right=size+6+gap;else left=size+6+gap;}double time=position+(paused?0:(DateTime.UtcNow-received).TotalSeconds)+Num(prefs,"lyricOffset",0);int index=-1;for(int i=0;i<lines.Count;i++)if(Num(lines[i],"displayTime",Num(lines[i],"time",0))<=time)index=i;while(index>0&&Num(lines[index-1],"time",-1)==Num(lines[index],"time",-2))index--;int following=index+1;while(following<lines.Count&&index>=0&&Num(lines[following],"time",-1)==Num(lines[index],"time",-2))following++;string translation=index<0?"":Text(lines[index],"translation","");string lyric=index>=0?Text(lines[index],"text",title):title;double start=index>=0?Num(lines[index],"time",0):0,end=following<lines.Count?Num(lines[following],"time",start+5):duration;double progress=end>start?Math.Max(0,Math.Min(1,(time-start)/(end-start))):0;
 if(index>=0&&lines[index].ContainsKey("glyphTiming"))progress=GlyphProgress(lines[index]["glyphTiming"] as System.Collections.IList,time,progress);
 string spectrumMode=Text(prefs,"spectrum","off");bool instrumental=index>=0&&Flag(lines[index],"instrumental",false);bool hasLyrics=HasUsableLyrics();
  bool interlude=instrumental&&Text(lines[index],"breakKind","intro")=="interlude";
 bool wordPause=!instrumental&&index>=0&&lines[index].ContainsKey("glyphTiming")&&IsWordPause(lines[index]["glyphTiming"] as System.Collections.IList,time);
 spectrumBounds=RectangleF.Empty;
 bool showSpectrum=spectrumMode!="off"&&(interlude||wordPause);
 int displayIndex=index;
 if(instrumental){
  bool intro=Text(lines[index],"breakKind","intro")=="intro";
  if(intro){displayIndex=-1;lyric=title;progress=1;}
  else for(int prev=index-1;prev>=0;prev--){if(Flag(lines[prev],"instrumental",false)||Flag(lines[prev],"introInfo",false))continue;displayIndex=prev;lyric=Text(lines[prev],"text","");translation=Text(lines[prev],"translation","");progress=GlyphProgress(lines[prev].ContainsKey("glyphTiming")?lines[prev]["glyphTiming"] as System.Collections.IList:null,time,1);break;}
 }
 while(following<lines.Count&&(Flag(lines[following],"instrumental",false)||string.IsNullOrWhiteSpace(Text(lines[following],"text",""))))following++;
 if(!hasLyrics){
  string fallback=Text(prefs,"noLyricText","track");
  if(fallback=="hide")return;
  progress=1;
  lyric=fallback=="status"?"暂无歌词":title;
  if(fallback=="track"&&Flag(prefs,"singleLine",false)&&artist.Length>0)lyric+=" · "+artist;
 }
 bool next=Flag(prefs,"showNext",false),translated=!instrumental&&Flag(prefs,"showTranslation",false)&&translation.Length>0,second=!Flag(prefs,"singleLine",false)&&(translated||next||Flag(prefs,"showTitle",false)||(!hasLyrics&&artist.Length>0));float sizeFont=(float)Math.Min(Num(prefs,"size",16),second?Math.Max(10,(Height-10)/2):Math.Max(12,Height-10));using(var font=new Font(Text(prefs,"font","Microsoft YaHei UI"),sizeFont,Num(prefs,"weight",400)>=600?FontStyle.Bold:FontStyle.Regular,GraphicsUnit.Pixel)){if(showSpectrum)PlaceSpectrum(g,lyric,font,ref left,ref right);else Array.Clear(smoothSpectrum,0,smoothSpectrum.Length);var rect=new RectangleF(left,second?1:2,Math.Max(5,Width-left-right),second?Height*.56f:Height-4);string key=trackId+"|"+displayIndex+"|"+lyric;if(key!=lineKey){previousLyric=lastLyric;lastLyric=lyric;lineKey=key;lineChanged=DateTime.UtcNow;}double elapsed=(DateTime.UtcNow-lineChanged).TotalMilliseconds/300;bool transition=Flag(prefs,"transition",true)&&previousLyric.Length>0&&elapsed<1;float blend=transition?(float)(1-Math.Pow(1-Math.Max(0,elapsed),3)):1;var clip=g.Save();g.SetClip(rect);if(transition){var oldRect=rect;oldRect.Y-=blend*rect.Height;PaintText(g,previousLyric,font,oldRect,1,true,1-blend);}var newRect=rect;newRect.Y+=(1-blend)*rect.Height;PaintText(g,lyric,font,newRect,progress,true,blend);g.Restore(clip);if(second){string other=!hasLyrics?artist:translated?translation:next?(following<lines.Count?Text(lines[following],"text",""):""):title+" · "+artist;if(other!=lastSecond){previousSecond=lastSecond;lastSecond=other;secondChanged=DateTime.UtcNow;}using(var small=new Font(font.FontFamily,Math.Max(10,sizeFont*.8f),FontStyle.Regular,GraphicsUnit.Pixel)){var secondRect=new RectangleF(left,Height*.55f,Width-left-right,Height*.43f);double age=(DateTime.UtcNow-secondChanged).TotalMilliseconds/560;float mix=translated&&Flag(prefs,"transition",true)&&previousSecond.Length>0?(float)(1-Math.Pow(1-Math.Max(0,Math.Min(1,age)),3)):1;var saved=g.Save();g.SetClip(secondRect);if(mix<1){var before=secondRect;before.Y-=mix*secondRect.Height;PaintText(g,previousSecond,small,before,0,false,1-mix);}secondRect.Y+=(1-mix)*secondRect.Height;if(next&&!translated&&Text(prefs,"theme","transparent")=="transparent")PaintNext(g,other,small,secondRect);else PaintText(g,other,small,secondRect,0,false,mix);g.Restore(saved);}}}
 }
 static bool IsWordPause(System.Collections.IList timings,double time){
  if(timings==null)return false;
  for(int i=1;i+1<timings.Count;i+=2){
   double end=Convert.ToDouble(timings[i]),next=Convert.ToDouble(timings[i+1]);
   if(time>=end&&time<next&&next-end>=2.4)return true;
  }
  return false;
 }
 static double GlyphProgress(System.Collections.IList timings,double time,double fallback){
  if(timings==null||timings.Count<2)return fallback;
  double units=0;
  for(int i=0;i+1<timings.Count;i+=2){
   double a=Convert.ToDouble(timings[i]),b=Convert.ToDouble(timings[i+1]);
   units+=Math.Max(0,Math.Min(1,(time-a)/Math.Max(.025,b-a)));
  }
  return units/(timings.Count/2);
 }
 bool HasUsableLyrics(){foreach(var line in lines){string value=Text(line,"text","").Trim();if(value.Length==0||value==title||value.Contains("暂无歌词")||value.Contains("没有歌词")||value.Contains("纯音乐")||value.Contains("No lyrics"))continue;return true;}return false;}
 void PaintSpectrum(Graphics g,RectangleF rect){
  const int bars=7;
  float step=rect.Width/bars,width=Math.Max(2,step*.48f);
  using(var pen=new Pen(Color.FromArgb(240,ColorOf("sung","#3478c8")),width)){
   pen.StartCap=pen.EndCap=LineCap.Round;
   for(int i=0;i<bars;i++){
    double band=(double)i*(spectrum.Length-1)/(bars-1);
    int a=(int)band,b=Math.Min(spectrum.Length-1,a+1);
    double target=paused?0:Math.Sqrt(Math.Min(1,spectrum[a]+(spectrum[b]-spectrum[a])*(band-a)));
    smoothSpectrum[i]+= (target-smoothSpectrum[i])*(target>smoothSpectrum[i]?.58:.22);
    float h=(float)Math.Max(width+1,smoothSpectrum[i]*rect.Height);
    float x=rect.X+i*step+step/2;
    g.DrawLine(pen,x,rect.Bottom-width/2,x,rect.Bottom-h+width/2);
   }
  }
 }
 void PlaceSpectrum(Graphics g,string lyric,Font font,ref int left,ref int right){
  const int width=40,gap=11;
  int available=Width-left-right;
  if(available<width+gap+40)return;
  using(var format=(StringFormat)StringFormat.GenericTypographic.Clone()){
   float content=Math.Min(available-width-gap,g.MeasureString(lyric,font,int.MaxValue,format).Width);
   string align=Text(prefs,"align","left");
   float x;
   if(align=="right"){x=Width-right-content-gap-width;left+=width+gap;}
   else{
    x=align=="center"?left+(available-width-gap-content)/2+content+gap:left+content+gap;
    right+=width+gap;
   }
   bool twoLines=!Flag(prefs,"singleLine",false)&&(Flag(prefs,"showNext",false)||Flag(prefs,"showTitle",false)||Flag(prefs,"showTranslation",false));
   float lane=twoLines?Height*.54f:Height;
   float h=Math.Min(20,lane*.72f);
   spectrumBounds=new RectangleF(x,(lane-h)/2,width,h);
   PaintSpectrum(g,spectrumBounds);
  }
 }

 void PaintNext(Graphics g,string value,Font font,RectangleF rect){
  if(string.IsNullOrEmpty(value)||rect.Width<=0)return;
  using(var format=(StringFormat)StringFormat.GenericTypographic.Clone()){
   format.FormatFlags=StringFormatFlags.NoWrap;
   format.LineAlignment=StringAlignment.Center;
   var width=Math.Min(rect.Width,g.MeasureString(value,font,int.MaxValue,format).Width+8);
   string align=Text(prefs,"align","left");
   float x=rect.X+(align=="center"?(rect.Width-width)/2:align=="right"?rect.Width-width:0);
   var box=new RectangleF(x,rect.Y,width,rect.Height);
   
   box.Inflate(-4,0);
   var color=ColorOf("unsung","#788599");
   using(var glyphs=new GraphicsPath())
   using(var edge=new Pen(Color.FromArgb(170,15,20,30),1.15f))
   using(var text=new SolidBrush(color)){
    glyphs.AddString(value,font.FontFamily,(int)font.Style,font.Size,box,format);
    edge.LineJoin=LineJoin.Round;
    if(Flag(prefs,"shadow",true))g.DrawPath(edge,glyphs);
    g.FillPath(text,glyphs);
   }
  }
 }
 void PaintText(Graphics g,string value,Font font,RectangleF rect,double progress,bool active,float opacity=1){if(string.IsNullOrEmpty(value))return;using(var format=(StringFormat)StringFormat.GenericTypographic.Clone()){format.FormatFlags=StringFormatFlags.NoWrap|StringFormatFlags.MeasureTrailingSpaces;format.LineAlignment=StringAlignment.Center;float width=g.MeasureString(value,font,int.MaxValue,format).Width;float offset=0;if(width>rect.Width&&Flag(prefs,"scroll",true))offset=(float)Math.Max(0,Math.Min(width-rect.Width,width*progress-rect.Width*.65));float x=rect.X-offset;if(width<rect.Width){string align=Text(prefs,"align","left");if(align=="center")x+=(rect.Width-width)/2;else if(align=="right")x+=rect.Width-width;}var saved=g.Save();g.SetClip(rect,CombineMode.Intersect);var textRect=new RectangleF(x,rect.Y,Math.Max(width+4,rect.Width),rect.Height);bool scan=active&&Flag(prefs,"wordScanning",true)&&HasUsableLyrics();if(Flag(prefs,"shadow",true))using(var shadow=new SolidBrush(Color.FromArgb((int)(130*opacity),0,0,0))){var shifted=textRect;shifted.Offset(1,1);g.DrawString(value,font,shadow,shifted,format);}using(var brush=new SolidBrush(Color.FromArgb((int)(255*opacity),ColorOf("unsung","#788599"))))g.DrawString(value,font,brush,textRect,format);if(scan&&progress>0){g.SetClip(RectangleF.Intersect(rect,new RectangleF(x,rect.Y,(float)(width*progress),rect.Height)),CombineMode.Intersect);using(var sung=new SolidBrush(Color.FromArgb((int)(255*opacity),ColorOf("sung","#3478c8"))))g.DrawString(value,font,sung,textRect,format);}g.Restore(saved);}}
 [StructLayout(LayoutKind.Sequential)]struct SIZE{public int Width,Height;}[StructLayout(LayoutKind.Sequential)]struct POINT{public int X,Y;}[StructLayout(LayoutKind.Sequential,Pack=1)]struct BLEND{public byte Operation,Flags,Alpha,Format;}
 [DllImport("user32.dll")]static extern IntPtr GetDC(IntPtr h);[DllImport("user32.dll")]static extern int ReleaseDC(IntPtr h,IntPtr d);[DllImport("gdi32.dll")]static extern IntPtr CreateCompatibleDC(IntPtr d);[DllImport("gdi32.dll")]static extern IntPtr SelectObject(IntPtr d,IntPtr obj);[DllImport("gdi32.dll")]static extern bool DeleteObject(IntPtr o);[DllImport("gdi32.dll")]static extern bool DeleteDC(IntPtr d);[DllImport("user32.dll",SetLastError=true)]static extern bool UpdateLayeredWindow(IntPtr h,IntPtr screen,IntPtr destination,ref SIZE size,IntPtr memory,ref POINT source,uint key,ref BLEND blend,uint flags);
 [DllImport("user32.dll")]static extern IntPtr GetAncestor(IntPtr handle,uint flags);
 [DllImport("user32.dll")]static extern IntPtr GetWindow(IntPtr handle,uint command);
 [StructLayout(LayoutKind.Sequential)]struct RECT{public int Left,Top,Right,Bottom;}
 [DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern IntPtr FindWindow(string cls,string name);[DllImport("user32.dll")]static extern IntPtr SetParent(IntPtr child,IntPtr parent);[DllImport("user32.dll")]static extern IntPtr GetParent(IntPtr hwnd);[DllImport("user32.dll")]static extern bool GetWindowRect(IntPtr h,out RECT r);[DllImport("user32.dll")]static extern int GetWindowLong(IntPtr h,int n);[DllImport("user32.dll")]static extern int SetWindowLong(IntPtr h,int n,int v);[DllImport("user32.dll")]static extern bool SetLayeredWindowAttributes(IntPtr h,uint key,byte alpha,uint flags);[DllImport("user32.dll")]static extern bool SetWindowPos(IntPtr h,IntPtr after,int x,int y,int w,int height,uint flags);
}
