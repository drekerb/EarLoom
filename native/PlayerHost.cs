using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using System.Windows.Media;

// A small, independent Windows audio process. The browser UI is disposable.
internal static class Program {
    [STAThread]
    static void Main(string[] args) {
        AppIdentity.Apply();
        try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { }
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new PlayerContext(args));
    }
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
}

internal sealed class PlayerContext : ApplicationContext {
    readonly Form dispatcher = new Form { ShowInTaskbar = false, Opacity = 0, Width = 1, Height = 1 };
    readonly MediaPlayer player = new MediaPlayer();
    readonly JavaScriptSerializer json = new JavaScriptSerializer();
    readonly StreamWriter output;
    readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer();
    readonly NotifyIcon tray;
    readonly string root, url, storage;
    readonly bool headless;
    EventWaitHandle showEvent;
    EventWaitHandle quitEvent;
    IntPtr uiJob = IntPtr.Zero;
    int uiPid;
    bool uiSeen, paused = true, opened, disposed, minimizeNotice;
    DateTime uiStarted, lastReport = DateTime.MinValue, lastUiSample = DateTime.MinValue;
    double duration, volume = .8, deferredSeek;
    long uiBytes, uiPrivate;
    double uiCpuMS;
    int uiProcesses;
    string trackId, title = "MineLink", error;
    double generation;
    bool introEntered;
    DesktopLyrics lyricsWindow;
    readonly List<double> lyricTimes=new List<double>();
    readonly List<string> lyricTexts=new List<string>();
    readonly System.Windows.Forms.Timer lyricTimer=new System.Windows.Forms.Timer();

