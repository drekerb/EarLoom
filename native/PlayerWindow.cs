using System;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal static class WindowProgram {
    [STAThread]
    static void Main(string[] args) {
        AppIdentity.Apply();
        try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { SetProcessDPIAware(); }
        Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
        if(args.Length<2)return;
        Application.Run(new MusicWindow(args[0],args[1]));
    }
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
}
internal sealed class MusicWindow : Form {
    readonly WebView2 view=new WebView2();
    readonly string url,folder;

    public MusicWindow(string startUrl,string profileFolder) {
        url=startUrl;folder=profileFolder;
        Text="Earloom";BackColor=Color.FromArgb(9,12,14);
        string iconPath=System.IO.Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"..","Earloom.ico");if(System.IO.File.Exists(iconPath))Icon=new Icon(iconPath);
        FormBorderStyle=FormBorderStyle.None;Padding=Padding.Empty;BackColor=Color.FromArgb(9,14,12);
        var area=Screen.PrimaryScreen.WorkingArea;
        ClientSize=new Size(Math.Min(1720,area.Width-80),Math.Min(1040,area.Height-80));MinimumSize=new Size(750,570);StartPosition=FormStartPosition.CenterScreen;
        view.Dock=DockStyle.Fill;view.Margin=Padding.Empty;view.DefaultBackgroundColor=BackColor;Controls.Add(view);
        Opacity=0; // Reveal only when the actual page has painted.
        Shown+=Initialize;
        HandleCreated+=delegate {SoftCorners.Apply(this);};
        SizeChanged+=delegate {SoftCorners.Apply(this);};
        FormClosed+=delegate { view.Dispose(); };
    }
    protected override CreateParams CreateParams {get{var parameters=base.CreateParams;parameters.Style&=~0x00C40000;parameters.ExStyle&=~0x00020300;parameters.ClassStyle&=~0x00020000;return parameters;}}
    void ToggleMaximize(){MaximizedBounds=Screen.FromHandle(Handle).WorkingArea;WindowState=WindowState==FormWindowState.Maximized?FormWindowState.Normal:FormWindowState.Maximized;}
    void DragWindow(object sender,MouseEventArgs e){if(e.Button==MouseButtons.Left){ReleaseCapture();SendMessage(Handle,0xA1,new IntPtr(2),IntPtr.Zero);}}
    protected override void WndProc(ref Message message){
        base.WndProc(ref message);
        if(message.Msg!=0x84||WindowState!=FormWindowState.Normal)return;
        long value=message.LParam.ToInt64();var point=PointToClient(new Point((short)(value&65535),(short)((value>>16)&65535)));
        const int edge=7;bool left=point.X<edge,right=point.X>=ClientSize.Width-edge,top=point.Y<edge,bottom=point.Y>=ClientSize.Height-edge;
        int hit=top?(left?13:right?14:12):bottom?(left?16:right?17:15):left?10:right?11:0;
        if(hit!=0)message.Result=new IntPtr(hit);
    }
    [DllImport("user32.dll")]static extern bool ReleaseCapture();
    [DllImport("user32.dll")]static extern IntPtr SendMessage(IntPtr window,int message,IntPtr wParam,IntPtr lParam);
    async void Initialize(object sender,EventArgs args) {
        try {
            int dark=1;DwmSetWindowAttribute(Handle,20,ref dark,4);
            var environment=await CoreWebView2Environment.CreateAsync(null,folder);
            await view.EnsureCoreWebView2Async(environment);
            var settings=view.CoreWebView2.Settings;
            settings.AreDevToolsEnabled=false;settings.IsStatusBarEnabled=false;settings.IsZoomControlEnabled=false;
            settings.AreDefaultContextMenusEnabled=false;settings.AreHostObjectsAllowed=false;settings.IsWebMessageEnabled=true;
            settings.IsSwipeNavigationEnabled=false;
            // Keep normal foreground performance; inactive-but-visible windows may trim caches.
            Activated+=delegate {if(view.CoreWebView2!=null)view.CoreWebView2.MemoryUsageTargetLevel=CoreWebView2MemoryUsageTargetLevel.Normal;};
            Deactivate+=delegate {if(view.CoreWebView2!=null)view.CoreWebView2.MemoryUsageTargetLevel=CoreWebView2MemoryUsageTargetLevel.Low;};
            var allowed=new Uri(url);
            view.CoreWebView2.WebMessageReceived+=delegate(object s,CoreWebView2WebMessageReceivedEventArgs e) {
                Uri source;
                if(!Uri.TryCreate(e.Source,UriKind.Absolute,out source)||source.GetLeftPart(UriPartial.Authority)!=allowed.GetLeftPart(UriPartial.Authority))return;
                string command=e.TryGetWebMessageAsString();
                if(command=="view-painted"){Opacity=1;Activate();view.Focus();view.CoreWebView2.ExecuteScriptAsync("window.dispatchEvent(new Event('minelink-window-visible'))");return;}
                if(command=="window-minimize"){WindowState=FormWindowState.Minimized;return;}
                if(command=="window-maximize"){ToggleMaximize();return;}
                if(command=="window-close"){Close();return;}
                if(command=="window-drag"){ReleaseCapture();SendMessage(Handle,0xA1,new IntPtr(2),IntPtr.Zero);return;}
                if(command!="choose-music-folder")return;
                using(var dialog=new FolderBrowserDialog {Description="选择存放音乐的文件夹（包含子文件夹）",ShowNewFolderButton=false}) {
                    if(dialog.ShowDialog(this)==DialogResult.OK) {
                        var serializer=new System.Web.Script.Serialization.JavaScriptSerializer();
                        view.CoreWebView2.PostWebMessageAsJson(serializer.Serialize(new {type="music-folder",path=dialog.SelectedPath}));
                    }
                }
            };
            view.CoreWebView2.NavigationStarting+=delegate(object s,CoreWebView2NavigationStartingEventArgs e) {
                Uri target;if(!Uri.TryCreate(e.Uri,UriKind.Absolute,out target)||target.Scheme!=allowed.Scheme||target.Host!=allowed.Host||target.Port!=allowed.Port)e.Cancel=true;
            };
            view.CoreWebView2.NewWindowRequested+=delegate(object s,CoreWebView2NewWindowRequestedEventArgs e){e.Handled=true;};
            view.CoreWebView2.PermissionRequested+=delegate(object s,CoreWebView2PermissionRequestedEventArgs e){e.State=CoreWebView2PermissionState.Deny;};
            view.NavigationCompleted+=delegate {view.Focus();};
            view.Source=allowed;
        } catch(Exception e) {
            Opacity=1;Controls.Clear();view.Dispose();
            var label=new Label {Dock=DockStyle.Fill,ForeColor=Color.FromArgb(197,220,201),Padding=new Padding(40),Text="界面启动失败。请确认系统已安装 Microsoft Edge WebView2 Runtime。\n\n"+e.Message,AutoSize=false};
            Controls.Add(label);
        }
    }
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr window,int attribute,ref int value,int size);
}
