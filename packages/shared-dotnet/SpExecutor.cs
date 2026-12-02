using System.Collections.Concurrent;
using System.Data;
using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

/// <summary>화면에 그대로 보여 줘도 되는 오류 (상태코드 포함)</summary>
public sealed class SpException : Exception
{
    public int Status { get; }
    public SpException(string message, int status = 400) : base(message) { Status = status; }
}

/// <summary>
/// 저장 프로시저를 범용으로 실행한다. (기존 COM+ 역할)
/// - 이름이 usp_WEB_xxx 이거나 기존 카페 프로시저 형식(WEB 또는 CAFE + 숫자 6자리 + AP_xxx)인 것만 실행할 수 있다.
/// - 프로시저의 파라미터 정의를 DB 에서 읽어, 화면이 보낸 JSON 값과 이름으로 맞춘다.
/// - 화면에서 프로시저를 직접 호출하는 경로는 없다. Endpoints.cs 의 화면별 API 만 이 클래스를 부른다.
/// - @LoginUserId 파라미터는 값과 무관하게 로그인한 사용자 ID 를 서버가 넣는다.
/// - RAISERROR/THROW(사용자 오류 번호 50000 이상)의 메시지는 화면에 그대로 전달한다.
/// </summary>
public sealed class SpExecutor
{
    private sealed record ParamMeta(string Name, SqlDbType Type, int Size, byte Precision, byte Scale);

    private static readonly Regex NameRx =
        new("^(usp_WEB_[A-Za-z0-9_]{1,100}|(WEB|CAFE)[0-9]{6}AP_[A-Za-z0-9_]{1,20})$", RegexOptions.Compiled | RegexOptions.IgnoreCase);

    private readonly string _cs;
    private readonly ILogger<SpExecutor> _log;
    private readonly ConcurrentDictionary<string, ParamMeta[]> _cache = new(StringComparer.OrdinalIgnoreCase);

    public SpExecutor(IConfiguration cfg, ILogger<SpExecutor> log)
    {
        // 우선순위: DPAPI 로 암호화한 값(ConnectionStrings:DbProtected) > 일반 값(ConnectionStrings:Db, 환경변수 ConnectionStrings__Db 포함)
        var protectedCs = cfg["ConnectionStrings:DbProtected"];
        _cs = !string.IsNullOrWhiteSpace(protectedCs)
            ? ConnSecret.Unprotect(protectedCs)
            : cfg.GetConnectionString("Db")
              ?? throw new InvalidOperationException("ConnectionStrings:Db 또는 ConnectionStrings:DbProtected 설정이 없습니다.");
        _log = log;
    }

    public async Task<bool> PingAsync(CancellationToken ct)
    {
        try
        {
            await using var con = new SqlConnection(_cs);
            await con.OpenAsync(ct);
            await using var cmd = new SqlCommand("SELECT 1", con);
            await cmd.ExecuteScalarAsync(ct);
            return true;
        }
        catch (Exception e)
        {
            _log.LogError(e, "DB 연결 확인 실패");
            return false;
        }
    }

    /// <summary>서버 코드에서 프로시저를 값 배열(파라미터 순서대로)로 호출한다. 화면에서는 직접 부를 수 없다.</summary>
    public Task<List<List<Dictionary<string, object?>>>> CallAsync(
        string name, string? loginUserId, object?[] values, CancellationToken ct) =>
        RunAsync(name, JsonSerializer.SerializeToElement(values), loginUserId, ct);

    public async Task<List<List<Dictionary<string, object?>>>> RunAsync(
        string name, JsonElement? args, string? loginUserId, CancellationToken ct)
    {
        if (!NameRx.IsMatch(name)) throw new SpException("호출할 수 없는 프로시저입니다.", 404);

        try
        {
            await using var con = new SqlConnection(_cs);
            await con.OpenAsync(ct);

            var metas = GetMeta(con, name);
            await using var cmd = new SqlCommand("dbo." + name, con)
            {
                CommandType = CommandType.StoredProcedure,
                CommandTimeout = 30
            };

            // 본문이 배열이면 기존 COM+ 처럼 파라미터 순서대로 값을 넣는다. 객체이면 이름으로 맞춘다.
            var pos = metas.Where(x => x.Type != SqlDbType.Structured).ToList();
            var arr = args is { ValueKind: JsonValueKind.Array } a0 ? a0.EnumerateArray().ToList() : null;

            for (var i = 0; i < pos.Count; i++)
            {
                var m = pos[i];

                object? value;
                if (m.Name.Equals("LoginUserId", StringComparison.OrdinalIgnoreCase))
                {
                    if (loginUserId is null) throw new SpException("로그인이 필요합니다.", 401);
                    value = loginUserId;
                }
                else if (arr is not null && i < arr.Count && arr[i].ValueKind != JsonValueKind.Null)
                {
                    value = ToParam(arr[i], m); // 배열의 null 은 "보내지 않음"(프로시저 기본값 사용)으로 본다
                }
                else if (args is { ValueKind: JsonValueKind.Object } obj && TryGet(obj, m.Name, out var el))
                {
                    value = ToParam(el, m);
                }
                else
                {
                    continue; // 보내지 않은 파라미터는 프로시저의 기본값을 쓴다
                }

                cmd.Parameters.Add(new SqlParameter("@" + m.Name, m.Type)
                {
                    Size = m.Size,
                    Precision = m.Precision,
                    Scale = m.Scale,
                    Value = value ?? DBNull.Value
                });
            }

            var all = new List<List<Dictionary<string, object?>>>();
            await using var rd = await cmd.ExecuteReaderAsync(ct);
            do
            {
                var names = new string[rd.FieldCount];
                for (var i = 0; i < names.Length; i++)
                {
                    var n = rd.GetName(i);
                    names[i] = string.IsNullOrEmpty(n) ? "col" + i : n;
                }

                var rows = new List<Dictionary<string, object?>>();
                while (await rd.ReadAsync(ct))
                {
                    var row = new Dictionary<string, object?>(names.Length);
                    for (var i = 0; i < names.Length; i++)
                    {
                        var v = rd.GetValue(i);
                        row[names[i]] = v switch
                        {
                            DBNull => null,
                            byte[] b => Convert.ToBase64String(b),
                            TimeSpan t => t.ToString(),
                            _ => v
                        };
                    }
                    rows.Add(row);
                }
                all.Add(rows);
            } while (await rd.NextResultAsync(ct));

            return all;
        }
        catch (SqlException e) when (e.Number >= 50000)
        {
            // RAISERROR / THROW 로 프로시저가 직접 낸 메시지: 화면에 그대로 보여 준다
            throw new SpException(e.Message, 400);
        }
        catch (SqlException e)
        {
            _log.LogError(e, "프로시저 실행 오류: {Proc}", name);
            throw new SpException("데이터베이스 오류가 발생했습니다.", 500);
        }
    }

