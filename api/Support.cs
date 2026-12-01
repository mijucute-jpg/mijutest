using System.Collections.Concurrent;

public sealed record LoginReq(string? Id, string? Pw);

/// <summary>같은 사번+IP 로 5번 틀리면 5분간 막는다 (서버가 재시작되면 초기화).</summary>
public static class LoginGuard
{
    private static readonly ConcurrentDictionary<string, (int Count, DateTime Until)> State = new();

    public static bool IsLocked(string key) =>
        State.TryGetValue(key, out var v) && v.Count >= 5 && v.Until > DateTime.UtcNow;

    public static void Fail(string key) =>
        State.AddOrUpdate(
            key,
            _ => (1, DateTime.UtcNow.AddMinutes(5)),
            (_, v) => v.Until < DateTime.UtcNow
                ? (1, DateTime.UtcNow.AddMinutes(5))
                : (v.Count + 1, DateTime.UtcNow.AddMinutes(5)));

    public static void Clear(string key) => State.TryRemove(key, out _);
}

public static class Util
{
    /// <summary>결과 행에서 컬럼 값을 대소문자 구분 없이 문자열로 꺼낸다.</summary>
    public static string? Col(Dictionary<string, object?> row, string name)
    {
        foreach (var kv in row)
            if (kv.Key.Equals(name, StringComparison.OrdinalIgnoreCase)) return kv.Value?.ToString();
        return null;
    }
}
