using System.Security.Cryptography;
using System.Text.Json;
using ClassIsland.Core.Abstractions.Services;
using ClassIsland.Core.Abstractions.Services.Management;
using ClassIsland.Core.Models.Components;
using ClassIsland.Services;
using ClassIsland.Shared.Helpers;
using ClassIsland.Shared.Models.Management;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace MornheIsland.CiPlugin;

/// <summary>
/// 莫宁岛自定义命令号（官方 CommandTypes 只到 104，自定义从 200 起）。
/// </summary>
public static class MornheIslandCommand
{
    /// <summary>插件分发：下载并安装 .cipx 插件包</summary>
    public const int PluginDeliver = 200;

    /// <summary>
    /// 主页面布局下发：用新布局替换当前的组件配置（Config/ComponentLayouts/*.json）。
    /// </summary>
    /// <remarks>
    /// 官方集控协议只有课表/时间表/科目/默认设置/策略五个源，没有组件布局，
    /// 所以布局只能走莫宁岛自己的命令通道下发。
    /// </remarks>
    public const int LayoutUpdated = 201;
}

/// <summary>插件分发请求负载（JSON）</summary>
public class PluginDeliverRequest
{
    public string Action { get; set; } = "install";
    public string PluginId { get; set; } = "";
    public string Url { get; set; } = "";
    public string Sha256 { get; set; } = "";
    public string Version { get; set; } = "";
}

/// <summary>主页面布局下发请求负载（JSON）</summary>
public class LayoutUpdatedRequest
{
    /// <summary>布局 JSON 的下载地址（服务端 <c>/api/v1/ci/&lt;班级&gt;/layout.json</c>）</summary>
    public string Url { get; set; } = "";

    /// <summary>布局 JSON 的 SHA256（十六进制）</summary>
    public string Sha256 { get; set; } = "";

    /// <summary>布局版本，仅用于日志</summary>
    public int Version { get; set; }

    /// <summary>目标班级 ID，仅用于日志</summary>
    public string ClassId { get; set; } = "";
}

