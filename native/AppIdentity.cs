using System.Runtime.InteropServices;
[assembly:System.Reflection.AssemblyTitle("Earloom")]
[assembly:System.Reflection.AssemblyProduct("Earloom")]
[assembly:System.Reflection.AssemblyDescription("Earloom")]
internal static class AppIdentity {
 public const string Id="MineLink.Desktop.Player";
 [DllImport("shell32.dll",CharSet=CharSet.Unicode)] static extern int SetCurrentProcessExplicitAppUserModelID(string value);
 public static void Apply(){try{SetCurrentProcessExplicitAppUserModelID(Id);}catch{}}
}
