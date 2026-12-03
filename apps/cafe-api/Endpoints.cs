using System.Collections.Concurrent;
using System.Globalization;
using System.Security.Claims;

/// <summary>
/// 화면(브라우저)이 호출하는 API. 프로시저 이름과 파라미터 순서는 이 파일(서버)에만 있고,
/// 사번은 항상 로그인한 사용자 값으로 서버가 직접 넣는다. 화면이 보낸 값은 형식만 확인한다.
/// </summary>
public static class CafeEndpoints
{
    // 같은 사용자의 주문이 동시에 두 번 처리되지 않게 한다 (더블 클릭 방지)
    private static readonly ConcurrentDictionary<string, byte> Ordering = new();

    public sealed record AddCartReq(string? MenuId, bool[]? Options);
    public sealed record CartLineReq(string? Item, string[]? Opts, int Qty);
    public sealed record FavReq(string? ItemCd);
    public sealed record OrderReq(string? VisitId);
    public sealed record AdminEmpReq(string? EmpNo);
    public sealed record AdminOrderReq(string? EmpNo, string? ItemCd);

    public static void MapCafeApi(this RouteGroupBuilder api)
    {
        var g = api.MapGroup("").RequireAuthorization();

        // ---- 메뉴 ----
        // 인기메뉴(첫 화면): 새 프로시저를 먼저 쓰고, 아직 없으면 기존 인기메뉴를 쓴다. 1열=코드, 2열=이름
        g.MapGet("/menu/popular", async Task<IResult> (HttpContext c, SpExecutor sp, CancellationToken ct) =>
        {
            var uid = Uid(c);
            List<Dictionary<string, object?>> rows;
            try { rows = await Rows(sp, "CAFE401701AP_R10", uid, ct); }
            catch (SpException e) when (e.Status == 404) { rows = await Rows(sp, "CAFE401101AP_R10", uid, ct); }
            var items = rows
                .Select(r => new { id = At(r, 0), name = At(r, 1), price = 0m, group = "" })
                .Where(m => m.id.Length > 0 && !m.name.StartsWith('└')); // '└' 로 시작하는 행은 옵션용 항목
            return Results.Json(new { items });
        });

        // 전체 메뉴(분류, 단가 포함): 새 프로시저를 먼저 쓰고, 아직 없으면 기존 전체메뉴를 쓴다.
        g.MapGet("/menu", async Task<IResult> (HttpContext c, SpExecutor sp, CancellationToken ct) =>
        {
            var uid = Uid(c);
            try
            {
                var rows = await Rows(sp, "CAFE401801AP_R10", uid, ct);
                var items = rows
                    .Select(r => new
                    {
                        id = (Util.Col(r, "item_cd") ?? "").Trim(),
                        name = (Util.Col(r, "item_nm") ?? "").Trim(),
                        price = Dec(Util.Col(r, "uprice")),
                        group = (Util.Col(r, "item_group") ?? "").Trim()
                    })
                    .Where(m => m.id.Length > 0 && !m.name.StartsWith('└'));
                return Results.Json(new { items });
            }
            catch (SpException e) when (e.Status == 404)
            {
                var rows = await Rows(sp, "CAFE401201AP_R10", uid, ct);
                var items = rows
                    .Select(r => new { id = At(r, 0), name = At(r, 1), price = 0m, group = "" })
                    .Where(m => m.id.Length > 0 && !m.name.StartsWith('└'));
                return Results.Json(new { items });
            }
        });

        // ---- 장바구니 ----
        g.MapGet("/cart", async Task<IResult> (HttpContext c, SpExecutor sp, CancellationToken ct) =>
        {
            var uid = Uid(c);
            var rows = await Rows(sp, "CAFE401301AP_R10", uid, ct, uid);
            var items = rows.Select(r => new
            {
                item = Str(r, "item_cd"),
                name = Str(r, "item_nm"),
                qty = Str(r, "qty"),
                opts = Enumerable.Range(1, 5).Select(n => ZeroIfEmpty(Str(r, "opt" + n))).ToArray(),
                optNames = Enumerable.Range(1, 5).Select(n => Str(r, "opt_cdnm" + n)).ToArray()
            });
            return Results.Json(new { items });
        });

        g.MapPost("/cart", async Task<IResult> (AddCartReq req, HttpContext c, SpExecutor sp, CancellationToken ct) =>
        {
            var uid = Uid(c);
            var menuId = Code(req.MenuId, "메뉴");
            if (req.Options is not { Length: 4 }) throw new SpException("요청 형식이 올바르지 않습니다.");
            var flags = req.Options.Select(x => x ? "1" : "0").ToArray();
            Check(await Rows(sp, "CAFE401101AP_A10", uid, ct, uid, menuId, flags[0], flags[1], flags[2], flags[3], "0"));
            return Results.Json(new { });
        });

        g.MapPost("/cart/qty", async Task<IResult> (CartLineReq req, HttpContext c, SpExecutor sp, CancellationToken ct) =>
        {
            var uid = Uid(c);
            var item = Code(req.Item, "메뉴");
            var o = Opts(req.Opts);
            if (req.Qty < 1 || req.Qty > 20) throw new SpException("수량은 1~20 사이여야 합니다.");
            Check(await Rows(sp, "CAFE401301AP_U10", uid, ct, uid, item, o[0], o[1], o[2], o[3], o[4], req.Qty.ToString(CultureInfo.InvariantCulture)));
            return Results.Json(new { });
        });

        g.MapPost("/cart/remove", async Task<IResult> (CartLineReq req, HttpContext c, SpExecutor sp, CancellationToken ct) =>
        {
            var uid = Uid(c);
            var item = Code(req.Item, "메뉴");
            var o = Opts(req.Opts);
            Check(await Rows(sp, "CAFE401301AP_D10", uid, ct, uid, item, o[0], o[1], o[2], o[3], o[4]));
            return Results.Json(new { });
        });

        // ---- 즐겨찾기 (sql/02_favorites.sql) ----
        g.MapGet("/favs", async Task<IResult> (HttpContext c, SpExecutor sp, CancellationToken ct) =>
        {
            var uid = Uid(c);
            var rows = await Rows(sp, "CAFE401601AP_R10", uid, ct, uid);
            return Results.Json(new { items = rows.Select(r => At(r, 0)).Where(x => x.Length > 0) });
        });

        g.MapPost("/favs", async Task<IResult> (FavReq req, HttpContext c, SpExecutor sp, CancellationToken ct) =>
        {
            var uid = Uid(c);
            Check(await Rows(sp, "CAFE401601AP_A10", uid, ct, uid, Code(req.ItemCd, "메뉴")));
            return Results.Json(new { });
        });

        g.MapPost("/favs/remove", async Task<IResult> (FavReq req, HttpContext c, SpExecutor sp, CancellationToken ct) =>
        {
            var uid = Uid(c);
            Check(await Rows(sp, "CAFE401601AP_D10", uid, ct, uid, Code(req.ItemCd, "메뉴")));
            return Results.Json(new { });
        });

        // ---- 주문 ----
        // 장바구니를 읽어 주문번호를 발급(C10)하고 각 줄을 A10 으로 저장한다. 순서와 값은 모두 서버가 정한다.
        g.MapPost("/order", async Task<IResult> (OrderReq req, HttpContext c, SpExecutor sp, CancellationToken ct) =>
        {
            var uid = Uid(c);
            var visit = string.IsNullOrWhiteSpace(req.VisitId) ? "0" : req.VisitId.Trim();
            if (visit.Length > 10 || !visit.All(char.IsAsciiDigit)) throw new SpException("방문록 값이 올바르지 않습니다.");

            if (!Ordering.TryAdd(uid, 0)) throw new SpException("주문을 처리 중입니다. 잠시 후 다시 확인하세요.", 409);
            try
            {
                var cart = await Rows(sp, "CAFE401301AP_R10", uid, ct, uid);
                if (cart.Count == 0) throw new SpException("장바구니가 비었습니다.");

                var head = Check(await Rows(sp, "CAFE401301AP_C10", uid, ct, uid, visit));
                var billNo = head.Count > 2 ? head[2]?.ToString()?.Trim() ?? "" : "";
                if (billNo.Length == 0) throw new SpException("주문번호를 받지 못했습니다.");
                await MarkWebOrder(sp, uid, uid, billNo, ct);

                foreach (var r in cart)
                {
                    var o = Enumerable.Range(1, 5).Select(n => ZeroIfEmpty(Str(r, "opt" + n))).ToArray();
                    // 파라미터: 주문번호, 메뉴코드, 옵션1~5, 수량
                    Check(await Rows(sp, "CAFE401301AP_A10", uid, ct, billNo, Str(r, "item_cd"), o[0], o[1], o[2], o[3], o[4], Str(r, "qty")));
                }
                return Results.Json(new { orderNo = billNo });
            }
            finally { Ordering.TryRemove(uid, out _); }
        });

        // 주문내역 (sql/03_order_history.sql): 한 줄이 주문 상세 1건. 화면에서 주문번호로 묶는다.
        g.MapGet("/orders", async Task<IResult> (HttpContext c, SpExecutor sp, CancellationToken ct) =>
        {
            var uid = Uid(c);
            var rows = await Rows(sp, "CAFE401501AP_R10", uid, ct, uid);
            var items = rows.Select(r => new
            {
                billNo = Str(r, "bill_no"),
                billDt = Str(r, "bill_dt"),
                billRegDt = r.TryGetValue("bill_reg_dt", out var d) ? d : null,
                billAmt = Str(r, "bill_amt"),
                itemCd = Str(r, "item_cd"),
                itemNm = Str(r, "item_nm"),
                qty = Str(r, "qty"),
                opts = Enumerable.Range(1, 5).Select(n => Str(r, "opt" + n)).ToArray()
            });
            return Results.Json(new { items });
        });

        // ---- 조찬커피 (sql/06_breakfast_coffee.sql) ----
        // 메뉴 코드는 appsettings 의 Breakfast:Items 에 적는다. 코드가 비어 있으면 화면에 카드가 나오지 않는다.
        g.MapGet("/breakfast", async Task<IResult> (HttpContext c, SpExecutor sp, IConfiguration cfg, CancellationToken ct) =>
        {
            var uid = Uid(c);
            var items = BreakfastItems(cfg);
            if (items.Count == 0) return Results.Json(new { enabled = false });
            var rows = await Rows(sp, "CAFE402001AP_R10", uid, ct, uid);
            var done = rows.FirstOrDefault();
            return Results.Json(new
            {
                enabled = true,
                items = items.Select(i => new { label = i.Label, itemCd = i.ItemCd }),
                ordered = done is null ? null : new { itemCd = Str(done, "item_cd"), billNo = Str(done, "bill_no") }
            });
        });

        // 하루 1잔. 순서와 실패 처리는 PlaceBreakfast 참고.
        g.MapPost("/breakfast", async Task<IResult> (FavReq req, HttpContext c, SpExecutor sp, IConfiguration cfg, CancellationToken ct) =>
        {
            var uid = Uid(c);
            var item = Code(req.ItemCd, "메뉴");
            if (!BreakfastItems(cfg).Any(i => i.ItemCd == item)) throw new SpException("조찬커피 메뉴가 올바르지 않습니다.");
            var billNo = await PlaceBreakfast(sp, cfg, uid, uid, item, ct);
            return Results.Json(new { orderNo = billNo });
        });

        // ---- 관리자: 조찬커피 대리 주문 ----
        // 관리자 사번은 설정(Admin:EmpNos)에 적는다. 관리자가 아니면 모두 403.
        g.MapGet("/admin/check", (HttpContext c, IConfiguration cfg) => Results.Json(new { admin = IsAdmin(Uid(c), cfg) }));

        // 참석자 명단 + 오늘 주문 여부 + 고를 수 있는 메뉴
        g.MapGet("/admin/breakfast", async Task<IResult> (HttpContext c, SpExecutor sp, IConfiguration cfg, CancellationToken ct) =>
        {
            var uid = RequireAdmin(c, cfg);
            var people = (await Rows(sp, "CAFE403001AP_R10", uid, ct, uid)).Select(r => new
            {
                empNo = Str(r, "emp_no"), name = Str(r, "emp_nm"), dept = Str(r, "dept_nm"),
                itemCd = Str(r, "item_cd"), ordered = Str(r, "bill_no").Length > 0
            });
            var items = BreakfastItems(cfg).Select(i => new { label = i.Label, itemCd = i.ItemCd });
            return Results.Json(new { items, people });
        });

        // 전 직원 검색 (이름 또는 부서). 이미 명단에 있는 사람은 제외된다.
        g.MapGet("/admin/breakfast/search", async Task<IResult> (string? q, HttpContext c, SpExecutor sp, IConfiguration cfg, CancellationToken ct) =>
        {
            var uid = RequireAdmin(c, cfg);
            q = q?.Trim() ?? "";
            if (q.Length == 0 || q.Length > 20) return Results.Json(new { people = Array.Empty<object>() });
            var people = (await Rows(sp, "CAFE403001AP_R20", uid, ct, uid, q)).Select(r => new
            {
                empNo = Str(r, "emp_no"), name = Str(r, "emp_nm"), dept = Str(r, "dept_nm")
            });
            return Results.Json(new { people });
        });

        // 명단에 추가
        g.MapPost("/admin/breakfast/roster", async Task<IResult> (AdminEmpReq req, HttpContext c, SpExecutor sp, IConfiguration cfg, CancellationToken ct) =>
        {
            var uid = RequireAdmin(c, cfg);
            Check(await Rows(sp, "CAFE403001AP_A10", uid, ct, uid, EmpNo(req.EmpNo)));
            return Results.Json(new { });
        });

        // 한 사람의 조찬커피를 대신 주문한다. 명단에 있는 사람만 가능하고, 하루 1잔 제한은 그 사람의 사번 기준이다.
        g.MapPost("/admin/breakfast/order", async Task<IResult> (AdminOrderReq req, HttpContext c, SpExecutor sp, IConfiguration cfg, ILoggerFactory lf, CancellationToken ct) =>
        {
            var uid = RequireAdmin(c, cfg);
            var emp = EmpNo(req.EmpNo);
            var item = Code(req.ItemCd, "메뉴");
            if (!BreakfastItems(cfg).Any(i => i.ItemCd == item)) throw new SpException("조찬커피 메뉴가 올바르지 않습니다.");
            var roster = await Rows(sp, "CAFE403001AP_R10", uid, ct, uid);
            if (!roster.Any(r => Str(r, "emp_no") == emp)) throw new SpException("참석자 명단에 없는 사람입니다.");

            var billNo = await PlaceBreakfast(sp, cfg, uid, emp, item, ct);
            lf.CreateLogger("Admin").LogInformation("관리자 {Admin} 가 {Emp} 의 조찬커피({Item})를 대신 주문했습니다. 주문번호 {Bill}", uid, emp, item, billNo);
            return Results.Json(new { orderNo = billNo });
        });

        // ---- 방문록 조회 ----
        g.MapGet("/visits", async Task<IResult> (HttpContext c, SpExecutor sp, CancellationToken ct) =>
        {
            var rows = await Rows(sp, "CAFE401301AP_R20", Uid(c), ct);
            var items = rows.Select(r => new
            {
                id = Str(r, "visit_sq"),
                manager = Str(r, "emp_kname"),
                company = Str(r, "vend_nm"),
                visitor = Str(r, "visit_nm")
            });
            return Results.Json(new { items });
        });
    }

