using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;
using System.Drawing;
using System.Threading;
using System.Runtime.InteropServices;

internal static class Launcher {
    [STAThread]
    static void Main() {
        AppIdentity.Apply();
        try{SetProcessDpiAwarenessContext(new IntPtr(-4));}catch{}
        Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
        var root=AppDomain.CurrentDomain.BaseDirectory;
        try {
            StartService(root);
            for(int attempt=0;attempt<100;attempt++){
                bool found=false;
                foreach(var candidate in Process.GetProcessesByName("MineLink.UI"))using(candidate){
                    try{
                        if(!String.Equals(candidate.MainModule.FileName,Path.Combine(root,@"native\MineLink.UI.exe"),StringComparison.OrdinalIgnoreCase)||candidate.MainWindowHandle==IntPtr.Zero)continue;
                        AllowSetForegroundWindow(candidate.Id);ShowWindow(candidate.MainWindowHandle,9);
                        SetForegroundWindow(candidate.MainWindowHandle);found=true;break;
                    }catch{}
                }
                if(found)break;Application.DoEvents();Thread.Sleep(30);
            }
        } catch(Exception e) {
            MessageBox.Show("播放器暂时无法打开。\n\n"+e.Message,"Earloom",MessageBoxButtons.OK,MessageBoxIcon.Error);
        }
    }
    static bool Ready(){
        bool listening=false;foreach(var endpoint in System.Net.NetworkInformation.IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners())if(endpoint.Port==4318)listening=true;
        if(!listening)return false;
        try {
            var request=(System.Net.HttpWebRequest)System.Net.WebRequest.Create("http://127.0.0.1:4318/api/health");request.Timeout=3000;request.Proxy=null;
            using(var response=request.GetResponse())using(var reader=new StreamReader(response.GetResponseStream())){
                var health=new System.Web.Script.Serialization.JavaScriptSerializer().Deserialize<System.Collections.Generic.Dictionary<string,object>>(reader.ReadToEnd());
                if(!health.ContainsKey("native")||!Convert.ToBoolean(health["native"]))throw new Exception("音乐端口正被其他服务占用，未停止任何程序。");
                return true;
            }
        }catch(System.Net.WebException error){if(error.Status==System.Net.WebExceptionStatus.ConnectFailure)return false;throw;}
    }
    static void StartService(string root){
        using(var gate=new Mutex(false,@"Local\MineLink.Start.4318")){
            if(!gate.WaitOne(30000))throw new Exception("播放器正在启动。");
            try {
                if(!Ready()){
                    string data=Path.Combine(root,"data");Directory.CreateDirectory(data);
                    var start=new ProcessStartInfo(Path.Combine(root,@"runtime\node.exe"),"--no-warnings \""+Path.Combine(root,"server.mjs")+"\""){WorkingDirectory=root,UseShellExecute=false,CreateNoWindow=true,WindowStyle=ProcessWindowStyle.Hidden};
                    start.EnvironmentVariables["PORT"]="4318";start.EnvironmentVariables["MINELINK_DATA"]=data;start.EnvironmentVariables["MINELINK_NATIVE"]="1";start.EnvironmentVariables["MINELINK_START_UI"]="0";
                    using(var service=Process.Start(start)){
                        File.WriteAllText(Path.Combine(data,"service.pid"),service.Id.ToString());
                        var deadline=DateTime.UtcNow.AddSeconds(25);
                        while(!Ready()){if(service.HasExited)throw new Exception("音乐服务启动失败。");if(DateTime.UtcNow>deadline)throw new Exception("音乐服务启动超时。");Thread.Sleep(150);}
                    }
                }
                EventWaitHandle signal=null;
                for(int i=0;i<100;i++){try{signal=EventWaitHandle.OpenExisting(@"Local\MineLink.ShowUI.4318");break;}catch(WaitHandleCannotBeOpenedException){Thread.Sleep(100);}}
                if(signal==null)throw new Exception("播放核心未就绪。");using(signal)signal.Set();
            }finally{gate.ReleaseMutex();}
        }
    }
    [DllImport("user32.dll")]static extern bool AllowSetForegroundWindow(int processId);
    [DllImport("user32.dll")]static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")]static extern bool ShowWindow(IntPtr window,int command);
    [DllImport("user32.dll")]static extern bool SetProcessDpiAwarenessContext(IntPtr context);
}