    private ParamMeta[] GetMeta(SqlConnection con, string name)
    {
        if (_cache.TryGetValue(name, out var hit)) return hit;

        using var cmd = new SqlCommand("dbo." + name, con) { CommandType = CommandType.StoredProcedure };
        try
        {
            SqlCommandBuilder.DeriveParameters(cmd);
        }
        catch (Exception e) when (e is SqlException || e is InvalidOperationException)
        {
            _log.LogWarning(e, "프로시저 정보를 읽지 못했습니다: {Proc}", name);
            throw new SpException("프로시저를 찾을 수 없거나 실행 권한이 없습니다.", 404);
        }

        var metas = cmd.Parameters.Cast<SqlParameter>()
            .Where(p => p.Direction == ParameterDirection.Input)
            .Select(p => new ParamMeta(p.ParameterName.TrimStart('@'), p.SqlDbType, p.Size, p.Precision, p.Scale))
            .ToArray();
        _cache[name] = metas;
        return metas;
    }

    private static bool TryGet(JsonElement obj, string name, out JsonElement value)
    {
        foreach (var p in obj.EnumerateObject())
        {
            if (p.Name.Equals(name, StringComparison.OrdinalIgnoreCase)) { value = p.Value; return true; }
        }
        value = default;
        return false;
    }

    private static object? ToParam(JsonElement el, ParamMeta m)
    {
        try
        {
            switch (el.ValueKind)
            {
                case JsonValueKind.Null:
                case JsonValueKind.Undefined:
                    return DBNull.Value;
                case JsonValueKind.True:
                    return true;
                case JsonValueKind.False:
                    return false;
                case JsonValueKind.Number:
                    return m.Type switch
                    {
                        SqlDbType.NVarChar or SqlDbType.VarChar or SqlDbType.NChar or SqlDbType.Char
                            or SqlDbType.Text or SqlDbType.NText => el.GetRawText(),
                        SqlDbType.Bit => el.GetDouble() != 0,
                        SqlDbType.TinyInt => el.GetByte(),
                        SqlDbType.SmallInt => el.GetInt16(),
                        SqlDbType.Int => el.GetInt32(),
                        SqlDbType.BigInt => el.GetInt64(),
                        SqlDbType.Float => el.GetDouble(),
                        SqlDbType.Real => (float)el.GetDouble(),
                        _ => el.GetDecimal()
                    };
                case JsonValueKind.String:
                    var s = el.GetString() ?? "";
                    return m.Type switch
                    {
                        SqlDbType.Date or SqlDbType.DateTime or SqlDbType.DateTime2 or SqlDbType.SmallDateTime
                            => string.IsNullOrWhiteSpace(s) ? (object)DBNull.Value : DateTime.Parse(s, CultureInfo.InvariantCulture),
                        SqlDbType.DateTimeOffset => DateTimeOffset.Parse(s, CultureInfo.InvariantCulture),
                        SqlDbType.Time => TimeSpan.Parse(s, CultureInfo.InvariantCulture),
                        SqlDbType.Bit => s == "1" || s.Equals("true", StringComparison.OrdinalIgnoreCase),
                        SqlDbType.UniqueIdentifier => Guid.Parse(s),
                        SqlDbType.TinyInt or SqlDbType.SmallInt or SqlDbType.Int or SqlDbType.BigInt
                            or SqlDbType.Decimal or SqlDbType.Money or SqlDbType.SmallMoney
                            or SqlDbType.Float or SqlDbType.Real
                            => decimal.Parse(s, CultureInfo.InvariantCulture),
                        _ => s
                    };
                default:
                    throw new SpException("파라미터 '" + m.Name + "' 는 배열이나 객체를 받을 수 없습니다.");
            }
        }
        catch (Exception e) when (e is FormatException or InvalidOperationException or OverflowException)
        {
            throw new SpException("파라미터 '" + m.Name + "' 의 형식이 맞지 않습니다.");
        }
    }
}
