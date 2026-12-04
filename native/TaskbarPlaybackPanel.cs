using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;
using System.Windows.Forms;

internal sealed class PlaybackSeekBar : Control {
 int current;
 public int Minimum=0,Maximum=1000;
 public Color Accent=Color.FromArgb(174,222,205);
 public int Value {get{return current;}set{current=Math.Max(Minimum,Math.Min(Maximum,value));Invalidate();}}
 public PlaybackSeekBar(){SetStyle(ControlStyles.UserPaint|ControlStyles.AllPaintingInWmPaint|ControlStyles.OptimizedDoubleBuffer|ControlStyles.Selectable|ControlStyles.SupportsTransparentBackColor,true);TabStop=true;Cursor=Cursors.Hand;AccessibleRole=AccessibleRole.Slider;}
 protected override void OnPaint(PaintEventArgs e){base.OnPaint(e);var g=e.Graphics;g.SmoothingMode=SmoothingMode.AntiAlias;float x=7+(Width-14)*(Value-Minimum)/(float)Math.Max(1,Maximum-Minimum),y=Height/2f;using(var track=new Pen(Color.FromArgb(65,72,75),4)){track.StartCap=track.EndCap=LineCap.Round;g.DrawLine(track,7,y,Width-7,y);}using(var fill=new Pen(Enabled?Accent:Color.Gray,4)){fill.StartCap=fill.EndCap=LineCap.Round;g.DrawLine(fill,7,y,Math.Max(7,x),y);}using(var thumb=new SolidBrush(Enabled?Accent:Color.Gray))g.FillEllipse(thumb,x-5,y-5,10,10);if(Focused)using(var ring=new Pen(Accent,1))g.DrawEllipse(ring,x-8,y-8,16,16);}
 void SetFromMouse(int x){Value=Minimum+(int)Math.Round(Math.Max(0,Math.Min(1,(x-7)/(double)Math.Max(1,Width-14)))*(Maximum-Minimum));}
 protected override void OnMouseDown(MouseEventArgs e){if(e.Button==MouseButtons.Left&&Enabled){Focus();Capture=true;SetFromMouse(e.X);}base.OnMouseDown(e);}
 protected override void OnMouseMove(MouseEventArgs e){if(Capture&&Enabled)SetFromMouse(e.X);base.OnMouseMove(e);}
 protected override void OnMouseUp(MouseEventArgs e){if(e.Button==MouseButtons.Left&&Capture){SetFromMouse(e.X);Capture=false;}base.OnMouseUp(e);}
 protected override bool IsInputKey(Keys key){return key==Keys.Left||key==Keys.Right||key==Keys.Home||key==Keys.End||key==Keys.PageUp||key==Keys.PageDown||base.IsInputKey(key);}
 protected override void OnKeyDown(KeyEventArgs e){if(e.KeyCode==Keys.Left||e.KeyCode==Keys.Right)Value+=e.KeyCode==Keys.Left?-10:10;else if(e.KeyCode==Keys.Home)Value=Minimum;else if(e.KeyCode==Keys.End)Value=Maximum;else if(e.KeyCode==Keys.PageUp||e.KeyCode==Keys.PageDown)Value+=e.KeyCode==Keys.PageUp?100:-100;else{base.OnKeyDown(e);return;}e.Handled=true;base.OnKeyDown(e);}
}