    public PlayerContext(string[] args) {
        root = args.Length > 0 ? args[0] : AppDomain.CurrentDomain.BaseDirectory;
        url = args.Length > 1 ? args[1] : "http://127.0.0.1:4318";
        storage = args.Length > 2 && !args[2].StartsWith("--") ? args[2] : Path.Combine(root,"data");
        headless = Array.IndexOf(args, "--headless") >= 0;
        output = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true };
        IntPtr handle = dispatcher.Handle;
        player.MediaOpened += delegate {
            opened = true;
            duration = player.NaturalDuration.HasTimeSpan ? player.NaturalDuration.TimeSpan.TotalSeconds : 0;
            if (deferredSeek > 0) player.Position = TimeSpan.FromSeconds(Math.Min(duration, deferredSeek));
            if (!paused) player.Play();
            Report();
        };
        player.MediaEnded += delegate { paused = true; Report(); Emit(new { type = "ended", trackId = trackId,generation=generation }); };
        player.MediaFailed += delegate {
            paused = true; opened = false; error = "系统无法解码这首音频，请尝试 MP3、WAV 或其他受支持的文件。";
            Report();
        };
        if (!headless) {
            var menu = new ContextMenuStrip();
            menu.Items.Add("打开音乐空间", null, delegate { SafeShowUI(); });
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("播放 / 暂停", null, delegate { Emit(new { type = "action", action = "toggle" }); });
            menu.Items.Add("上一首", null, delegate { Emit(new { type = "action", action = "previous" }); });
            menu.Items.Add("下一首", null, delegate { Emit(new { type = "action", action = "next" }); });
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("完全退出", null, delegate { Emit(new { type = "action", action = "quit" }); });
            tray = new NotifyIcon { Text = "MineLink · 后台播放", Icon = TrayIcon(), ContextMenuStrip = menu, Visible = true };
            tray.DoubleClick += delegate { SafeShowUI(); };
            showEvent = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\MineLink.ShowUI." + new Uri(url).Port);
            quitEvent = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\MineLink.Quit." + new Uri(url).Port);
            var showThread = new Thread(delegate() {
                try { while (!disposed) {int signal=WaitHandle.WaitAny(new WaitHandle[]{showEvent,quitEvent});if(!disposed)dispatcher.BeginInvoke((Action)delegate {if(signal==1)Emit(new {type="action",action="quit"});else SafeShowUI();}); } } catch { }
            }) { IsBackground = true, Name = "MineLink window signal" };
            showThread.Start();
        }
        timer.Interval = 750;
        timer.Tick += delegate {
            MonitorUI();
            if ((DateTime.UtcNow - lastReport).TotalMilliseconds >= (uiJob == IntPtr.Zero ? 2000 : 750) && (!paused || uiJob != IntPtr.Zero)) Report();
        };
        timer.Start();
        lyricTimer.Interval=150;
        lyricTimer.Tick+=delegate {UpdateDesktopLyrics();};
        var readerThread = new Thread(ReadCommands) { IsBackground = true, Name = "MineLink command pipe" };
        readerThread.Start();
        Emit(new { type = "ready", pid = Process.GetCurrentProcess().Id });
        Report();
    }

    Icon TrayIcon() {
        string iconPath=Path.Combine(root,"MineLink.ico");if(File.Exists(iconPath))return new Icon(iconPath,32,32);
        using (var bitmap = new Bitmap(32, 32)) {
            using (var g = Graphics.FromImage(bitmap)) {
                g.Clear(System.Drawing.Color.FromArgb(14, 29, 22));
                using (var pen = new System.Drawing.Pen(System.Drawing.Color.FromArgb(175, 228, 209), 3)) {
                    pen.StartCap = pen.EndCap = System.Drawing.Drawing2D.LineCap.Round;
                    g.DrawLines(pen, new Point[] { new Point(6, 23), new Point(6, 10), new Point(13, 19), new Point(19, 10), new Point(26, 19), new Point(26, 8) });
                }
            }
            IntPtr handle = bitmap.GetHicon();
            var clone = (Icon)Icon.FromHandle(handle).Clone();
            Win.DestroyIcon(handle);
            return clone;
        }
    }

    void ReadCommands() {
        try {
            using (var reader = new StreamReader(Console.OpenStandardInput(), Encoding.UTF8)) {
                string line;
                while ((line = reader.ReadLine()) != null) {
                    string commandLine = line;
                    if (disposed) return;
                    dispatcher.BeginInvoke((Action)delegate {
                        try { Handle(json.Deserialize<Dictionary<string, object>>(commandLine)); }
                        catch (Exception e) { Emit(new { type = "hostError", message = e.Message }); }
                    });
                }
            }
        } catch { }
        if (!disposed) try { dispatcher.BeginInvoke((Action)delegate { ExitThread(); }); } catch { }
    }
    static string Text(Dictionary<string, object> cmd, string key, string fallback) { return cmd.ContainsKey(key) ? Convert.ToString(cmd[key]) : fallback; }
    static double Number(Dictionary<string, object> cmd, string key, double fallback) { return cmd.ContainsKey(key) ? Convert.ToDouble(cmd[key]) : fallback; }
    void Handle(Dictionary<string, object> cmd) {
        string type = Text(cmd, "type", "");
        switch (type) {
            case "load":
                player.Close(); opened = false; duration = 0; error = null; deferredSeek = Math.Max(0,Number(cmd,"position",0));
                trackId = Text(cmd, "trackId", null); title = Text(cmd, "title", "MineLink");
                generation=Number(cmd,"generation",generation+1);
                lyricTimes.Clear();lyricTexts.Clear();
                if(cmd.ContainsKey("lyrics"))foreach(object item in (System.Collections.IEnumerable)cmd["lyrics"]){
                    var line=item as Dictionary<string,object>;
                    if(line!=null){lyricTimes.Add(Number(line,"time",0));lyricTexts.Add(Text(line,"text",""));}
                }
                paused = cmd.ContainsKey("paused")&&Convert.ToBoolean(cmd["paused"]); volume = Math.Max(0, Math.Min(1, Number(cmd, "volume", volume)));
                player.Volume = volume;
                var sourcePath=Text(cmd,"path","");
                player.Open(new Uri(sourcePath.StartsWith("http://")||sourcePath.StartsWith("https://")?sourcePath:Path.GetFullPath(sourcePath),UriKind.Absolute));
                break;
            case "play": paused = false; if (opened) player.Play(); break;
            case "pause": paused = true; player.Pause(); break;
            case "stop": player.Close(); trackId = null; paused = true; opened = false; duration = 0; error = null;lyricTimes.Clear();lyricTexts.Clear();UpdateDesktopLyrics(); break;
            case "seek": deferredSeek = Math.Max(0, Number(cmd, "position", 0)); if (opened) player.Position = TimeSpan.FromSeconds(Math.Min(duration, deferredSeek)); break;
            case "volume": volume = Math.Max(0, Math.Min(1, Number(cmd, "volume", .8))); player.Volume = volume; break;
            case "show": if (!headless) ShowUI(); break;
            case "hide": HideUI(); break;
            case "stats": lastUiSample = DateTime.MinValue; break;
            case "intro-entered": introEntered=true;break;
            case "desktop-lyrics":
                if(!headless){
                    if(lyricsWindow==null){lyricsWindow=new DesktopLyrics();lyricsWindow.FormClosed+=delegate {lyricTimer.Stop();lyricsWindow=null;Report();};}
                    if(lyricsWindow.Visible){lyricsWindow.Hide();lyricTimer.Stop();}else{lyricsWindow.Show();UpdateDesktopLyrics();lyricTimer.Start();}
                }
                break;
            case "quit": ExitThread(); return;
        }
        Report();
    }
    void Emit(object value) {
        if (disposed) return;
        try { lock (output) output.WriteLine(json.Serialize(value)); } catch { ExitThread(); }
    }
    void UpdateDesktopLyrics(){
        if(lyricsWindow==null||!lyricsWindow.Visible)return;
        int index=-1;double position=opened?player.Position.TotalSeconds:0;
        for(int i=0;i<lyricTimes.Count&&lyricTimes[i]<=position;i++)index=i;
        string current=index>=0?lyricTexts[index]:(trackId==null?"MineLink · 等待播放":title);
        string next=index+1<lyricTexts.Count?lyricTexts[index+1]:(lyricTexts.Count==0?"暂无歌词，可在播放器中导入 LRC":"");
        lyricsWindow.SetLines(current,next);
    }
    long appBytes; int appProcesses; DateTime appSample=DateTime.MinValue;
    void SampleApplication(){
        if((DateTime.UtcNow-appSample).TotalSeconds<5)return;
        var rows=AppMemory.Read(root);if(rows==null)return;
        appBytes=rows.Item1;appProcesses=rows.Item2;appSample=DateTime.UtcNow;
    }
    void Report() {
        if (disposed) return;
        SampleUI();SampleApplication();
        using (var process = Process.GetCurrentProcess()) {
            double position = opened ? player.Position.TotalSeconds : deferredSeek;
            Emit(new { type = "state", trackId = trackId,generation=generation, paused = paused, opened = opened, position = position, duration = duration, volume = volume, error = error,desktopLyrics=lyricsWindow!=null&&lyricsWindow.Visible,
                appBytes=appBytes,appProcesses=appProcesses,appSample=appSample.ToString("o"),hostBytes = process.WorkingSet64, hostPrivate = process.PrivateMemorySize64, hostCpuMS = process.TotalProcessorTime.TotalMilliseconds,
                uiBytes = uiBytes, uiPrivate = uiPrivate, uiCpuMS = uiCpuMS, uiProcesses = uiProcesses, uiPid = uiPid, uiVisible = uiJob != IntPtr.Zero });
        }
        if (tray != null) {
            string text = "MineLink · " + (trackId == null ? "音乐空间" : (paused ? "已暂停 · " : "正在播放 · ") + title);
            tray.Text = text.Length > 63 ? text.Substring(0, 63) : text;
        }
        lastReport = DateTime.UtcNow;
    }

    string BrowserFile() {
        string[] candidates = {
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Microsoft\Edge\Application\msedge.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Microsoft\Edge\Application\msedge.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Google\Chrome\Application\chrome.exe")
        };
        foreach (string candidate in candidates) if (File.Exists(candidate)) return candidate;
        throw new FileNotFoundException("未找到 Edge 或 Chrome，无法打开音乐界面。");
    }
    void ShowUI() {
        if (uiJob != IntPtr.Zero) {
            IntPtr window = Window();
            if (window != IntPtr.Zero) { Win.ShowWindow(window, 9); Win.SetForegroundWindow(window); return; }
            HideUI();
        }
        string embedded = Path.Combine(root,"native","MineLink.UI.exe");
        bool useEmbedded = File.Exists(embedded);
        string browser = useEmbedded ? embedded : BrowserFile();
        string profile = Path.Combine(storage, useEmbedded ? "webview-profile" : "desktop-profile");
        Directory.CreateDirectory(profile);
        // A dedicated browser profile and an owned job prevent touching the user's ordinary tabs.
        uiJob = Win.CreateJobObject(IntPtr.Zero, null);
        if (uiJob == IntPtr.Zero) throw new System.ComponentModel.Win32Exception();
        var limits = new Win.ExtendedLimits(); limits.Basic.LimitFlags = 0x2000;
        int limitsSize = Marshal.SizeOf(limits); IntPtr buffer = Marshal.AllocHGlobal(limitsSize);
        try {
            Marshal.StructureToPtr(limits, buffer, false);
            if (!Win.SetInformationJobObject(uiJob, 9, buffer, (uint)limitsSize)) throw new System.ComponentModel.Win32Exception();
        } finally { Marshal.FreeHGlobal(buffer); }
        var startup = new Win.StartupInfo(); startup.cb = Marshal.SizeOf(startup);
        Win.ProcessInformation info;
        string startUrl=url+(introEntered?"/?resume=1":"");
        string command = useEmbedded ? "\""+browser+"\" \""+startUrl+"\" \""+profile+"\"" : "\"" + browser + "\" --user-data-dir=\"" + profile + "\" --app=" + startUrl + " --window-size=1440,960 --no-first-run --no-default-browser-check --disable-background-mode";
        if (!Win.CreateProcess(browser, new StringBuilder(command), IntPtr.Zero, IntPtr.Zero, false, 4, IntPtr.Zero, root, ref startup, out info)) {
            Win.CloseHandle(uiJob); uiJob = IntPtr.Zero; throw new System.ComponentModel.Win32Exception();
        }
        try {
            if (!Win.AssignProcessToJobObject(uiJob, info.process)) { Win.TerminateProcess(info.process, 1); Win.CloseHandle(uiJob); uiJob = IntPtr.Zero; throw new System.ComponentModel.Win32Exception(); }
            uiPid = (int)info.processId;
            Win.ResumeThread(info.thread);
        } finally { Win.CloseHandle(info.thread); Win.CloseHandle(info.process); }
        uiStarted = DateTime.UtcNow; uiSeen = false; lastUiSample = DateTime.MinValue;
        Emit(new { type = "ui", visible = true }); Report();
    }
    void SafeShowUI() {
        try { ShowUI(); }
        catch(Exception e) {
            if(uiJob!=IntPtr.Zero){Win.TerminateJobObject(uiJob,1);Win.CloseHandle(uiJob);uiJob=IntPtr.Zero;}
            Emit(new {type="hostError",message=e.Message});
            if(tray!=null)tray.ShowBalloonTip(3000,"音乐界面暂时无法打开",e.Message,ToolTipIcon.Warning);
        }
    }
    IntPtr Window() {
        IntPtr result = IntPtr.Zero;
        Win.EnumWindows(delegate(IntPtr h, IntPtr l) {
            uint pid; Win.GetWindowThreadProcessId(h, out pid);
            if (pid == uiPid && Win.IsWindowVisible(h) && Win.GetWindow(h, 4) == IntPtr.Zero) { result = h; return false; }
            return true;
        }, IntPtr.Zero);
        return result;
    }
    void MonitorUI() {
        if (uiJob == IntPtr.Zero) return;
        IntPtr window = Window();
        if (window != IntPtr.Zero) {
            uiSeen = true;
            if (Win.IsIconic(window)) HideUI();
        } else if (uiSeen || (DateTime.UtcNow - uiStarted).TotalSeconds > 30) HideUI();
    }
    void HideUI() {
        if (uiJob != IntPtr.Zero) {
            // Kill only this app's disposable UI process group; audio and library service stay alive.
            Win.TerminateJobObject(uiJob, 0); Win.CloseHandle(uiJob); uiJob = IntPtr.Zero;
            uiPid = 0; uiBytes = 0; uiPrivate = 0; uiProcesses = 0; uiCpuMS = 0;
            Emit(new { type = "ui", visible = false });
            if (!minimizeNotice && tray != null) { tray.ShowBalloonTip(2500, "MineLink 已收起", "音乐继续播放，3D 界面已释放。双击托盘图标即可恢复。", ToolTipIcon.Info); minimizeNotice = true; }
            Report();
        }
    }
    void SampleUI() {
        if (uiJob == IntPtr.Zero) { uiBytes = 0; uiPrivate = 0; uiProcesses = 0; uiCpuMS = 0; return; }
        if ((DateTime.UtcNow - lastUiSample).TotalSeconds < 5) return;
        IntPtr buffer = Marshal.AllocHGlobal(8 + 128 * IntPtr.Size);
        try {
            uint returned;
            uiBytes = uiPrivate = 0; uiProcesses = 0; uiCpuMS = 0;
            if (Win.QueryInformationJobObject(uiJob, 3, buffer, (uint)(8 + 128 * IntPtr.Size), out returned)) {
                int count = Math.Min(128, Marshal.ReadInt32(buffer, 4));
                for (int i = 0; i < count; i++) {
                    int pid = (int)Marshal.ReadIntPtr(buffer, 8 + i * IntPtr.Size);
                    try { using (var p = Process.GetProcessById(pid)) { uiBytes += p.WorkingSet64; uiPrivate += p.PrivateMemorySize64; uiCpuMS += p.TotalProcessorTime.TotalMilliseconds; uiProcesses++; } } catch { }
                }
            }
        } finally { Marshal.FreeHGlobal(buffer); }
        lastUiSample = DateTime.UtcNow;
    }
    protected override void ExitThreadCore() {
        if (disposed) return;
        // Mark first: the parent may have already closed stdout. Do not reenter
        // shutdown from a failed status write while releasing the UI job.
        disposed = true; minimizeNotice = true;
        HideUI();
        lyricTimer.Stop();lyricTimer.Dispose();if(lyricsWindow!=null)lyricsWindow.Dispose();
        if (showEvent != null) { showEvent.Set(); showEvent.Dispose(); } timer.Stop(); timer.Dispose(); player.Close();
        if(quitEvent!=null)quitEvent.Dispose();
        if (tray != null) { tray.Visible = false; tray.Icon.Dispose(); tray.Dispose(); }
        dispatcher.Dispose(); output.Dispose(); base.ExitThreadCore();
    }
}

