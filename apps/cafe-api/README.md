# Cafe API (ASP.NET Core, .NET 10)

기존 COM+ 를 대체하는 저장 프로시저 호출 API. 구조를 바꾼 직후에는 처음 빌드할 때 오류가 나면 메시지를 알려 주세요.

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

## 구조 (모노레포)
- `apps/cafe-api` : 카페 전용 API (`Endpoints.cs` 에 화면별 API 와 프로시저 연결)
- `packages/shared-dotnet` : 카페/업무용이 함께 쓰는 공통 코드 (프로시저 실행, 로그인·세션, 오류 처리, 접속 문자열 암호화)
- `apps/cafe-web` : 카페 화면 (HTML/JS)

## 빌드·반영 (인터넷이 되는 PC, .NET SDK 10 필요)
관리자 명령 프롬프트에서 스크립트 하나로 반영한다. (소스 받기, IIS 중지, 게시, 화면 복사, IIS 시작, 연결 확인)
```
D:\new_web\server\repo\deploy\deploy-cafe.cmd
```
직접 하려면: `dotnet publish apps\cafe-api -c Release -o D:\new_web\server\api` 후 `apps\cafe-web` 의 파일을 `D:\new_web\web` 에 복사.

## 설정
`D:\new_web\server\api\appsettings.Production.json` 을 새로 만들어 실제 값을 넣는다 (Git 에 올리지 않는 파일).
```json
{
  "ConnectionStrings": { "Db": "Server=서버주소;Database=DB이름;User Id=웹전용계정;Password=비밀번호;Encrypt=True;TrustServerCertificate=True" },
  "Static": { "Dir": "D:\\new_web\\web" }
}
```
HTTPS 로 운영하게 되면 `"Auth": { "CookieSecure": true }` 를 추가한다.

### 로그인 유지 (선택)
앱이 재시작돼도 로그인이 풀리지 않게 쿠키 암호화 키를 폴더에 저장한다. 앱 풀 계정(`IIS AppPool\cafe`)에 이 폴더의 수정 권한이 필요하다.
```json
{ "DataProtection": { "KeysDir": "D:\\new_web\\server\\keys" } }
```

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
  icacls D:\new_web\server\api\appsettings.Production.json /inheritance:r /grant "Administrators:F" "IIS AppPool\cafe:R"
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

## 조찬커피 (하루 1잔)

1. `sql/06_breakfast_coffee.sql` 을 DB 에서 실행하고 파일 안의 "조찬커피 구분자" 부분을 실제 컬럼/값으로 고칩니다.
2. 서버의 `appsettings.Production.json` 에 메뉴 코드를 적습니다. (코드는 파일 끝의 조회 쿼리로 찾습니다)

```json
"Breakfast": {
  "Items": [
    { "Label": "아이스", "ItemCd": "아이스 아메리카노 코드" },
    { "Label": "따뜻한", "ItemCd": "따뜻한 아메리카노 코드" }
  ]
}
```

코드가 비어 있으면 화면에 조찬커피 카드가 나타나지 않습니다.

`Breakfast:VisitNo`(기본 `4`)는 조찬커피 주문을 `CAFE401301AP_C10` 에 넘길 때 `visit_no` 로 저장되는 값입니다.

## 관리자 화면 (조찬커피 대리 주문)

주소: `http://도메인/admin.html` (관리자로 지정된 사번이 로그인한 경우 카페 화면 위쪽에 "관리자" 링크도 나옵니다.)
명단에 있는 사람의 이름을 누르고 메뉴를 누르면 그 사람의 조찬커피가 바로 주문됩니다. 하루 1잔 제한은 그 사람의 사번 기준입니다.

1. 전 직원 뷰를 만듭니다. `sql/07_breakfast_admin.sql` 안의 `CAFE_EMP_V` 부분을 실제 직원 테이블에 맞게 고쳐 먼저 실행합니다. (컬럼 이름 `emp_no`, `emp_nm`, `dept_nm` 유지)
2. `sql/07_breakfast_admin.sql` 의 나머지(명단 테이블 `CAFE_BREAKFAST_ROSTER`, 프로시저 `CAFE403001AP_R10/R20/A10`)를 실행하고 웹 계정에 EXECUTE 권한을 줍니다.
3. 처음 명단은 파일 끝의 `INSERT` 로 넣거나 화면의 "다른 사람 추가"로 넣습니다.
4. 서버의 `appsettings.Production.json` 에 관리자 사번을 적습니다. 비어 있으면 아무도 관리자가 아닙니다.

```json
"Admin": { "EmpNos": ["관리자사번1", "관리자사번2"] }
```

대리 주문은 서버 로그에 "관리자 ○○ 가 △△ 의 조찬커피를 대신 주문했습니다" 로 남습니다.

## 로그인 유지

`Auth:SessionDays`(카페 기본 365)만큼 로그인이 유지됩니다. 브라우저를 닫아도, 오래 쓰지 않아도 로그아웃되지 않고 쓸 때마다 기간이 늘어나며, 로그아웃 버튼을 누르거나 쿠키를 지우면 로그아웃됩니다.
서버를 다시 배포하거나 IIS 를 재시작해도 유지되려면 위의 `DataProtection:KeysDir` 가 반드시 설정돼 있어야 합니다. (없으면 재시작할 때마다 모두 로그아웃됩니다)

## 웹주문 구분 (포스 주문과 구분)

`sql/08_web_order_flag.sql` 을 실행하면 주문 헤더(`ac852m`)에 `web_yn` 컬럼이 생기고, 웹(카페 사이트, 조찬커피, 관리자 대리 주문)에서 접수한 주문은 `'Y'` 로 표시됩니다. 포스 주문은 비어 있습니다(NULL).
ERP 테이블을 바꾸는 작업이므로 SQL 파일 맨 위의 확인 사항(특히 컬럼 이름 없이 INSERT 하는 프로그램이 있는지)을 먼저 보세요. 순서는 SQL 먼저, 배포 나중이 안전합니다. (SQL 을 적용하기 전에 배포해도 주문은 되고 표시만 건너뜁니다.)