internal sealed class PlaybackIconButton : Button {
 readonly string kind;
 public PlaybackIconButton(string value){kind=value;}
 protected override void OnPaint(PaintEventArgs e){var g=e.Graphics;g.SmoothingMode=SmoothingMode.AntiAlias;g.Clear(BackColor);
  if(Width>8&&Height>8){
   var face=new Rectangle(1,1,Width-3,Height-3);
   using(var shine=new LinearGradientBrush(face,ControlPaint.Light(BackColor,.26f),ControlPaint.Dark(BackColor,.05f),90f))
    g.FillEllipse(shine,face);
   using(var edge=new Pen(Color.FromArgb(125,Color.White)))g.DrawEllipse(edge,face);
  }
  float x=Width/2f,y=Height/2f;using(var brush=new SolidBrush(ForeColor))using(var pen=new Pen(ForeColor,2.5f)){
 if(kind=="toggle"&&Text=="暂停"){g.FillRectangle(brush,x-6,y-9,4,18);g.FillRectangle(brush,x+2,y-9,4,18);}
 else if(kind=="toggle"){g.FillPolygon(brush,new[]{new PointF(x-5,y-10),new PointF(x+9,y),new PointF(x-5,y+10)});}
 else {bool back=kind=="previous";float d=back?1:-1;g.FillPolygon(brush,new[]{new PointF(x+6*d,y-8),new PointF(x-5*d,y),new PointF(x+6*d,y+8)});g.DrawLine(pen,x-8*d,y-8,x-8*d,y+8);}
 if(Focused)using(var ring=new Pen(ForeColor,1))g.DrawEllipse(ring,3,3,Width-7,Height-7);
 }}
}

