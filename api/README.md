# Cafe API (ASP.NET Core, .NET 10)

기존 COM+ 를 대체하는 범용 저장 프로시저 호출 API. **아직 빌드 검증 전**이므로 처음 빌드할 때 오류가 나면 메시지를 알려 주세요.

## 동작 규칙
- 화면은 프로시저 이름을 모른다. 화면별 API 만 호출하고, 프로시저 이름과 파라미터 순서는 서버 코드(`Endpoints.cs`)에만 있다.
  - `GET /api/menu`, `/api/menu/popular`, `/api/cart`, `/api/favs`, `/api/orders`, `/api/visits`
  - `POST /api/cart`, `/api/cart/qty`, `/api/cart/remove`, `/api/favs`, `/api/favs/remove`, `/api/order`
- **범용 호출(`/api/sp/{이름}`)은 없다.** 화면에서 임의 프로시저를 부를 수 없다.
- 사번은 항상 로그인한 사용자 값을 서버가 넣는다 (화면이 보낸 사번은 쓰지 않는다)
- 프로시저를 추가하려면 `Endpoints.cs` 에 엔드포인트를 만든다 (이름은 `WEB######AP_xxx` / `CAFE######AP_xxx` 형식만 실행됨)
- 프로시저에서 `RAISERROR('메시지',16,1)` 또는 `THROW 50000,'메시지',1` 로 낸 오류는 메시지가 화면에 그대로 표시된다
- `POST /api/login` {id,pw} → `Auth:LoginProc` 호출 (기본 `WEB401101AP_A10`, 결과의 `err_yn=0` 이면 성공, `u_id`/`u_name` 사용)
- `GET /api/me`, `POST /api/logout`, `GET /api/health` (DB 연결 확인)
- 로그인 5회 실패 시 5분 잠금, 쿠키 세션(12시간)
- 같은 사용자의 주문이 동시에 두 번 처리되지 않는다 (처리 중이면 409)

## 빌드 (인터넷이 되는 PC, .NET SDK 10 필요)
```
cd api
dotnet publish -c Release -o D:\new_web\server\api
```

## 설정
`D:\new_web\server\api\appsettings.Production.json` 을 새로 만들어 실제 값을 넣는다 (Git 에 올리지 않는 파일).
```json
{
  "ConnectionStrings": { "Db": "Server=서버주소;Database=DB이름;User Id=웹전용계정;Password=비밀번호;Encrypt=True;TrustServerCertificate=True" },
  "Static": { "Dir": "D:\\new_web\\web" }
}
```
HTTPS 로 운영하게 되면 `"Auth": { "CookieSecure": true }` 를 추가한다.

### DB 접속 문자열 암호화 (권장)
비밀번호가 평문으로 파일에 남지 않게, 이 서버에서만 풀 수 있게 암호화(DPAPI, 서버 PC 한정)해서 넣는다.
```
cd /d D:\new_web\server\api
dotnet CafeApi.dll protect "Server=서버주소;Database=DB이름;User Id=웹전용계정;Password=비밀번호;Encrypt=True;TrustServerCertificate=True"
```
출력된 긴 문자열을 `appsettings.Production.json` 에 `ConnectionStrings:Db` 대신 넣고, `Db` 항목은 지운다.
```json
{ "ConnectionStrings": { "DbProtected": "출력된문자열" }, "Static": { "Dir": "D:\\new_web\\web" } }
```
- 암호화한 PC 에서만 풀린다 (서버를 옮기면 다시 암호화).
- 설정 파일 접근 권한 줄이기 (관리자와 앱 풀 계정만):
  ```
  icacls D:\new_web\server\api\appsettings.Production.json /inheritance:r /grant "Administrators:F" "IIS AppPool\\cafe:R"
  ```
- 대안: 서버 환경변수 `ConnectionStrings__Db` 에 넣어도 된다 (파일에는 남지 않는다).

## IIS 설정
1. 응용 프로그램 풀 `cafe`: .NET CLR 버전 = **관리 코드 없음**
2. 사이트 `cafe` 의 실제 경로를 `D:\new_web\server\api` 로 변경 (화면 파일은 `Static:Dir` 의 `D:\new_web\web` 에서 서비스됨)
3. 폴더 권한: `D:\new_web\server\api` 와 `D:\new_web\web` 에 `IIS AppPool\cafe` 읽기 및 실행
4. 확인: `http://localhost:8080/api/health` → `{"ok":true}`

## 문제 확인
- 500.19/500.30 : Hosting Bundle 설치 순서, 응용 프로그램 풀 설정 확인. `D:\new_web\server\api\logs` 가 필요하면 `web.config` 의 `stdoutLogEnabled` 를 true 로
- "프로시저를 찾을 수 없거나 실행 권한이 없습니다" : 프로시저 이름, 웹 계정의 EXECUTE 권한 확인