internal sealed class DesktopLyrics : Form {
    readonly Label current=new Label(),next=new Label();
    public DesktopLyrics(){
        HandleCreated+=delegate {SoftCorners.Apply(this);};
        Text="MineLink 桌面歌词";FormBorderStyle=FormBorderStyle.None;ShowInTaskbar=false;TopMost=true;
        BackColor=System.Drawing.Color.FromArgb(18,25,23);Opacity=.94;ClientSize=new Size(800,108);
        StartPosition=FormStartPosition.Manual;
        var area=Screen.PrimaryScreen.WorkingArea;Location=new Point(area.Left+(area.Width-Width)/2,area.Bottom-Height-50);
        current.SetBounds(20,10,750,48);next.SetBounds(20,61,750,34);
        current.Font=new Font("Microsoft YaHei UI",21,FontStyle.Bold);next.Font=new Font("Microsoft YaHei UI",13);
        current.ForeColor=System.Drawing.Color.FromArgb(195,245,218);next.ForeColor=System.Drawing.Color.FromArgb(162,179,170);
        foreach(var label in new[]{current,next}){label.TextAlign=ContentAlignment.MiddleCenter;label.AutoEllipsis=true;Controls.Add(label);label.MouseDown+=Drag;}
        var close=new Button {Text="×",FlatStyle=FlatStyle.Flat,ForeColor=System.Drawing.Color.White,Bounds=new Rectangle(773,0,27,27),TabStop=false};
        close.FlatAppearance.BorderSize=0;close.Click+=delegate {Close();};Controls.Add(close);close.BringToFront();
        MouseDown+=Drag;
    }
    protected override bool ShowWithoutActivation {get{return true;}}
    public void SetLines(string line,string following){if(current.Text!=line)current.Text=line;if(next.Text!=following)next.Text=following;}
    void Drag(object sender,MouseEventArgs e){if(e.Button==MouseButtons.Left){ReleaseCapture();SendMessage(Handle,0xA1,new IntPtr(2),IntPtr.Zero);}}
    [DllImport("user32.dll")] static extern bool ReleaseCapture();
    [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr hwnd,int message,IntPtr wParam,IntPtr lParam);
}
internal static class Win {
    [StructLayout(LayoutKind.Sequential)] public struct BasicLimits { public long ProcessUserTime, JobUserTime; public uint LimitFlags; public UIntPtr MinWorkingSet, MaxWorkingSet; public uint ActiveProcessLimit; public UIntPtr Affinity; public uint PriorityClass, SchedulingClass; }
    [StructLayout(LayoutKind.Sequential)] public struct IoCounters { public ulong ReadOps, WriteOps, OtherOps, ReadBytes, WriteBytes, OtherBytes; }
    [StructLayout(LayoutKind.Sequential)] public struct ExtendedLimits { public BasicLimits Basic; public IoCounters Io; public UIntPtr ProcessMemory, JobMemory, PeakProcessMemory, PeakJobMemory; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct StartupInfo { public int cb; public string reserved, desktop, title; public uint x,y,xSize,ySize,xCount,yCount,fill,flags; public short showWindow,reserved2; public IntPtr reservedPtr,stdIn,stdOut,stdErr; }
    [StructLayout(LayoutKind.Sequential)] public struct ProcessInformation { public IntPtr process, thread; public uint processId, threadId; }
    public delegate bool EnumProc(IntPtr window, IntPtr parameter);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern IntPtr CreateJobObject(IntPtr attributes,string name);
    [DllImport("kernel32.dll", SetLastError=true)] public static extern bool SetInformationJobObject(IntPtr job,int type,IntPtr info,uint size);
    [DllImport("kernel32.dll", SetLastError=true)] public static extern bool QueryInformationJobObject(IntPtr job,int type,IntPtr info,uint size,out uint returned);
    [DllImport("kernel32.dll", SetLastError=true)] public static extern bool AssignProcessToJobObject(IntPtr job,IntPtr process);
    [DllImport("kernel32.dll", SetLastError=true)] public static extern bool TerminateJobObject(IntPtr job,uint exitCode);
    [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll")] public static extern uint ResumeThread(IntPtr thread);
    [DllImport("kernel32.dll")] public static extern bool TerminateProcess(IntPtr process,uint code);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern bool CreateProcess(string application,StringBuilder command,IntPtr processAttrs,IntPtr threadAttrs,bool inherit,uint flags,IntPtr environment,string cwd,ref StartupInfo startup,out ProcessInformation info);
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc proc,IntPtr param);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h,uint command);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h,int command);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] public static extern bool DestroyIcon(IntPtr h);
}

