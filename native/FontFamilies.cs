using System;
using System.Drawing.Text;
using System.Linq;
using System.Text;
using System.Web.Script.Serialization;
class FontFamilies {
 static void Main(){Console.OutputEncoding=new UTF8Encoding(false);using(var installed=new InstalledFontCollection()){Console.Write(new JavaScriptSerializer().Serialize(installed.Families.Select(f=>f.Name).Distinct(StringComparer.OrdinalIgnoreCase).OrderBy(s=>s,StringComparer.CurrentCultureIgnoreCase).ToArray()));}}
}
