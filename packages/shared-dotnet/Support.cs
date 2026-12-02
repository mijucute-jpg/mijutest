using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;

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

/// <summary>
/// DB 접속 문자열을 이 서버(Windows)에서만 풀 수 있게 암호화한다 (DPAPI, LocalMachine).
/// 설정 파일이 유출돼도 다른 PC 에서는 비밀번호를 알아낼 수 없다.
/// </summary>
public static class ConnSecret
{
    private static readonly byte[] Entropy = Encoding.UTF8.GetBytes("CafeApi.Db.v1");

    public static string Protect(string plain)
    {
        if (!OperatingSystem.IsWindows()) throw new PlatformNotSupportedException("Windows 서버에서만 사용할 수 있습니다.");
        var enc = ProtectedData.Protect(Encoding.UTF8.GetBytes(plain), Entropy, DataProtectionScope.LocalMachine);
        return Convert.ToBase64String(enc);
    }

    public static string Unprotect(string b64)
    {
        if (!OperatingSystem.IsWindows()) throw new PlatformNotSupportedException("Windows 서버에서만 사용할 수 있습니다.");
        var dec = ProtectedData.Unprotect(Convert.FromBase64String(b64), Entropy, DataProtectionScope.LocalMachine);
        return Encoding.UTF8.GetString(dec);
    }
}
