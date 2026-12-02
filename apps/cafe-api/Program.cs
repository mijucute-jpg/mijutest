using Microsoft.Extensions.FileProviders;

// DB 접속 문자열 암호화: dotnet CafeApi.dll protect "Server=...;Password=...;..."  →  출력된 값을 ConnectionStrings:DbProtected 에 넣는다
if (args.Length >= 2 && args[0] == "protect")
{
    Console.WriteLine(ConnSecret.Protect(args[1]));
    return;
}

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddSingleton<SpExecutor>();
builder.Services.AddCompanyAuth(builder.Configuration, "cafe_auth"); // 로그인·세션은 공유 라이브러리(CompanyShared)

var app = builder.Build();

app.UseApiErrors();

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
api.MapAuthApi();  // /health, /me, /login, /logout (공유 라이브러리)
api.MapCafeApi();  // 메뉴, 장바구니, 즐겨찾기, 주문 등 카페 전용 API (Endpoints.cs)

app.Run();
