/*----------------------------------------------------------------------*
 *  카페 웹주문 즐겨찾기 — 새로 만드는 테이블과 프로시저
 *  - 접속하는 DB(AIDERP1)에서 SSMS 로 실행하세요. (테이블/프로시저 생성 권한 필요)
 *  - 기존 CAFE######AP_xxx 방식과 같이 오류여부(err_yn)/메시지(err_msg)를 돌려줍니다.
 *  - 사번(@v_id)은 API 가 로그인한 사번으로 채웁니다. (화면에서 보낸 값은 무시)
 *  - 메뉴 코드(@v_item_cd)는 기존 메뉴 코드(item_cd)와 같은 값을 씁니다.
 *----------------------------------------------------------------------*/

IF OBJECT_ID('dbo.CAFE_FAVORITE') IS NULL
CREATE TABLE dbo.CAFE_FAVORITE (
    emp_no   varchar(07) NOT NULL,                       -- 사번
    item_cd  varchar(20) NOT NULL,                       -- 메뉴 코드
    reg_dt   datetime    NOT NULL CONSTRAINT DF_CAFE_FAVORITE_reg_dt DEFAULT GETDATE(),
    CONSTRAINT PK_CAFE_FAVORITE PRIMARY KEY (emp_no, item_cd)
);
GO

/* 1) 즐겨찾기 조회: 메뉴 코드 목록 (이름은 화면이 전체 메뉴와 맞춰서 보여 준다) */
IF OBJECT_ID('dbo.CAFE401401AP_R10') IS NOT NULL DROP PROCEDURE dbo.CAFE401401AP_R10;
GO
CREATE PROCEDURE dbo.CAFE401401AP_R10
      @v_id       varchar(07)
AS
    SET NOCOUNT ON
    SELECT item_cd
      FROM dbo.CAFE_FAVORITE
     WHERE emp_no = @v_id
     ORDER BY reg_dt
GO

/* 2) 즐겨찾기 등록 */
IF OBJECT_ID('dbo.CAFE401401AP_A10') IS NOT NULL DROP PROCEDURE dbo.CAFE401401AP_A10;
GO
CREATE PROCEDURE dbo.CAFE401401AP_A10
      @v_id       varchar(07)
    , @v_item_cd  varchar(20)
AS
    SET NOCOUNT ON
    IF ISNULL(@v_id, '') = '' OR ISNULL(@v_item_cd, '') = ''
    BEGIN
        SELECT 1 AS err_yn, '사번 또는 메뉴 코드가 없습니다.' AS err_msg
        RETURN
    END

    IF NOT EXISTS (SELECT 1 FROM dbo.CAFE_FAVORITE WHERE emp_no = @v_id AND item_cd = @v_item_cd)
    BEGIN
        INSERT dbo.CAFE_FAVORITE (emp_no, item_cd) VALUES (@v_id, @v_item_cd)
        IF @@ERROR <> 0
        BEGIN
            SELECT 1 AS err_yn, '즐겨찾기 등록 중 오류가 발생했습니다.' AS err_msg
            RETURN
        END
    END

    SELECT 0 AS err_yn, '즐겨찾기에 담았습니다.' AS err_msg
GO

/* 3) 즐겨찾기 삭제 */
IF OBJECT_ID('dbo.CAFE401401AP_D10') IS NOT NULL DROP PROCEDURE dbo.CAFE401401AP_D10;
GO
CREATE PROCEDURE dbo.CAFE401401AP_D10
      @v_id       varchar(07)
    , @v_item_cd  varchar(20)
AS
    SET NOCOUNT ON
    DELETE dbo.CAFE_FAVORITE WHERE emp_no = @v_id AND item_cd = @v_item_cd
    IF @@ERROR <> 0
    BEGIN
        SELECT 1 AS err_yn, '즐겨찾기 삭제 중 오류가 발생했습니다.' AS err_msg
        RETURN
    END
    SELECT 0 AS err_yn, '즐겨찾기에서 뺐습니다.' AS err_msg
GO

/* 웹 접속 계정에 실행 권한이 필요하면 (계정명은 실제 이름으로) 아래를 실행하세요.
   GRANT EXECUTE ON dbo.CAFE401401AP_R10 TO [웹전용계정];
   GRANT EXECUTE ON dbo.CAFE401401AP_A10 TO [웹전용계정];
   GRANT EXECUTE ON dbo.CAFE401401AP_D10 TO [웹전용계정];
*/
