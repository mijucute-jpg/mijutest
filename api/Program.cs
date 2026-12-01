using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.Extensions.FileProviders;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddSingleton<SpExecutor>();
builder.Services
    .AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
    .AddCookie(o =>
    {
        o.Cookie.Name = "cafe_auth";
        o.Cookie.HttpOnly = true;
        o.Cookie.SameSite = SameSiteMode.Lax;
        // HTTPS 로 운영할 때만 Auth:CookieSecure=true
        o.Cookie.SecurePolicy = builder.Configuration.GetValue<bool>("Auth:CookieSecure")
            ? CookieSecurePolicy.Always
            : CookieSecurePolicy.SameAsRequest;
        o.ExpireTimeSpan = TimeSpan.FromHours(12);
        o.SlidingExpiration = true;
        o.Events.OnRedirectToLogin = c => { c.Response.StatusCode = 401; return Task.CompletedTask; };
        o.Events.OnRedirectToAccessDenied = c => { c.Response.StatusCode = 403; return Task.CompletedTask; };
    });
builder.Services.AddAuthorization();

var app = builder.Build();

// 오류를 JSON 으로 돌려준다
app.Use(async (ctx, next) =>
{
    try { await next(); }
    catch (SpException e) when (!ctx.Response.HasStarted)
    {
        ctx.Response.StatusCode = e.Status;
        await ctx.Response.WriteAsJsonAsync(new { message = e.Message });
    }
    catch (Exception e) when (!ctx.Response.HasStarted)
    {
        app.Logger.LogError(e, "처리 중 오류");
        ctx.Response.StatusCode = 500;
        await ctx.Response.WriteAsJsonAsync(new { message = "서버 오류가 발생했습니다." });
    }
});

// 화면 파일(HTML/CSS/JS)을 별도 폴더에서 서비스한다. 수정하면 바로 반영되도록 캐시하지 않는다.
var staticDir = app.Configuration["Static:Dir"];
if (!string.IsNullOrWhiteSpace(staticDir) && Directory.Exists(staticDir))
{
    var fp = new PhysicalFileProvider(staticDir);
    app.UseDefaultFiles(new DefaultFilesOptions { FileProvider = fp });
    app.UseStaticFiles(new StaticFileOptions
    {
        FileProvider = fp,
        OnPrepareResponse = c => c.Context.Response.Headers.CacheControl = "no-cache"
    });
}

app.UseAuthentication();
app.UseAuthorization();

var api = app.MapGroup("/api");

// 서버와 DB 연결 확인용 (설정 점검할 때 http://서버/api/health)
api.MapGet("/health", async Task<IResult> (SpExecutor sp, CancellationToken ct) =>
{
    var ok = await sp.PingAsync(ct);
    return Results.Json(new { ok }, statusCode: ok ? 200 : 503);
});

api.MapGet("/me", IResult (HttpContext ctx) =>
{
    if (ctx.User.Identity?.IsAuthenticated == true)
    {
        return Results.Json(new
        {
            user = new
            {
                id = ctx.User.FindFirstValue(ClaimTypes.NameIdentifier),
                name = ctx.User.FindFirstValue(ClaimTypes.Name)
            }
        });
    }
    return Results.Json(new { user = (object?)null });
});

// 로그인: 기존 로그인 프로시저(Auth:LoginProc)를 호출한다.
// 파라미터 이름은 Auth:IdParam / Auth:PwParam, 고정값은 Auth:Extra 로 설정한다.
// 결과 1행의 err_yn 이 0 이면 성공이고 u_id, u_name 컬럼으로 로그인 정보를 만든다.
api.MapPost("/login", async Task<IResult> (LoginReq req, HttpContext ctx, SpExecutor sp, IConfiguration cfg, ILogger<SpExecutor> log, CancellationToken ct) =>
{
    var id = req.Id?.Trim() ?? "";
    var pw = req.Pw ?? "";
    if (id.Length == 0 || pw.Length == 0)
        return Results.Json(new { message = "사번과 비밀번호를 입력하세요." }, statusCode: 400);

    var key = id + "|" + ctx.Connection.RemoteIpAddress;
    if (LoginGuard.IsLocked(key))
        return Results.Json(new { message = "로그인 시도가 너무 많습니다. 5분 뒤에 다시 시도하세요." }, statusCode: 429);

    var proc = cfg["Auth:LoginProc"] ?? "WEB401101AP_A10";
    var args = new Dictionary<string, string?>
    {
        [cfg["Auth:IdParam"] ?? "v_id"] = id,
        [cfg["Auth:PwParam"] ?? "v_pw"] = pw
    };
    foreach (var kv in cfg.GetSection("Auth:Extra").GetChildren())
        args[kv.Key] = kv.Value;

    var sets = await sp.RunAsync(proc, JsonSerializer.SerializeToElement(args), null, ct);
    var row = sets.FirstOrDefault()?.FirstOrDefault();
    var errYn = row is null ? "1" : (Util.Col(row, "err_yn") ?? "1");
    if (row is null || errYn != "0")
    {
        LoginGuard.Fail(key);
        if (row is not null) log.LogInformation("로그인 실패 {Id}: {Msg}", id, Util.Col(row, "err_msg"));
        return Results.Json(new { message = "사번 또는 비밀번호가 맞지 않습니다." }, statusCode: 401);
    }

    LoginGuard.Clear(key);
    var userId = Util.Col(row, "u_id") ?? id;
    var userName = Util.Col(row, "u_name") ?? id;

    var identity = new ClaimsIdentity(
        new[] { new Claim(ClaimTypes.NameIdentifier, userId), new Claim(ClaimTypes.Name, userName) },
        CookieAuthenticationDefaults.AuthenticationScheme);
    await ctx.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, new ClaimsPrincipal(identity));

    return Results.Json(new { user = new { id = userId, name = userName } });
});

api.MapPost("/logout", async Task<IResult> (HttpContext ctx) =>
{
    await ctx.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
    return Results.Json(new { });
});

// 범용 프로시저 호출: POST /api/sp/{프로시저명}   본문(JSON 객체) = 프로시저 파라미터
api.MapPost("/sp/{name}", async Task<IResult> (string name, HttpContext ctx, SpExecutor sp, CancellationToken ct) =>
{
    var limit = ctx.Features.Get<IHttpMaxRequestBodySizeFeature>();
    if (limit is { IsReadOnly: false }) limit.MaxRequestBodySize = 1_000_000;

    JsonElement? args = null;
    using (var reader = new StreamReader(ctx.Request.Body))
    {
        var text = await reader.ReadToEndAsync(ct);
        if (!string.IsNullOrWhiteSpace(text))
        {
            try { args = JsonDocument.Parse(text).RootElement.Clone(); }
            catch (JsonException) { throw new SpException("요청 형식이 올바르지 않습니다."); }
        }
    }

    var userId = ctx.User.FindFirstValue(ClaimTypes.NameIdentifier);
    var sets = await sp.RunAsync(name, args, userId, ct);
    var first = sets.FirstOrDefault() ?? new List<Dictionary<string, object?>>();
    return Results.Json(new { rows = first, tables = sets });
}).RequireAuthorization();

app.Run();
