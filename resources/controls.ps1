# Lists the named controls of the window the user is working in.
#
# Argus starts this once and keeps it running. Each line it reads is a request,
#   <id> <pid to ignore> <window handle, or 0 for the one in front>
# and each line it writes is the answer: the id, a tab, and a JSON array of
#   [name, kind, x, y, width, height]   in physical desktop pixels.
#
# With "look" as a fourth word the answer is an object instead, for a lesson:
# the window's title and program, its controls and the taskbar's, which one has
# the keyboard, and where the text cursor is.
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
using System.Windows.Automation.Text;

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

    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string cls, string title);
    const int MAX_TASKBAR = 40;

    static readonly ControlType[] Writable = { ControlType.Edit, ControlType.ComboBox, ControlType.Document };

    public static string Look(uint ignore) {
        List<IntPtr> windows = Targets(ignore);
        // The Start menu and Search are not in the ordinary list of windows.
        IntPtr front = GetForegroundWindow();
        uint pid;
        GetWindowThreadProcessId(front, out pid);
        if (front != IntPtr.Zero && pid != ignore && pid != 0 && !windows.Contains(front)) windows.Insert(0, front);

        StringBuilder json = new StringBuilder("{\"title\":");
        string title = "", program = "";
        try {
            IntPtr main = windows.Count > 0 ? windows[windows.Count - 1] : IntPtr.Zero;
            if (windows.Contains(front)) main = front;
            if (main != IntPtr.Zero) {
                title = AutomationElement.FromHandle(main).Current.Name ?? "";
                GetWindowThreadProcessId(main, out pid);
                program = System.Diagnostics.Process.GetProcessById((int)pid).ProcessName;
            }
        } catch (Exception) { }
        Quote(json, Short(title));
        json.Append(",\"app\":");
        Quote(json, Short(program));

        json.Append(",\"controls\":[");
        int count = 0;
        foreach (IntPtr window in windows) List(json, window, MAX_CONTROLS, false, ref count);
        IntPtr bar = FindWindow("Shell_TrayWnd", null);
        int most = count + MAX_TASKBAR;
        if (bar != IntPtr.Zero && !windows.Contains(bar)) List(json, bar, most, true, ref count);
        json.Append("]");

        try {
            AutomationElement focus = AutomationElement.FocusedElement;
            if (focus != null && focus.Current.ProcessId != ignore) {
                Rect r = focus.Current.BoundingRectangle;
                if (!r.IsEmpty && r.Width > 2 && r.Height > 2) {
                    json.Append(",\"focus\":");
                    One(json, focus.Current.Name, focus.Current.ControlType, r);
                    json.Append(']');
                    Rect caret = Caret(focus);
                    if (!caret.IsEmpty) {
                        json.Append(",\"caret\":[");
                        json.Append(Whole(caret.X)).Append(',').Append(Whole(caret.Y)).Append(',');
                        json.Append(Whole(Math.Max(1, caret.Width))).Append(',').Append(Whole(caret.Height)).Append(']');
                    }
                }
            }
        } catch (Exception) { }
        return json.Append('}').ToString();
    }

    // Where the next typed letter will go. A cursor has no width of its own, so
    // this measures the character it is in front of, or failing that the one
    // before it. Reads positions only, never the text.
    static Rect Caret(AutomationElement focus) {
        object found;
        if (!focus.TryGetCurrentPattern(TextPattern.Pattern, out found)) return Rect.Empty;
        TextPatternRange[] picked = ((TextPattern)found).GetSelection();
        if (picked.Length == 0) return Rect.Empty;
        TextPatternRange at = picked[picked.Length - 1].Clone();
        at.ExpandToEnclosingUnit(TextUnit.Character);
        Rect[] boxes = at.GetBoundingRectangles();
        if (boxes.Length > 0 && boxes[0].Height > 2) return boxes[0];
        at = picked[picked.Length - 1].Clone();
        if (at.MoveEndpointByUnit(TextPatternRangeEndpoint.Start, TextUnit.Character, -1) == 0) return Rect.Empty;
        boxes = at.GetBoundingRectangles();
        if (boxes.Length == 0 || boxes[boxes.Length - 1].Height <= 2) return Rect.Empty;
        Rect last = boxes[boxes.Length - 1];
        return new Rect(last.Right, last.Y, 1, last.Height);
    }

    static void List(StringBuilder json, IntPtr window, int most, bool taskbar, ref int count) {
        List<Condition> kinds = new List<Condition>();
        foreach (ControlType kind in Kinds) kinds.Add(new PropertyCondition(AutomationElement.ControlTypeProperty, kind));
        kinds.Add(new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Document));
        Condition wanted = new AndCondition(
            new OrCondition(kinds.ToArray()),
            new PropertyCondition(AutomationElement.IsOffscreenProperty, false));
        CacheRequest cache = new CacheRequest();
        cache.AutomationElementMode = AutomationElementMode.None;
        cache.Add(AutomationElement.NameProperty);
        cache.Add(AutomationElement.ControlTypeProperty);
        cache.Add(AutomationElement.BoundingRectangleProperty);
        try {
            AutomationElement root = AutomationElement.FromHandle(window);
            AutomationElementCollection all;
            using (cache.Activate()) all = root.FindAll(TreeScope.Descendants, wanted);
            foreach (AutomationElement one in all) {
                if (count >= most) return;
                Rect r = one.Cached.BoundingRectangle;
                if (r.IsEmpty || r.Width < 3 || r.Height < 3) continue;
                // A box to type in matters even when nobody gave it a name.
                if (String.IsNullOrWhiteSpace(one.Cached.Name) && Array.IndexOf(Writable, one.Cached.ControlType) < 0) continue;
                if (count++ > 0) json.Append(',');
                One(json, one.Cached.Name, one.Cached.ControlType, r);
                json.Append(taskbar ? ",1]" : ",0]");
            }
        }
        catch (ElementNotAvailableException) { }
        catch (COMException) { }
        catch (InvalidOperationException) { }
        catch (ArgumentException) { }
    }

    // Left open, so the caller can add to it.
    static void One(StringBuilder json, string name, ControlType kind, Rect r) {
        json.Append('[');
        Quote(json, Short(name));
        json.Append(",\"").Append(kind.ProgrammaticName.Replace("ControlType.", "")).Append('"');
        foreach (double value in new double[] { r.X, r.Y, r.Width, r.Height }) json.Append(',').Append(Whole(value));
    }

    static string Whole(double value) {
        return ((int)Math.Round(value)).ToString(CultureInfo.InvariantCulture);
    }

    static string Short(string text) {
        if (text == null) return "";
        return text.Length > MAX_NAME ? text.Substring(0, MAX_NAME) : text;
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
  $look = $part.Length -gt 3 -and $part[3] -eq 'look'
  try {
    $answer = if ($look) { [ArgusControls]::Look([uint32]$part[1]) } else { [ArgusControls]::Read([uint32]$part[1], [int64]$part[2]) }
  } catch { $answer = if ($look) { '{}' } else { '[]' } }
  [Console]::Out.WriteLine($part[0] + "`t" + $answer)
}