    // ---------------- 도우미 ----------------

    /// <summary>appsettings 의 Breakfast:Items (Label, ItemCd). 코드가 비어 있는 항목은 무시한다.</summary>
    private static List<(string Label, string ItemCd)> BreakfastItems(IConfiguration cfg) =>
        cfg.GetSection("Breakfast:Items").GetChildren()
           .Select(x => (Label: (x["Label"] ?? "").Trim(), ItemCd: (x["ItemCd"] ?? "").Trim()))
           .Where(x => x.Label.Length > 0 && x.ItemCd.Length > 0)
           .ToList();

    /// <summary>
    /// 조찬커피 한 잔을 주문한다. empNo 의 주문으로 저장되고, actor 는 실제로 요청한 로그인 사용자(본인 또는 관리자)다.
    /// 순서: 자리 잡기(402001 A10, 하루 1잔) → 기존 주문 프로시저(C10, A10) → 주문번호 기록(402001 U10).
    /// 주문 도중 실패하면 자리를 풀어(D10) 다시 주문할 수 있게 한다. 같은 사람의 동시 처리는 막는다.
    /// </summary>
    private static async Task<string> PlaceBreakfast(SpExecutor sp, IConfiguration cfg, string actor, string empNo, string item, CancellationToken ct)
    {
        if (!Ordering.TryAdd(empNo, 0)) throw new SpException("주문을 처리 중입니다. 잠시 후 다시 확인하세요.", 409);
        var reserved = false;
        try
        {
            Check(await Rows(sp, "CAFE402001AP_A10", actor, ct, empNo, item));
            reserved = true;

            // 두 번째 파라미터(visit_no)에 조찬커피 구분값(기본 4)을 넘겨 ac852m 에 저장한다.
            var visitNo = cfg["Breakfast:VisitNo"] is { Length: > 0 } v && v.All(char.IsAsciiDigit) ? v : "4";
            var head = Check(await Rows(sp, "CAFE401301AP_C10", actor, ct, empNo, visitNo));
            var billNo = head.Count > 2 ? head[2]?.ToString()?.Trim() ?? "" : "";
            if (billNo.Length == 0) throw new SpException("주문번호를 받지 못했습니다.");
            await MarkWebOrder(sp, actor, empNo, billNo, ct);

            // 파라미터: 주문번호, 메뉴코드, 옵션1~5(없음), 수량 1
            Check(await Rows(sp, "CAFE401301AP_A10", actor, ct, billNo, item, "0", "0", "0", "0", "0", "1"));

            // 주문이 저장된 뒤에는 자리를 풀면 안 되므로, 여기서부터는 실패해도 풀지 않는다.
            reserved = false;
            Check(await Rows(sp, "CAFE402001AP_U10", actor, ct, empNo, billNo));
            return billNo;
        }
        catch
        {
            if (reserved)
            {
                try { await Rows(sp, "CAFE402001AP_D10", actor, ct, empNo); } catch { /* 풀지 못해도 2분 뒤 자동으로 정리된다 */ }
            }
            throw;
        }
        finally { Ordering.TryRemove(empNo, out _); }
    }