/// <summary>
/// 订阅集控命令通道，处理莫宁岛下发的自定义指令。
/// </summary>
public class CommandListener : IHostedService
{
    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNameCaseInsensitive = true,
    };

    private readonly ILogger<CommandListener> _logger;
    private readonly IManagementService _management;
    private readonly IComponentsService _components;

    public CommandListener(
        ILogger<CommandListener> logger,
        IManagementService management,
        IComponentsService components)
    {
        _logger = logger;
        _management = management;
        _components = components;
    }

    public Task StartAsync(CancellationToken cancellationToken)
    {
        if (_management.Connection is { } conn)
        {
            conn.CommandReceived += OnCommandReceived;
            _logger.LogInformation("[MornheIsland] 已订阅集控命令通道");
        }
        else
        {
            _logger.LogWarning("[MornheIsland] 集控连接不可用，命令监听未启用");
        }
        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken cancellationToken)
    {
        if (_management.Connection is { } conn)
        {
            conn.CommandReceived -= OnCommandReceived;
        }
        return Task.CompletedTask;
    }

    private void OnCommandReceived(object? sender, ClientCommandEventArgs e)
    {
        var type = (int)e.Type;
        var json = e.Payload.ToStringUtf8();

        switch (type)
        {
            case MornheIslandCommand.PluginDeliver:
                _logger.LogInformation("[MornheIsland] 收到插件分发指令：{Json}", json);
                _ = Task.Run(() => HandlePluginDeliverAsync(json));
                break;

            case MornheIslandCommand.LayoutUpdated:
                _logger.LogInformation("[MornheIsland] 收到主页面布局下发指令：{Json}", json);
                _ = Task.Run(() => HandleLayoutUpdatedAsync(json));
                break;
        }
    }

    // ── 200：插件分发 ────────────────────────────────────────────────────────

    private async Task HandlePluginDeliverAsync(string json)
    {
        try
        {
            var req = JsonSerializer.Deserialize<PluginDeliverRequest>(json, JsonOpts);
            if (req is null || string.IsNullOrWhiteSpace(req.Url))
            {
                _logger.LogWarning("[MornheIsland] 插件分发指令缺少下载地址");
                return;
            }

            if (!string.Equals(req.Action, "install", StringComparison.OrdinalIgnoreCase))
            {
                _logger.LogWarning("[MornheIsland] 暂不支持的插件分发动作：{Action}", req.Action);
                return;
            }

            var pkgDir = PluginService.PluginsPkgRootPath;
            Directory.CreateDirectory(pkgDir);
            var fileName = string.IsNullOrWhiteSpace(req.PluginId)
                ? $"mornheisland-{Guid.NewGuid():N}.cipx"
                : $"{req.PluginId}.cipx";
            var target = Path.Combine(pkgDir, fileName);

            var bytes = await DownloadAsync(req.Url);

            if (!VerifySha256(bytes, req.Sha256, "插件包"))
            {
                return;
            }

            await File.WriteAllBytesAsync(target, bytes);
            _logger.LogInformation("[MornheIsland] 插件包已下载到 {Path}", target);

            PluginService.ProcessPluginsInstall();
            _logger.LogInformation("[MornheIsland] 插件安装完成，重启 ClassIsland 后生效");
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "[MornheIsland] 插件分发失败");
        }
    }

    // ── 201：主页面布局下发 ──────────────────────────────────────────────────

    private async Task HandleLayoutUpdatedAsync(string json)
    {
        string? tempPath = null;
        try
        {
            var req = JsonSerializer.Deserialize<LayoutUpdatedRequest>(json, JsonOpts);
            if (req is null || string.IsNullOrWhiteSpace(req.Url))
            {
                _logger.LogWarning("[MornheIsland] 布局下发指令缺少下载地址");
                return;
            }

            var bytes = await DownloadAsync(req.Url);
            if (!VerifySha256(bytes, req.Sha256, "布局"))
            {
                return;
            }

            // 用应用自己的加载器解析：它会按注册表把每个组件的 Settings 反序列化成
            // 插件自己的设置类型；换成裸 JsonSerializer 得到的是一堆 JsonElement，
            // 组件渲染时就会因为拿不到强类型设置而显示空白。
            tempPath = Path.Combine(Path.GetTempPath(), $"mi-layout-{Guid.NewGuid():N}.json");
            await File.WriteAllBytesAsync(tempPath, bytes);

            var profile = ConfigureFileHelper.LoadConfig<ComponentProfile>(tempPath);
            if (profile?.Lines is null)
            {
                _logger.LogError("[MornheIsland] 布局文件解析失败，已保留原布局");
                return;
            }

            var componentCount = profile.Lines.SelectMany(l => l.Children).Count();

            _components.CurrentComponents = profile;
            _components.SaveConfig();

            _logger.LogInformation(
                "[MornheIsland] 主页面布局已应用：v{Version}，{LineCount} 行 / {ComponentCount} 个组件（班级 {ClassId}）",
                req.Version, profile.Lines.Count, componentCount, req.ClassId);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "[MornheIsland] 主页面布局下发失败，已保留原布局");
        }
        finally
        {
            if (tempPath is not null)
            {
                try
                {
                    File.Delete(tempPath);
                }
                catch
                {
                    // 临时文件删不掉不影响功能
                }
            }
        }
    }

    // ── 公共 ────────────────────────────────────────────────────────────────

    private bool VerifySha256(byte[] bytes, string expected, string what)
    {
        if (string.IsNullOrWhiteSpace(expected))
        {
            return true;
        }

        var actual = Convert.ToHexString(SHA256.HashData(bytes));
        if (actual.Equals(expected.Trim(), StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }

        _logger.LogError(
            "[MornheIsland] {What} SHA256 校验失败，已中止（期望 {Expected}，实际 {Actual}）",
            what, expected, actual);
        return false;
    }

    private static async Task<byte[]> DownloadAsync(string url)
    {
        using var http = new HttpClient { Timeout = TimeSpan.FromMinutes(2) };
        return await http.GetByteArrayAsync(url);
    }
}
