using System;
using System.Runtime.InteropServices;

internal static class WindowPresentation {
    [StructLayout(LayoutKind.Sequential)]
    private struct Rect { public int Left, Top, Right, Bottom; }

    [StructLayout(LayoutKind.Sequential)]
    private struct MonitorInfo {
        public int Size;
        public Rect Monitor, WorkArea;
        public uint Flags;
    }

    [DllImport("user32.dll")]
    private static extern bool SetProcessDpiAwarenessContext(IntPtr context);
    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr window, out uint owner);
    [DllImport("user32.dll")]
    private static extern bool IsZoomed(IntPtr window);
    [DllImport("user32.dll")]
    private static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")]
    private static extern bool ShowWindow(IntPtr window, int command);
    [DllImport("user32.dll")]
    private static extern bool GetWindowRect(IntPtr window, out Rect bounds);
    [DllImport("user32.dll")]
    private static extern IntPtr MonitorFromWindow(IntPtr window, uint flags);
    [DllImport("user32.dll", CharSet = CharSet.Auto)]
    private static extern bool GetMonitorInfo(IntPtr monitor, ref MonitorInfo info);
    [DllImport("user32.dll")]
    private static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr FindWindow(string className, string title);
    [DllImport("user32.dll")]
    private static extern IntPtr GetWindow(IntPtr window, uint command);

    [StructLayout(LayoutKind.Sequential)]
    private struct AccentPolicy { public int State, Flags; public uint Color; public int Animation; }
    [StructLayout(LayoutKind.Sequential)]
    private struct CompositionData { public int Attribute; public IntPtr Data; public int Size; }
    [DllImport("user32.dll")]
    private static extern bool SetWindowCompositionAttribute(IntPtr window, ref CompositionData data);
    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr window,int attribute,ref int value,int size);

    private static bool ApplyGlass(IntPtr window) {
        // Uncoloured blur behind the rounded popup. DWM supplies the desktop content.
        int round=2,backdrop=1;
        DwmSetWindowAttribute(window,38,ref backdrop,4);
        DwmSetWindowAttribute(window,33,ref round,4);
        var policy=new AccentPolicy {State=3};
        var data=new CompositionData {Attribute=19,Size=Marshal.SizeOf(typeof(AccentPolicy))};
        data.Data=Marshal.AllocHGlobal(data.Size);
        try{
            Marshal.StructureToPtr(policy,data.Data,false);
            return SetWindowCompositionAttribute(window,ref data);
        }finally{Marshal.FreeHGlobal(data.Data);}
    }

    private static bool PlaceBehindApps(IntPtr window) {
        IntPtr desktop = FindWindow("Progman", null);
        if (desktop == IntPtr.Zero) return false;
        IntPtr previous = GetWindow(desktop, 3);
        if (previous == window) return true;
        if (previous == IntPtr.Zero) return false;
        return SetWindowPos(window, previous, 0, 0, 0, 0, 0x0213);
    }

    private static bool ApplyBounds(IntPtr window, Rect bounds) {
        const uint keepZOrder = 0x0004, keepActivation = 0x0010, keepOwnerZOrder = 0x0200;
        return SetWindowPos(window, IntPtr.Zero, bounds.Left, bounds.Top,
            bounds.Right - bounds.Left, bounds.Bottom - bounds.Top, keepZOrder | keepActivation | keepOwnerZOrder);
    }

    private static int Main(string[] args) {
        if (args.Length != 3 && args.Length != 8) return 2;
        long handle;
        uint expectedOwner, owner;
        if (!long.TryParse(args[1], out handle) || !uint.TryParse(args[2], out expectedOwner)) return 2;
        var window = new IntPtr(handle);
        if (GetWindowThreadProcessId(window, out owner) == 0 || owner != expectedOwner) return 2;
        if (!SetProcessDpiAwarenessContext(new IntPtr(-4))) return 2;
        if (IsIconic(window)) return 3;

        if (args[0] == "maximize" && args.Length == 3) {
            ShowWindow(window, IsZoomed(window) ? 9 : 3);
            Console.WriteLine(IsZoomed(window) ? "true" : "false");
            return 0;
        }

        if (args[0] == "desktop" && args.Length == 3) return PlaceBehindApps(window) ? 0 : 2;
        if (args[0] == "glass" && args.Length == 3) {
            try{return ApplyGlass(window)?0:2;}catch(EntryPointNotFoundException){return 2;}
        }

        if (args[0] == "enter" && args.Length == 3) {
            var info = new MonitorInfo { Size = Marshal.SizeOf(typeof(MonitorInfo)) };
            if (!GetMonitorInfo(MonitorFromWindow(window, 2), ref info)) return 2;
            var maximized = IsZoomed(window);
            if (maximized) ShowWindow(window, 9);
            Rect original;
            if (!GetWindowRect(window, out original) || !ApplyBounds(window, info.Monitor)) {
                if (maximized) ShowWindow(window, 3);
                return 2;
            }
            Console.WriteLine("[{0},{1},{2},{3},{4}]", original.Left, original.Top, original.Right,
                original.Bottom, maximized ? 1 : 0);
            return 0;
        }

        if (args[0] == "restore" && args.Length == 8) {
            var original = new Rect();
            if (!int.TryParse(args[3], out original.Left) || !int.TryParse(args[4], out original.Top) ||
                !int.TryParse(args[5], out original.Right) || !int.TryParse(args[6], out original.Bottom) ||
                original.Left >= original.Right || original.Top >= original.Bottom) return 2;
            if (!ApplyBounds(window, original)) return 2;
            if (args[7] == "1") ShowWindow(window, 3);
            return 0;
        }
        return 2;
    }
}
