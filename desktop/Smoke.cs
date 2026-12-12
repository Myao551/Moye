// Compiled only by build.ps1 -Smoke. No access to the user's editor profile.
using System;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;

static class Smoke
{
    const string FileName = "中文测试.md";
    const string Original = "# 本地文稿\r\n\r\n- [ ] 保存测试\r\n\r\n![图片](test.png)\r\n";
    public static string Prepare()
    {
        File.WriteAllText(FileName, Original, new UTF8Encoding(true));
        File.WriteAllBytes("test.png", Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="));
        return Path.GetFullPath(FileName);
    }

    static async Task WaitFor(CoreWebView2 web, string condition)
    {
        for (int i = 0; i < 70; i++)
        {
            if (await web.ExecuteScriptAsync("Boolean(" + condition + ")") == "true") return;
            await Task.Delay(100);
        }
        throw new Exception("Failed: " + condition + " / " + await web.ExecuteScriptAsync("document.body.innerText.slice(-600)"));
    }

    static bool reloaded;
    public static async Task<bool> Verify(CoreWebView2 web)
    {
        if (reloaded)
        {
            await WaitFor(web, "document.title.includes('中文测试') && document.querySelector('.preview-task input:checked')");
            await web.ExecuteScriptAsync("document.querySelector('.preview-task input').click()");
            File.WriteAllText("result.txt", "PASS WebView2, UTF-8 BOM, CRLF, relative image, edit, save, conflict, modes, draft recovery");
            return true;
        }
        await WaitFor(web, "document.title.includes('中文测试') && document.querySelector('.preview-task input')");
        await WaitFor(web, "document.querySelector('.preview-image img')?.naturalWidth === 1");
        await web.ExecuteScriptAsync("document.querySelector('.preview-task input').click(); document.querySelector('#saved').click()");
        await WaitFor(web, "document.querySelector('#toast').textContent.includes('已保存')");
        var data = File.ReadAllBytes(FileName);
        if (Encoding.UTF8.GetString(data) != "\ufeff" + Original.Replace("[ ]","[x]"))
            throw new Exception("BOM, CRLF or task update was lost");
        File.WriteAllText(FileName, "外部修改");
        await web.ExecuteScriptAsync("document.querySelector('#saved').click()");
        await WaitFor(web, "document.querySelector('#toast').textContent.includes('原文件已更改')");
        if (File.ReadAllText(FileName) != "外部修改") throw new Exception("File conflict was lost");
        await web.ExecuteScriptAsync("document.querySelector('[data-action=source]').click(); document.querySelector('.modes [data-action=edit]').click(); document.querySelector('[data-action=read]').click()");
        await WaitFor(web, "document.querySelector('article input:checked')");
        await Task.Delay(1500);
        File.WriteAllText("result.txt", "Reloading editor to verify saved draft");
        reloaded = true;
        web.Reload();
        return false;
    }
}