    /// <summary>
    /// 웹에서 접수한 주문임을 주문 헤더에 표시한다(sql/08_web_order_flag.sql). 포스 주문과 구분하는 값이다.
    /// 프로시저를 아직 만들기 전이면(404) 표시만 건너뛰고 주문은 그대로 진행한다.
    /// </summary>
    private static async Task MarkWebOrder(SpExecutor sp, string actor, string empNo, string billNo, CancellationToken ct)
    {
        try { Check(await Rows(sp, "CAFE404001AP_U10", actor, ct, empNo, billNo)); }
        catch (SpException e) when (e.Status == 404) { /* 아직 SQL 을 적용하지 않은 서버 */ }
    }

    private static bool IsAdmin(string uid, IConfiguration cfg) =>
        cfg.GetSection("Admin:EmpNos").GetChildren().Any(x => string.Equals(x.Value?.Trim(), uid, StringComparison.OrdinalIgnoreCase));

    private static string RequireAdmin(HttpContext c, IConfiguration cfg)
    {
        var uid = Uid(c);
        if (!IsAdmin(uid, cfg)) throw new SpException("관리자만 사용할 수 있습니다.", 403);
        return uid;
    }

    private static string EmpNo(string? s)
    {
        s = s?.Trim() ?? "";
        if (s.Length == 0 || s.Length > 7 || !s.All(char.IsAsciiLetterOrDigit)) throw new SpException("사번 값이 올바르지 않습니다.");
        return s;
    }