// Native, on-demand playback controls; no browser or persistent rendering resources.
internal sealed class TaskbarPlaybackPanel : Form {
 readonly Label song=new Label(),artist=new Label(),clock=new Label(),total=new Label();
 readonly PictureBox art=new PictureBox();
 readonly PlaybackSeekBar seek=new PlaybackSeekBar();
 readonly Button toggle=new PlaybackIconButton("toggle");
 readonly Timer refresh=new Timer();
 readonly Action<string,double> dispatch;
 readonly Label source=new Label();
 bool hoverActivation,disposed,clearGlass;
 Color accent=Color.FromArgb(242,224,166);
 bool updating,dragging,paused=true;
 double position,duration;
 DateTime received=DateTime.UtcNow;
 public TaskbarPlaybackPanel(Action<string,double> action,Action settings) {
  dispatch=action;Text="播放控制";ShowInTaskbar=false;FormBorderStyle=FormBorderStyle.None;
  StartPosition=FormStartPosition.Manual;ClientSize=new Size(500,184);TopMost=true;DoubleBuffered=true;
  BackColor=Color.FromArgb(40,33,22);ForeColor=Color.FromArgb(242,224,166);Font=new Font("Microsoft YaHei UI",9);
  art.SetBounds(18,24,70,70);art.SizeMode=PictureBoxSizeMode.Zoom;using(var clip=Round(art.ClientRectangle,10))art.Region=new Region(clip);Controls.Add(art);
  song.SetBounds(102,22,227,29);song.Font=new Font(Font.FontFamily,11,FontStyle.Bold);song.UseCompatibleTextRendering=true;song.AutoEllipsis=true;Controls.Add(song);
  artist.SetBounds(102,53,216,20);artist.AutoEllipsis=true;Controls.Add(artist);
  source.Text="Earloom";source.SetBounds(102,78,213,20);Controls.Add(source);
  var close=AddButton("×",464,8,28,()=>Close());close.Size=new Size(28,28);close.AccessibleName="关闭播放控制";close.BackColor=BackColor;
  seek.SetBounds(18,119,464,24);seek.Minimum=0;seek.Maximum=1000;seek.AccessibleName="播放进度";
  seek.MouseDown+=(s,e)=>dragging=true;
  seek.MouseUp+=(s,e)=>{dragging=false;Seek();};
  seek.KeyUp+=(s,e)=>{if(e.KeyCode==Keys.Left||e.KeyCode==Keys.Right||e.KeyCode==Keys.Home||e.KeyCode==Keys.End||e.KeyCode==Keys.PageUp||e.KeyCode==Keys.PageDown)Seek();};
  Controls.Add(seek);clock.SetBounds(24,149,150,24);clock.ForeColor=artist.ForeColor;Controls.Add(clock);total.SetBounds(354,149,122,24);total.TextAlign=ContentAlignment.TopRight;total.ForeColor=artist.ForeColor;Controls.Add(total);
  AddIcon("previous","上一首",338,57,36,()=>dispatch("previous",0));
  toggle.SetBounds(384,48,54,54);toggle.Text="播放";StyleButton(toggle);using(var shape=Round(new Rectangle(0,0,toggle.Width,toggle.Height),27))toggle.Region=new Region(shape);toggle.Click+=(s,e)=>dispatch("toggle",0);Controls.Add(toggle);
  AddIcon("next","下一首",448,57,36,()=>dispatch("next",0));
  AddButton("设置",396,6,62,()=>{Close();settings();});
  foreach(Control header in new Control[]{art,song,artist,source})header.MouseDown+=(s,e)=>{if(e.Button==MouseButtons.Left){ReleaseCapture();SendMessage(Handle,0xA1,new IntPtr(2),IntPtr.Zero);}};
  Deactivate+=(s,e)=>{if(!hoverActivation)Close();};KeyPreview=true;KeyDown+=(s,e)=>{if(e.KeyCode==Keys.Escape)Close();else if(e.KeyCode==Keys.Space){e.SuppressKeyPress=true;dispatch("toggle",0);}};
  foreach(Control control in new Control[]{song,artist,clock,total,source,seek})control.BackColor=Color.Transparent;
  ApplyAppearance(accent);refresh.Interval=250;refresh.Tick+=(s,e)=>RenderProgress();refresh.Start();
 }
 public void ShowPanel(bool hovering){hoverActivation=hovering;Show();if(!hovering)Activate();}
 protected override bool ShowWithoutActivation{get{return hoverActivation;}}
 static GraphicsPath Round(Rectangle bounds,int radius){var p=new GraphicsPath();int d=radius*2;p.AddArc(bounds.Left,bounds.Top,d,d,180,90);p.AddArc(bounds.Right-d,bounds.Top,d,d,270,90);p.AddArc(bounds.Right-d,bounds.Bottom-d,d,d,0,90);p.AddArc(bounds.Left,bounds.Bottom-d,d,d,90,90);p.CloseFigure();return p;}
 protected override void OnSizeChanged(EventArgs e){base.OnSizeChanged(e);if(Width<40||Height<40)return;using(var p=Round(new Rectangle(0,0,Width,Height),18)){var old=Region;Region=new Region(p);if(old!=null)old.Dispose();}}
 protected override void OnPaint(PaintEventArgs e){base.OnPaint(e);e.Graphics.SmoothingMode=SmoothingMode.AntiAlias;using(var p=Round(new Rectangle(1,1,Width-3,Height-3),17))using(var pen=new Pen(Mix(BackColor,ForeColor,.40f)))e.Graphics.DrawPath(pen,p);using(var inner=Round(new Rectangle(3,3,Width-7,Height-7),15))using(var edge=new Pen(Color.FromArgb(64,Color.White)))e.Graphics.DrawPath(edge,inner);}
 void StyleButton(Button b){b.FlatStyle=FlatStyle.Flat;b.FlatAppearance.BorderSize=0;b.FlatAppearance.MouseOverBackColor=Color.FromArgb(72,61,40);b.FlatAppearance.MouseDownBackColor=Color.FromArgb(91,77,50);b.BackColor=Color.FromArgb(53,44,29);b.ForeColor=ForeColor;b.Cursor=Cursors.Hand;b.UseVisualStyleBackColor=false;
 b.Paint+=(s,e)=>{
  if(b.Width<8||b.Height<8)return;
  e.Graphics.SmoothingMode=SmoothingMode.AntiAlias;
  using(var rim=Round(new Rectangle(1,1,b.Width-3,b.Height-3),Math.Min(14,(b.Height-4)/2)))
  using(var stroke=new Pen(Color.FromArgb(100,Color.White)))e.Graphics.DrawPath(stroke,rim);
 };
 b.Resize+=(s,e)=>{using(var p=Round(new Rectangle(0,0,b.Width,b.Height),Math.Min(14,b.Height/2))){var old=b.Region;b.Region=new Region(p);if(old!=null)old.Dispose();}};}
 Button AddIcon(string kind,string label,int x,int y,int size,Action action){var b=new PlaybackIconButton(kind){Text=label,AccessibleName=label};StyleButton(b);b.BackColor=BackColor;b.SetBounds(x,y,size,size);b.Click+=(s,e)=>action();Controls.Add(b);return b;}
 Button AddButton(string text,int x,int y,int width,Action action){var b=new Button{Text=text};StyleButton(b);b.SetBounds(x,y,width,34);b.Click+=(s,e)=>action();Controls.Add(b);return b;}
 public void ApplyAppearance(Color value){ApplyAppearance(value,BackColor);}
 static Color Mix(Color a,Color b,float blend){
  return Color.FromArgb((int)(a.R+(b.R-a.R)*blend),(int)(a.G+(b.G-a.G)*blend),(int)(a.B+(b.B-a.B)*blend));
 }
 protected override void OnPaintBackground(PaintEventArgs e){
  if(ClientRectangle.IsEmpty){base.OnPaintBackground(e);return;}
  Color light=Mix(BackColor,Color.White,clearGlass ? .34f:.24f);
  Color shade=Mix(BackColor,Color.Black,clearGlass ? .19f:.14f);
  using(var glaze=new LinearGradientBrush(ClientRectangle,light,shade,108f))e.Graphics.FillRectangle(glaze,ClientRectangle);
  using(var rim=new Pen(Color.FromArgb(clearGlass?160:116,Color.White)))
   e.Graphics.DrawLine(rim,18,2,Width-19,2);
 }
 public void ApplyAppearance(Color value,Color background,bool appleGlass=false){
  if(BackColor==background&&seek.Accent==value&&clearGlass==appleGlass)return;
  clearGlass=appleGlass;
  if(Math.Abs(value.GetBrightness()-background.GetBrightness())<.34f)value=background.GetBrightness()>.56f?Mix(value,Color.Black,.65f):Mix(value,Color.White,.7f);
  BackColor=background;ForeColor=value;accent=value;
  song.ForeColor=value;artist.ForeColor=clock.ForeColor=total.ForeColor=Mix(background,value,.74f);
  source.ForeColor=Mix(background,value,.62f);
  foreach(Control control in Controls){
   var button=control as Button;
   if(button==null||button==toggle)continue;
   button.BackColor=button is PlaybackIconButton?background:Mix(background,value,.09f);
   button.ForeColor=value;
   button.FlatAppearance.MouseOverBackColor=Mix(background,value,.2f);
   button.FlatAppearance.MouseDownBackColor=Mix(background,value,.3f);
  }
  seek.Accent=value;seek.Invalidate();
  toggle.BackColor=value;toggle.ForeColor=value.GetBrightness()>.45?Color.FromArgb(20,29,27):Color.White;
  toggle.FlatAppearance.MouseOverBackColor=ControlPaint.Light(value);
  Invalidate();
 }
 public void UpdatePlayback(string title,string name,Image cover,double time,double length,bool isPaused){
  song.Text=title;artist.Text=name;position=time;duration=length;paused=isPaused;received=DateTime.UtcNow;toggle.Text=paused?"播放":"暂停";
  if(art.Tag!=cover){var previous=art.Image;art.Image=cover==null?null:new Bitmap(cover);art.Tag=cover;if(previous!=null)previous.Dispose();}
  seek.Enabled=duration>0;RenderProgress();
 }
 void RenderProgress(){double current=Math.Min(duration,position+(paused?0:(DateTime.UtcNow-received).TotalSeconds));clock.Text=FormatTime(current);total.Text=FormatTime(duration);if(dragging)return;updating=true;seek.Value=duration>0?(int)Math.Max(0,Math.Min(1000,current/duration*1000)):0;updating=false;}
 void Seek(){if(updating||duration<=0)return;position=seek.Value/1000.0*duration;received=DateTime.UtcNow;dispatch("seek",position);RenderProgress();}
 static string FormatTime(double time){int seconds=(int)Math.Max(0,time);return (seconds/60)+":"+(seconds%60).ToString("00");}
 protected override void Dispose(bool disposing){if(disposing&&!disposed){disposed=true;refresh.Stop();refresh.Dispose();if(art.Image!=null){art.Image.Dispose();art.Image=null;}song.Font.Dispose();Font.Dispose();}base.Dispose(disposing);}
 [DllImport("user32.dll")]static extern bool ReleaseCapture();
 [DllImport("user32.dll")]static extern IntPtr SendMessage(IntPtr h,int m,IntPtr w,IntPtr l);
}
