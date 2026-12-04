using System;
using System.Collections.Generic;
using System.IO;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Windows.Media;
using Windows.Storage;
using Windows.Foundation;
using System.Runtime.InteropServices.WindowsRuntime;
using Windows.Storage.Streams;

[ComImport, Guid("DDB0472D-C911-4A1F-86D9-DC3D71A95F5A"), InterfaceType(ComInterfaceType.InterfaceIsIInspectable)]
internal interface IMediaControlsInterop {
    [PreserveSig] int GetForWindow(IntPtr window, ref Guid iid, out IntPtr controls);
}

internal sealed class SystemMediaHost : IDisposable {
    readonly Form window = new Form { Text = "Earloom", ShowInTaskbar = false };
    readonly StreamWriter output = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true };
    readonly JavaScriptSerializer json = new JavaScriptSerializer();
    readonly SystemMediaTransportControls controls;
    string track = "", title = "", artist = "", album = "", artwork = "";
    bool enabled, disposed;
    readonly bool timelineAvailable, seekAvailable, playbackRateAvailable;
    double lastDuration, lastPosition, lastTimelineRevision;
    DateTime lastTimeline = DateTime.MinValue;
    MediaPlaybackStatus lastPlaybackStatus = MediaPlaybackStatus.Closed;
    int artworkVersion;
    DateTime lastMemorySample = DateTime.MinValue;

    [DllImport("combase.dll", CharSet = CharSet.Unicode)]
    static extern int WindowsCreateString(string value, uint length, out IntPtr handle);
    [DllImport("combase.dll")]
    static extern int WindowsDeleteString(IntPtr handle);
    [DllImport("combase.dll")]
    static extern int RoGetActivationFactory(IntPtr name, ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out IMediaControlsInterop factory);

    [STAThread]
    static void Main() {
        AppIdentity.Apply();
        try {
            using (var host = new SystemMediaHost()) {
                new Thread(host.Read) { IsBackground = true }.Start();
                Application.Run();
            }
        }
        catch (Exception error) { Console.Error.WriteLine(error.GetType().Name + ": " + error.Message); }
    }

    SystemMediaHost() {
        const string name = "Windows.Media.SystemMediaTransportControls";
        IntPtr className;
        Marshal.ThrowExceptionForHR(WindowsCreateString(name, (uint)name.Length, out className));
        try {
            var activation = typeof(IMediaControlsInterop).GUID;
            IMediaControlsInterop factory;
            Marshal.ThrowExceptionForHR(RoGetActivationFactory(className, ref activation, out factory));
            var iid = new Guid("99FA3FF4-1742-42A6-902E-087D41F965EC");
            IntPtr result;
            Marshal.ThrowExceptionForHR(factory.GetForWindow(window.Handle, ref iid, out result));
            try { controls = (SystemMediaTransportControls)Marshal.GetObjectForIUnknown(result); }
            finally { Marshal.Release(result); }
        }
        finally { WindowsDeleteString(className); }
        controls.ButtonPressed += OnButton;
        timelineAvailable = Windows.Foundation.Metadata.ApiInformation.IsMethodPresent(name, "UpdateTimelineProperties");
        seekAvailable = Windows.Foundation.Metadata.ApiInformation.IsEventPresent(name, "PlaybackPositionChangeRequested");
        playbackRateAvailable = Windows.Foundation.Metadata.ApiInformation.IsPropertyPresent(name, "PlaybackRate");
        if (seekAvailable) controls.PlaybackPositionChangeRequested += OnSeek;
    }

    void Read() {
        try {
            using (var input = new StreamReader(Console.OpenStandardInput(), Encoding.UTF8)) {
                string line;
                while ((line = input.ReadLine()) != null) {
                    var data = json.Deserialize<Dictionary<string, object>>(line);
                    window.BeginInvoke((Action)(() => Apply(data)));
                }
            }
        }
        catch (IOException) {}
        catch (InvalidOperationException) {}
        finally {
            try { window.BeginInvoke((Action)Application.ExitThread); }
            catch (InvalidOperationException) {}
        }
    }

    void OnButton(SystemMediaTransportControls sender, SystemMediaTransportControlsButtonPressedEventArgs args) {
        switch (args.Button) {
            case SystemMediaTransportControlsButton.Play: Send("play", 0); break;
            case SystemMediaTransportControlsButton.Pause: Send("pause", 0); break;
            case SystemMediaTransportControlsButton.Next: Send("next", 0); break;
            case SystemMediaTransportControlsButton.Previous: Send("previous", 0); break;
        }
    }

    void OnSeek(SystemMediaTransportControls sender, PlaybackPositionChangeRequestedEventArgs args) {
        Send("seek", args.RequestedPlaybackPosition.TotalSeconds);
    }

    void Send(string action, double position) {
        lock (output) {
            if (!disposed && enabled)
                try { output.WriteLine(json.Serialize(new { action, position, trackId = track })); }
                catch (IOException) {}
        }
    }

    static string StringValue(Dictionary<string, object> data, string key) {
        object value;
        return data.TryGetValue(key, out value) ? Convert.ToString(value) : "";
    }

    static double Number(Dictionary<string, object> data, string key) {
        object value;
        return data.TryGetValue(key, out value) ? Convert.ToDouble(value) : 0;
    }

    void Apply(Dictionary<string, object> data) {
        try {
            var id = StringValue(data, "trackId");
            if (string.IsNullOrEmpty(id)) {
                if (!enabled) return;
                enabled = false;
                artworkVersion++;
                controls.PlaybackStatus = lastPlaybackStatus = MediaPlaybackStatus.Closed;
                lastTimeline = DateTime.MinValue;
                controls.IsEnabled = false;
                controls.DisplayUpdater.ClearAll();
                track = artwork = "";
                return;
            }
            var paused = StringValue(data, "paused") == "True";
            var nextTitle = StringValue(data, "title");
            var nextArtist = StringValue(data, "artist");
            var nextAlbum = StringValue(data, "album");
            var newTrack = !enabled || id != track;
            if (newTrack || nextTitle != title || nextArtist != artist || nextAlbum != album) {
                enabled = true;
                track = id;
                title = nextTitle;
                artist = nextArtist;
                album = nextAlbum;
                controls.IsEnabled = true;
                controls.IsPauseEnabled = controls.IsPlayEnabled = true;
                controls.IsNextEnabled = controls.IsPreviousEnabled = true;
                var display = controls.DisplayUpdater;
                display.Type = MediaPlaybackType.Music;
                display.MusicProperties.Title = title;
                display.MusicProperties.Artist = artist;
                display.MusicProperties.AlbumTitle = album;
                display.Thumbnail = null;
                display.Update();
                artwork = "";
                artworkVersion++;

            }
            var image = StringValue(data, "artwork");
            if (artwork != image) {
                artwork = image;
                UpdateArtwork(image);
            }
            var playbackStatus = paused ? MediaPlaybackStatus.Paused : MediaPlaybackStatus.Playing;
            var statusChanged = playbackStatus != lastPlaybackStatus;
            if (newTrack || statusChanged) controls.PlaybackStatus = playbackStatus;
            if (newTrack && playbackRateAvailable) controls.PlaybackRate = 1.0;
            var now = DateTime.UtcNow;
            UpdateTimeline(data, now, newTrack || statusChanged);
            lastPlaybackStatus = playbackStatus;
            if ((now - lastMemorySample).TotalSeconds >= 2) {
                lastMemorySample = now;
                using (var process = Process.GetCurrentProcess())
                    lock (output) output.WriteLine(json.Serialize(new { type = "memory", workingSet = process.WorkingSet64 }));
            }
        }
        catch (COMException) {}
    }

    void UpdateTimeline(Dictionary<string, object> data, DateTime now, bool refresh) {
        if (!timelineAvailable) return;
        var duration = Math.Max(0, Number(data, "duration"));
        var position = Math.Max(0, Math.Min(duration, Number(data, "position")));
        var revision = Number(data, "timelineRevision");
        var age = (now - lastTimeline).TotalSeconds;
        var expected = lastPosition + (lastPlaybackStatus == MediaPlaybackStatus.Playing ? Math.Max(0, age) : 0);
        var jumped = Math.Abs(position - Math.Min(lastDuration, expected)) > .75;
        if (!refresh && lastTimelineRevision == revision && lastDuration == duration && !jumped &&
            (lastPlaybackStatus != MediaPlaybackStatus.Playing || age < 5)) return;

        var end = TimeSpan.FromSeconds(duration);
        controls.UpdateTimelineProperties(new SystemMediaTransportControlsTimelineProperties {
            StartTime = TimeSpan.Zero,
            MinSeekTime = TimeSpan.Zero,
            Position = TimeSpan.FromSeconds(position),
            MaxSeekTime = end,
            EndTime = end
        });
        lastDuration = duration;
        lastPosition = position;
        lastTimeline = now;
        lastTimelineRevision = revision;
    }

    void UpdateArtwork(string file) {
        var version = ++artworkVersion;
        if (!File.Exists(file)) {
            controls.DisplayUpdater.Thumbnail = null;
            controls.DisplayUpdater.Update();
            return;
        }
        var request = StorageFile.GetFileFromPathAsync(file);
        request.Completed = (result, status) => {
            if (status != AsyncStatus.Completed) return;
            try {
                var image = RandomAccessStreamReference.CreateFromFile(result.GetResults());
                window.BeginInvoke((Action)(() => {
                    if (disposed || !enabled || version != artworkVersion) return;
                    controls.DisplayUpdater.Thumbnail = image;
                    controls.DisplayUpdater.Update();
                }));
            }
            catch (InvalidOperationException) {}
            catch (COMException) {}
        };
    }

    public void Dispose() {
        lock (output) { disposed = true; output.Dispose(); }
        controls.ButtonPressed -= OnButton;
        if (seekAvailable) controls.PlaybackPositionChangeRequested -= OnSeek;

        controls.IsEnabled = false;
        window.Dispose();
    }
}