    private static string Uid(HttpContext c) =>
        c.User.FindFirstValue(ClaimTypes.NameIdentifier) ?? throw new SpException("로그인이 필요합니다.", 401);

    private static async Task<List<Dictionary<string, object?>>> Rows(
        SpExecutor sp, string proc, string uid, CancellationToken ct, params object?[] values)
    {
        var sets = await sp.CallAsync(proc, uid, values, ct);
        return sets.FirstOrDefault() ?? new List<Dictionary<string, object?>>();
    }

    /// <summary>프로시저 결과의 첫 행: 1열=오류번호(0 이면 성공), 2열=메시지. 성공이면 첫 행의 값들을 돌려준다.</summary>
    private static List<object?> Check(List<Dictionary<string, object?>> rows)
    {
        var v = rows.FirstOrDefault()?.Values.ToList();
        var ok = v is { Count: > 0 }
                 && decimal.TryParse(v[0]?.ToString(), NumberStyles.Any, CultureInfo.InvariantCulture, out var n)
                 && n == 0;
        if (!ok)
        {
            var msg = v is { Count: > 1 } ? v[1]?.ToString() : null;
            throw new SpException(string.IsNullOrWhiteSpace(msg) ? "처리하지 못했습니다." : msg);
        }
        return v!;
    }

    private static string At(Dictionary<string, object?> r, int i) =>
        r.Values.ElementAtOrDefault(i)?.ToString()?.Trim() ?? "";

    private static string Str(Dictionary<string, object?> r, string col) =>
        (Util.Col(r, col) ?? "").Trim();

    private static string ZeroIfEmpty(string s) => s.Length == 0 ? "0" : s;

    private static decimal Dec(string? s) =>
        decimal.TryParse(s, NumberStyles.Any, CultureInfo.InvariantCulture, out var d) ? d : 0m;

    private static string Code(string? s, string what)
    {
        s = s?.Trim() ?? "";
        if (s.Length == 0 || s.Length > 20) throw new SpException(what + " 값이 올바르지 않습니다.");
        return s;
    }

    private static string[] Opts(string[]? o)
    {
        if (o is not { Length: 5 }) throw new SpException("요청 형식이 올바르지 않습니다.");
        return o.Select(x => Code(string.IsNullOrWhiteSpace(x) ? "0" : x, "옵션")).ToArray();
    }
}
