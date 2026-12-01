/* 즐겨찾기 — 새로 만들어야 하는 테이블과 프로시저.
   MenuId 의 자료형은 기존 메뉴 테이블의 키에 맞게 바꾸세요. (예: int, varchar(20)) */
IF OBJECT_ID('dbo.CAFE_FAVORITE') IS NULL
CREATE TABLE dbo.CAFE_FAVORITE (
    UserId    nvarchar(30) NOT NULL,
    MenuId    int          NOT NULL,
    CreatedAt datetime2    NOT NULL CONSTRAINT DF_CAFE_FAVORITE_CreatedAt DEFAULT SYSDATETIME(),
    CONSTRAINT PK_CAFE_FAVORITE PRIMARY KEY (UserId, MenuId)
);
GO

/* @LoginUserId 는 서버가 로그인한 사번을 넣어 준다. 화면에서 보낸 값은 무시된다. */
CREATE OR ALTER PROCEDURE dbo.usp_WEB_CafeFavList @LoginUserId nvarchar(30)
AS
BEGIN
    SET NOCOUNT ON;
    SELECT MenuId FROM dbo.CAFE_FAVORITE WHERE UserId = @LoginUserId ORDER BY CreatedAt;
END
GO

CREATE OR ALTER PROCEDURE dbo.usp_WEB_CafeFavAdd @LoginUserId nvarchar(30), @MenuId int
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT EXISTS (SELECT 1 FROM dbo.CAFE_FAVORITE WHERE UserId = @LoginUserId AND MenuId = @MenuId)
        INSERT dbo.CAFE_FAVORITE (UserId, MenuId) VALUES (@LoginUserId, @MenuId);
END
GO

CREATE OR ALTER PROCEDURE dbo.usp_WEB_CafeFavDel @LoginUserId nvarchar(30), @MenuId int
AS
BEGIN
    SET NOCOUNT ON;
    DELETE dbo.CAFE_FAVORITE WHERE UserId = @LoginUserId AND MenuId = @MenuId;
END
GO

/* 웹 전용 계정에는 usp_WEB_ 프로시저의 실행 권한만 준다. 예:
   GRANT EXECUTE ON dbo.usp_WEB_Login TO [웹전용계정];
   GRANT EXECUTE ON dbo.usp_WEB_CafeFavList TO [웹전용계정];
   (프로시저마다 반복) */
