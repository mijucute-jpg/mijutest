using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

/// <summary>카페와 업무용이 함께 쓰는 로그인, 세션, 오류 처리.</summary>
public static class CompanyWeb
{
    /// <summary>쿠키 로그인 설정. 사이트마다 쿠키 이름을 다르게 준다 (예: cafe_auth, work_auth).</summary>
    public static IServiceCollection AddCompanyAuth(this IServiceCollection services, IConfiguration cfg, string cookieName)
    {
        // 쿠키 암호화 키 저장 위치를 지정하면 앱이 재시작되어도 로그인이 유지된다 (DataProtection:KeysDir).
        // 사이트마다 앱 이름이 달라서 서로의 쿠키를 읽을 수 없다.
        var dp = services.AddDataProtection().SetApplicationName(cookieName);
        var keysDir = cfg["DataProtection:KeysDir"];
        if (!string.IsNullOrWhiteSpace(keysDir))
        {
            Directory.CreateDirectory(keysDir);
            dp.PersistKeysToFileSystem(new DirectoryInfo(keysDir));
        }

        services
            .AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
            .AddCookie(o =>
            {
                o.Cookie.Name = cookieName;
                o.Cookie.HttpOnly = true;
                o.Cookie.SameSite = SameSiteMode.Lax;
                // HTTPS 로 운영할 때만 Auth:CookieSecure=true
                o.Cookie.SecurePolicy = cfg.GetValue<bool>("Auth:CookieSecure")
                    ? CookieSecurePolicy.Always
                    : CookieSecurePolicy.SameAsRequest;
                // Auth:SessionDays 가 0 보다 크면 그 기간 동안 로그인이 유지된다. 브라우저를 닫아도, 오래 쓰지 않아도 로그아웃되지 않고
                // 쓸 때마다 기간이 늘어난다. 설정이 없으면 기존처럼 12시간(브라우저를 닫으면 로그아웃)이다.
                var days = cfg.GetValue<int>("Auth:SessionDays");
                o.ExpireTimeSpan = days > 0 ? TimeSpan.FromDays(days) : TimeSpan.FromHours(12);
                o.SlidingExpiration = true;
                o.Events.OnRedirectToLogin = c => { c.Response.StatusCode = 401; return Task.CompletedTask; };
                o.Events.OnRedirectToAccessDenied = c => { c.Response.StatusCode = 403; return Task.CompletedTask; };
            });
        services.AddAuthorization();
        return services;
    }

    /// <summary>처리 중 생긴 오류를 JSON({message}) 으로 돌려준다. SpException 은 메시지를 그대로, 그 밖의 오류는 일반 문구만 보여 준다.</summary>
    public static WebApplication UseApiErrors(this WebApplication app)
    {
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
        return app;
    }

    /// <summary>공통 API: GET /health, GET /me, POST /login, POST /logout</summary>
    public static void MapAuthApi(this RouteGroupBuilder api)
    {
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
            var persistent = cfg.GetValue<int>("Auth:SessionDays") > 0; // true 면 브라우저를 닫아도 로그인이 남는다
            await ctx.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, new ClaimsPrincipal(identity),
                new AuthenticationProperties { IsPersistent = persistent });

            return Results.Json(new { user = new { id = userId, name = userName } });
        });

        api.MapPost("/logout", async Task<IResult> (HttpContext ctx) =>
        {
            await ctx.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            return Results.Json(new { });
        });
    }
}
