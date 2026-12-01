/* 로그인 프로시저 템플릿 — 반드시 기존 ASP 로그인 방식에 맞게 고쳐서 쓰세요.
   규칙: @UserId, @Password 를 받고, 성공하면 UserId, UserName 컬럼을 가진 1행을 돌려준다.
         실패하면 아무 행도 돌려주지 않는다. (로그인 화면은 "사번 또는 비밀번호가 맞지 않습니다" 표시) */
CREATE OR ALTER PROCEDURE dbo.usp_WEB_Login
    @UserId   nvarchar(30),
    @Password nvarchar(100)
AS
BEGIN
    SET NOCOUNT ON;

    -- TODO: 아래 테이블/컬럼명과 비밀번호 비교 방식을 기존 ASP 로그인 SQL 에 맞게 바꾸세요.
    SELECT u.사번 AS UserId, u.성명 AS UserName
    FROM dbo.사용자테이블 AS u
    WHERE u.사번 = @UserId
      AND u.비밀번호 = @Password;
END
GO