internal static class AppMemory {
 [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] struct Entry {public uint size,usage,pid;public UIntPtr heap;public uint module,threads,parent;public int priority;public uint flags;[MarshalAs(UnmanagedType.ByValTStr,SizeConst=260)] public string name;}
 [DllImport("kernel32.dll")] static extern IntPtr CreateToolhelp32Snapshot(uint flags,uint pid);
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern bool Process32First(IntPtr h,ref Entry e);
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern bool Process32Next(IntPtr h,ref Entry e);
 public static Tuple<long,int> Read(string root){
  IntPtr snapshot=CreateToolhelp32Snapshot(2,0);if(snapshot==new IntPtr(-1))return null;
  var parents=new Dictionary<int,int>();
  try{var entry=new Entry();entry.size=(uint)Marshal.SizeOf(typeof(Entry));if(Process32First(snapshot,ref entry))do{parents[(int)entry.pid]=(int)entry.parent;}while(Process32Next(snapshot,ref entry));}finally{Win.CloseHandle(snapshot);}
  int self;using(var process=Process.GetCurrentProcess())self=process.Id;
  int service;if(!parents.TryGetValue(self,out service))return null;
  try{using(var process=Process.GetProcessById(service)){if(!String.Equals(process.MainModule.FileName,Path.Combine(root,"runtime","node.exe"),StringComparison.OrdinalIgnoreCase))return null;}}catch{return null;}
  var ids=new HashSet<int>();ids.Add(service);bool added;
  do{added=false;foreach(var pair in parents)if(ids.Contains(pair.Value)&&ids.Add(pair.Key))added=true;}while(added);
  long bytes=0;int count=0;foreach(int pid in ids)try{using(var process=Process.GetProcessById(pid)){bytes+=process.WorkingSet64;count++;}}catch{}
  return Tuple.Create(bytes,count);
 }
}
