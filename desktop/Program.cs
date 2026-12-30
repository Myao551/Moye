using System;
using System.Drawing;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Security.Cryptography;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using System.Collections.Generic;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("墨页 Markdown 编辑器")]
[assembly: AssemblyProduct("墨页")]
[assembly: AssemblyVersion("0.2.0.0")]

static class Program
{
    internal static string Root, Bundle;
    [STAThread]
    static void Main(string[] args)
    {
        try
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
#if SMOKE
            Root = Environment.CurrentDirectory;
            args = new[] { Smoke.Prepare() };
#else
            Root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Moye");
#endif
            Directory.CreateDirectory(Root);
            using (Stream resource = Assembly.GetExecutingAssembly().GetManifestResourceStream("bundle"))
            using (var sha = SHA256.Create())
            {
                string id = BitConverter.ToString(sha.ComputeHash(resource), 0, 10).Replace("-", "");
                Bundle = Path.Combine(Root, "app-" + id);
                using (var unpack = new System.Threading.Mutex(false, @"Local\Moye.Unpack." + id))
                {
                    try { unpack.WaitOne(); } catch (System.Threading.AbandonedMutexException) { }
                    try
                    {
                        var ready = Path.Combine(Bundle, "ready");
                        if (!File.Exists(ready))
                        {
                            resource.Position = 0;
                            using (var zip = new ZipArchive(resource, ZipArchiveMode.Read))
                            foreach (var entry in zip.Entries)
                            {
                                var path = Path.GetFullPath(Path.Combine(Bundle, entry.FullName));
                                if (!path.StartsWith(Bundle + Path.DirectorySeparatorChar)) throw new InvalidDataException();
                                Directory.CreateDirectory(Path.GetDirectoryName(path));
                                if (entry.Name.Length > 0) entry.ExtractToFile(path, true);
                            }
                            File.WriteAllText(ready, id);
                        }
                    }
                    finally { unpack.ReleaseMutex(); }
                }
            }
            AppDomain.CurrentDomain.AssemblyResolve += delegate(object sender, ResolveEventArgs e)
            {
                var name = new AssemblyName(e.Name).Name;
                if (name != "Microsoft.Web.WebView2.Core" && name != "Microsoft.Web.WebView2.WinForms") return null;
                return Assembly.LoadFrom(Path.Combine(Bundle, name + ".dll"));
            };
            Run(args.Length > 0 ? args[0] : null);
        }
        catch (Exception ex) { Fail(ex); }
    }

    [MethodImpl(MethodImplOptions.NoInlining)]
    static void Run(string path) { Application.Run(new EditorWindow(path)); }

    internal static void Fail(Exception ex)
    {
#if SMOKE
        File.WriteAllText("result.txt", ex.ToString());
        Environment.Exit(1);
#else
        MessageBox.Show("启动失败，请确认已安装 Microsoft Edge WebView2 运行时。\n\n" + ex.Message, "墨页", MessageBoxButtons.OK, MessageBoxIcon.Error);
#endif
    }
}

sealed class EditorWindow : Form
{
    const string Page = "https://moye.local/index.html";
    readonly WebView2 browser = new WebView2 { Dock = DockStyle.Fill };
    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 150 * 1024 * 1024 };
    string initial;
    bool allowClose, waiting;

    public EditorWindow(string path)
    {
        initial = path;
        Text = "墨页";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        MinimumSize = new Size(560, 400);
        var screen = Screen.PrimaryScreen.WorkingArea;
        Size = new Size(Math.Min(1360, screen.Width), Math.Min(930, screen.Height));
        WindowState = screen.Width < 1380 || screen.Height < 850 ? FormWindowState.Maximized : FormWindowState.Normal;
        Controls.Add(browser);
#if SMOKE
        ShowInTaskbar = false;
        Opacity = 0;
#endif
    }

    protected override async void OnLoad(EventArgs e)
    {
        base.OnLoad(e);
        try
        {
            CoreWebView2Environment.SetLoaderDllFolderPath(Program.Bundle);
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Program.Root, "profile"));
            await browser.EnsureCoreWebView2Async(env);
            var web = browser.CoreWebView2;
            web.SetVirtualHostNameToFolderMapping("moye.local", Path.Combine(Program.Bundle, "www"), CoreWebView2HostResourceAccessKind.DenyCors);
            web.Settings.AreHostObjectsAllowed = false;
            web.Settings.AreBrowserAcceleratorKeysEnabled = false;
            web.Settings.IsStatusBarEnabled = false;
            web.Settings.IsZoomControlEnabled = false;
            web.NavigationStarting += (s, ev) => { ev.Cancel = ev.Uri != Page; };
            web.NewWindowRequested += (s, ev) => {
                ev.Handled = true;
                Uri uri;
                if (ev.IsUserInitiated && Uri.TryCreate(ev.Uri, UriKind.Absolute, out uri) &&
                    (uri.Scheme == Uri.UriSchemeHttps || uri.Scheme == Uri.UriSchemeHttp))
                    Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true });
            };
            web.DocumentTitleChanged += (s, ev) => { Text = web.DocumentTitle; };
            web.WebMessageReceived += Message;
#if SMOKE
            web.NavigationCompleted += async (s, ev) => {
                try { if (await Smoke.Verify(web)) Close(); }
                catch (Exception ex) { Program.Fail(ex); }
            };
#endif
            web.Navigate(Page);
        }
        catch (Exception ex) { Program.Fail(ex); allowClose = true; Close(); }
    }

    void Message(object sender, CoreWebView2WebMessageReceivedEventArgs ev)
    {
        if (ev.Source != Page) return;
        var request = json.Deserialize<Dictionary<string, string>>(ev.WebMessageAsJson);
        // File dialogs run their own message loop. Leave the WebView callback first.
        BeginInvoke(new Action(() => HandleRequest(request)));
    }

    void HandleRequest(Dictionary<string, string> request)
    {
        Func<string, string> value = key => request.ContainsKey(key) ? request[key] : null;
        string id = value("id");
        string action = value("action");
        object result = null;
        string error = null;
        try
        {
            switch (action)
            {
                case "startup":
                    if (!String.IsNullOrEmpty(initial)) result = Files.Open(this, initial);
                    initial = null;
                    break;
                case "open": result = Files.Open(this, null); break;
                case "save": case "html":
                    result = Files.Save(this, value("name"), value("text"), value("token"), action == "html");
                    break;
                case "image": result = Files.Image(value("token"), value("path")); break;
                case "print": browser.CoreWebView2.ShowPrintUI(CoreWebView2PrintDialogKind.Browser); break;
                case "closed":
                    waiting = false;
                    if (value("safe") == "yes" || MessageBox.Show("草稿尚未保存，仍要退出吗？", "墨页", MessageBoxButtons.YesNo, MessageBoxIcon.Warning) == DialogResult.Yes)
                    {
                        allowClose = true;
                        BeginInvoke(new Action(Close));
                    }
                    return;
            }
        }
        catch (Exception ex) { error = ex.Message; }
        browser.CoreWebView2.PostWebMessageAsJson(json.Serialize(new { id, result, error }));
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (!allowClose && browser.CoreWebView2 != null && !waiting)
        {
            e.Cancel = true;
            waiting = true;
            browser.CoreWebView2.PostWebMessageAsJson("{\"action\":\"closing\"}");
        }
        else if (waiting && !allowClose)
        {
            e.Cancel = MessageBox.Show("仍在保存草稿。强制退出可能丢失更改，确定退出吗？", "墨页", MessageBoxButtons.YesNo) != DialogResult.Yes;
        }
        base.OnFormClosing(e);
    }
}
