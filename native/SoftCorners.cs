using System;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;
internal static class SoftCorners {
    public static void Apply(Form form){
        if(!form.IsHandleCreated)return;
        int preference=1,disableFrame=1,noBorder=-2;
        try{DwmSetWindowAttribute(form.Handle,2,ref disableFrame,4);DwmSetWindowAttribute(form.Handle,33,ref preference,4);DwmSetWindowAttribute(form.Handle,34,ref noBorder,4);}catch{}
        var previous=form.Region;
        if(form.WindowState==FormWindowState.Maximized){form.Region=null;if(previous!=null)previous.Dispose();return;}
        uint dpi=96;try{dpi=GetDpiForWindow(form.Handle);}catch{}
        int radius=Math.Min((int)Math.Round(38*Math.Max(96,dpi)/96.0),Math.Min(form.Width,form.Height)/5);
        IntPtr native=CreateRoundRectRgn(0,0,form.Width,form.Height,radius*2,radius*2);
        if(native==IntPtr.Zero)return;
        try{form.Region=Region.FromHrgn(native);}finally{DeleteObject(native);}
        if(previous!=null)previous.Dispose();
    }
    [DllImport("gdi32.dll")]static extern IntPtr CreateRoundRectRgn(int left,int top,int right,int bottom,int width,int height);
    [DllImport("gdi32.dll")]static extern bool DeleteObject(IntPtr handle);
    [DllImport("user32.dll")]static extern uint GetDpiForWindow(IntPtr window);
    [DllImport("dwmapi.dll")]static extern int DwmSetWindowAttribute(IntPtr window,int attribute,ref int value,int size);
}
