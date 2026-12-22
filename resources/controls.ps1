# Lists the named controls of the window the user is working in.
#
# Argus starts this once and keeps it running. Each line it reads is a request,
#   <id> <pid to ignore> <window handle, or 0 for the one in front>
# and each line it writes is the answer: the id, a tab, and a JSON array of
#   [name, kind, x, y, width, height]   in physical desktop pixels.
#
# Read-only: it uses the interface Windows provides for screen readers, never
# clicks or types, and writes nothing to disk.

$ErrorActionPreference = 'Stop'
Add-Type -ReferencedAssemblies UIAutomationClient, UIAutomationTypes, WindowsBase -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows;
using System.Windows.Automation;

public static class ArgusControls
{
    delegate bool EnumProc(IntPtr window, IntPtr extra);
    [StructLayout(LayoutKind.Sequential)] struct RECT { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc callback, IntPtr extra);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out RECT rect);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr window, int index);
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr window, int attribute, out int value, int size);

    const int EXSTYLE = -20, TOOLWINDOW = 0x80, NOACTIVATE = 0x08000000, CLOAKED = 14;
    const int MAX_CONTROLS = 600, MAX_NAME = 120;

    static readonly ControlType[] Kinds = {
        ControlType.Button, ControlType.SplitButton, ControlType.Hyperlink, ControlType.MenuItem,
        ControlType.TabItem, ControlType.ListItem, ControlType.TreeItem, ControlType.CheckBox,
        ControlType.RadioButton, ControlType.ComboBox, ControlType.Edit, ControlType.Slider
    };

    // Without this Windows reports scaled-down coordinates on a high-DPI
    // screen, and every click would land short.
    public static void UsePhysicalPixels() {
        try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch (EntryPointNotFoundException) { }
    }

    // The window in front, plus any menu or dropdown it has open: those are
    // separate windows, sitting above their owner and sharing its process.
    static List<IntPtr> Targets(uint ignore) {
        List<KeyValuePair<IntPtr, uint>> popups = new List<KeyValuePair<IntPtr, uint>>();
        List<IntPtr> found = new List<IntPtr>();
        EnumWindows(delegate(IntPtr window, IntPtr extra) {
            uint pid;
            RECT r;
            int cloaked;
            if (!IsWindowVisible(window) || IsIconic(window)) return true;
            GetWindowThreadProcessId(window, out pid);
            if (pid == ignore || !GetWindowRect(window, out r)) return true;
            if (DwmGetWindowAttribute(window, CLOAKED, out cloaked, 4) == 0 && cloaked != 0) return true;
            int width = r.Right - r.Left, height = r.Bottom - r.Top;
            if (width < 20 || height < 20) return true;
            bool popup = (GetWindowLong(window, EXSTYLE) & (TOOLWINDOW | NOACTIVATE)) != 0;
            if (popup || width < 160 || height < 120) {
                popups.Add(new KeyValuePair<IntPtr, uint>(window, pid));
                return true;
            }
            foreach (KeyValuePair<IntPtr, uint> one in popups) if (one.Value == pid) found.Add(one.Key);
            found.Add(window);
            return false;
        }, IntPtr.Zero);
        return found;
    }

    public static string Read(uint ignore, long handle) {
        List<IntPtr> windows = handle != 0 ? new List<IntPtr> { new IntPtr(handle) } : Targets(ignore);
        Condition[] kinds = new Condition[Kinds.Length];
        for (int i = 0; i < Kinds.Length; i++)
            kinds[i] = new PropertyCondition(AutomationElement.ControlTypeProperty, Kinds[i]);
        Condition wanted = new AndCondition(
            new OrCondition(kinds),
            new PropertyCondition(AutomationElement.IsOffscreenProperty, false));

        CacheRequest cache = new CacheRequest();
        cache.AutomationElementMode = AutomationElementMode.None;
        cache.Add(AutomationElement.NameProperty);
        cache.Add(AutomationElement.ControlTypeProperty);
        cache.Add(AutomationElement.BoundingRectangleProperty);

        StringBuilder json = new StringBuilder("[");
        int count = 0;
        foreach (IntPtr window in windows) {
            try {
                AutomationElement root = AutomationElement.FromHandle(window);
                AutomationElementCollection all;
                using (cache.Activate()) all = root.FindAll(TreeScope.Descendants, wanted);
                foreach (AutomationElement one in all) {
                    if (count >= MAX_CONTROLS) break;
                    string name = one.Cached.Name;
                    Rect r = one.Cached.BoundingRectangle;
                    if (String.IsNullOrWhiteSpace(name) || r.IsEmpty || r.Width < 3 || r.Height < 3) continue;
                    if (count++ > 0) json.Append(',');
                    json.Append('[');
                    Quote(json, name.Length > MAX_NAME ? name.Substring(0, MAX_NAME) : name);
                    json.Append(",\"").Append(one.Cached.ControlType.ProgrammaticName.Replace("ControlType.", "")).Append('"');
                    foreach (double value in new double[] { r.X, r.Y, r.Width, r.Height })
                        json.Append(',').Append(((int)Math.Round(value)).ToString(CultureInfo.InvariantCulture));
                    json.Append(']');
                }
            }
            catch (ElementNotAvailableException) { }
            catch (COMException) { }
            catch (InvalidOperationException) { }
        }
        return json.Append(']').ToString();
    }

    // Everything outside plain ASCII is escaped, so the console's code page
    // cannot garble a Tamil or Japanese button name on its way out.
    static void Quote(StringBuilder json, string text) {
        json.Append('"');
        foreach (char c in text) {
            if (c == '"' || c == '\\') json.Append('\\').Append(c);
            else if (c < ' ' || c > '~') json.Append("\\u").Append(((int)c).ToString("x4"));
            else json.Append(c);
        }
        json.Append('"');
    }
}
'@

[ArgusControls]::UsePhysicalPixels()
[Console]::Out.WriteLine('ready')
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $part = $line.Trim().Split(' ')
  if ($part.Length -lt 3) { continue }
  try { $answer = [ArgusControls]::Read([uint32]$part[1], [int64]$part[2]) } catch { $answer = '[]' }
  [Console]::Out.WriteLine($part[0] + "`t" + $answer)
}
