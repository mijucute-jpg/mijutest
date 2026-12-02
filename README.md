# 사내 웹사이트 (카페 주문 / 업무용)

```
apps/
  cafe-api/       카페 API (ASP.NET Core, .NET 10)   → 상세: apps/cafe-api/README.md
  cafe-web/       카페 화면 (HTML/JS, 서버 없이 index.html 을 열면 가짜 데이터로 동작)
packages/
  shared-dotnet/  공통 코드 (프로시저 실행, 로그인·세션, 오류 처리, 접속 문자열 암호화)
sql/              새로 만든 프로시저 (즐겨찾기, 주문내역, 인기메뉴, 전체메뉴)
deploy/           배포 스크립트 (deploy-cafe.cmd)
```

업무용(`apps/work-api`, `apps/work-web`)은 같은 틀로 이후에 추가한다. 로그인·세션·프로시저 실행은 `packages/shared-dotnet` 을 함께 쓴다.

## 핵심 규칙
- 화면은 프로시저 이름을 모른다. 화면별 API 만 호출하고, 프로시저 이름과 파라미터는 서버 코드에만 있다.
- 사번은 항상 서버가 로그인한 사용자 값으로 넣는다.
- DB 접속 문자열은 Git 에 올리지 않고, 서버에서 암호화해서 쓴다 (`apps/cafe-api/README.md` 참고).

## 서버 반영
관리자 명령 프롬프트에서 `D:\new_web\server\repo\deploy\deploy-cafe.cmd` 를 실행한다.

## 화면만 미리 보기
`apps/cafe-web/index.html` 을 브라우저로 연다. 테스트 로그인: 아무 사번 / 비밀번호 1234.
