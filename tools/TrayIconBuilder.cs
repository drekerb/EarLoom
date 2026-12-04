
using System;using System.Drawing;using System.Drawing.Drawing2D;using System.IO;
public static class MineLinkTrayIconBuilder {
 public static void Build(string directory){foreach(string theme in new[]{"light","dark"}){string folder=Path.Combine(directory,theme);Directory.CreateDirectory(folder);foreach(string name in new[]{"home","play","pause","previous","next","volume-up","volume-down","settings","exit"})foreach(int scale in new[]{1,2})using(var bitmap=new Bitmap(16*scale,16*scale)){using(var g=Graphics.FromImage(bitmap)){g.Clear(Color.Transparent);g.SmoothingMode=SmoothingMode.AntiAlias;g.ScaleTransform(scale,scale);Color color=ColorTranslator.FromHtml(theme=="light"?"#526172":"#d7dfe8");using(var p=new Pen(color,1.45f)){p.StartCap=p.EndCap=LineCap.Round;p.LineJoin=LineJoin.Round;using(var brush=new SolidBrush(color)){
 if(name=="home"){g.DrawLines(p,new[]{new PointF(2,7),new PointF(8,2),new PointF(14,7)});g.DrawLines(p,new[]{new PointF(4,6),new PointF(4,14),new PointF(12,14),new PointF(12,6)});g.DrawRectangle(p,6.5f,9,3,5);}
 else if(name=="play")g.FillPolygon(brush,new[]{new PointF(5,3),new PointF(13,8),new PointF(5,13)});
 else if(name=="pause"){g.FillRectangle(brush,4,3,2.5f,10);g.FillRectangle(brush,9.5f,3,2.5f,10);}
 else if(name=="previous"||name=="next"){bool previous=name=="previous";g.FillPolygon(brush,previous?new[]{new PointF(12,3),new PointF(5,8),new PointF(12,13)}:new[]{new PointF(4,3),new PointF(11,8),new PointF(4,13)});g.DrawLine(p,previous?3:13,3,previous?3:13,13);}
 else if(name.StartsWith("volume")){g.DrawPolygon(p,new[]{new PointF(2,6),new PointF(5,6),new PointF(8,3),new PointF(8,13),new PointF(5,10),new PointF(2,10)});g.DrawLine(p,11,8,15,8);if(name=="volume-up")g.DrawLine(p,13,6,13,10);}
 else if(name=="settings"){var points=new PointF[24];for(int i=0;i<24;i++){double a=i*Math.PI/12;float r=i%4==0||i%4==3?5.9f:4.5f;points[i]=new PointF(8+(float)Math.Cos(a)*r,8+(float)Math.Sin(a)*r);}g.DrawPolygon(p,points);g.DrawEllipse(p,5.8f,5.8f,4.4f,4.4f);}
 else if(name=="exit"){g.DrawLines(p,new[]{new PointF(7,3),new PointF(3,3),new PointF(3,13),new PointF(7,13)});g.DrawLine(p,7,8,14,8);g.DrawLines(p,new[]{new PointF(11,5),new PointF(14,8),new PointF(11,11)});}
 }}}bitmap.Save(Path.Combine(folder,name+(scale==2?"@2x":"")+".png"),System.Drawing.Imaging.ImageFormat.Png);}}}
}
class TrayIconBuilderProgram { static void Main(string[] args){ MineLinkTrayIconBuilder.Build(args[0]); } }
