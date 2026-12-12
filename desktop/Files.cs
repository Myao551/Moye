using System;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Windows.Forms;

static class Files
{
    const string Filter = "Markdown 文稿|*.md;*.markdown;*.mdown|纯文本|*.txt";
    const int Limit = 20 * 1024 * 1024;
    static readonly UTF8Encoding Utf8 = new UTF8Encoding(false, true);
    static readonly byte[] Entropy = Encoding.ASCII.GetBytes("Moye:Markdown:v1");

    static string Digest(byte[] data)
    {
        using (SHA256 sha = SHA256.Create()) return Convert.ToBase64String(sha.ComputeHash(data));
    }

    // Bind writes to the exact file and content last selected by this user.
    static string Token(string path, byte[] data)
    {
        byte[] bytes = Utf8.GetBytes(Digest(data) + "\n" + path);
        return Convert.ToBase64String(ProtectedData.Protect(bytes, Entropy, DataProtectionScope.CurrentUser));
    }

    static string Identity(string path)
    {
        return Digest(Utf8.GetBytes(Path.GetFullPath(path).ToUpperInvariant()));
    }

    static string[] Decode(string token)
    {
        var bytes = ProtectedData.Unprotect(Convert.FromBase64String(token), Entropy, DataProtectionScope.CurrentUser);
        return Utf8.GetString(bytes).Split('\n');
    }

    static void Validate(string path, bool html)
    {
        string ext = Path.GetExtension(path).ToLowerInvariant();
        if (html ? ext != ".html" && ext != ".htm"
                 : ext != ".md" && ext != ".markdown" && ext != ".mdown" && ext != ".txt")
            throw new IOException(html ? "请选择 HTML 文件。" : "请选择 Markdown 或 TXT 文件。");
    }

    public static object Open(Form parent, string path)
    {
        if (String.IsNullOrWhiteSpace(path))
        {
            using (var dlg = new OpenFileDialog { Filter = Filter, RestoreDirectory = true })
            {
                if (dlg.ShowDialog(parent) != DialogResult.OK) return null;
                path = dlg.FileName;
            }
        }
        path = Path.GetFullPath(path);
        Validate(path, false);
        if (new FileInfo(path).Length > Limit) throw new IOException("暂时只支持打开 20 MB 以内的文稿。");
        var bytes = File.ReadAllBytes(path);
        string text;
        try { text = Utf8.GetString(bytes); }
        catch (DecoderFallbackException) { throw new IOException("请先将文件转换为 UTF-8 编码。"); }
        return new { name = Path.GetFileName(path), text, native = Token(path, bytes), diskId = Identity(path) };
    }

    public static object Save(Form parent, string name, string text, string token, bool html)
    {
        string path;
        string expected = null;
        if (html || String.IsNullOrEmpty(token))
        {
            using (var dlg = new SaveFileDialog {
                FileName = Path.GetFileName(name), Filter = html ? "HTML 网页|*.html" : Filter,
                DefaultExt = html ? "html" : "md", RestoreDirectory = true, OverwritePrompt = true
            })
            {
                if (dlg.ShowDialog(parent) != DialogResult.OK) return null;
                path = dlg.FileName;
            }
        }
        else
        {
            string[] fields = Decode(token);
            expected = fields[0];
            path = fields[1];
        }
        Validate(path, html);
        var data = Utf8.GetBytes(text);
        if (!html && data.Length > Limit) throw new IOException("文稿超过 20 MB，请减少嵌入图片。");
        string temp = Path.Combine(Path.GetDirectoryName(path), ".moye-" + Guid.NewGuid().ToString("N") + ".tmp");
        try
        {
            File.WriteAllBytes(temp, data);
            if (expected != null && (!File.Exists(path) || new FileInfo(path).Length > Limit ||
                                     Digest(File.ReadAllBytes(path)) != expected))
                throw new IOException("原文件已更改或移除。为保护原文，请另存为或重新打开。");
            if (File.Exists(path)) File.Replace(temp, path, null);
            else File.Move(temp, path);
        }
        finally { if (File.Exists(temp)) File.Delete(temp); }
        if (html) return true;
        return new { name = Path.GetFileName(path), native = Token(path, data), diskId = Identity(path) };
    }

    public static string Image(string token, string relative)
    {
        if (String.IsNullOrWhiteSpace(relative) || Path.IsPathRooted(relative) || relative.Contains(":")) return null;
        string path = Path.GetDirectoryName(Decode(token)[1]);
        foreach (string part in relative.Split('/', '\\'))
        {
            if (part == "." || part == "") continue;
            if (part == ".." || part != part.TrimEnd(' ', '.')) return null;
            path = Path.Combine(path, part);
            if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0) return null;
        }
        string ext = Path.GetExtension(path).TrimStart('.').ToLowerInvariant();
        if (ext == "jpg") ext = "jpeg";
        if (ext != "png" && ext != "jpeg" && ext != "gif" && ext != "webp" && ext != "avif") return null;
        if (!File.Exists(path) || new FileInfo(path).Length > Limit) return null;
        return "data:image/" + ext + ";base64," + Convert.ToBase64String(File.ReadAllBytes(path));
    }
}
