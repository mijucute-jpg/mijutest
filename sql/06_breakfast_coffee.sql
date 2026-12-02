/*----------------------------------------------------------------------*
 *  카페 웹주문 "조찬커피" (하루 1잔) — 새로 만드는 테이블과 프로시저
 *  - 접속하는 DB 에서 SSMS 로 실행하세요. (테이블/프로시저 생성 권한 필요)
 *  - 하루 1잔 제한은 DB 의 기본키(사번 + 일자)로 막습니다. 화면/API 를 거치지 않아도 중복 주문이 안 됩니다.
 *  - 주문 자체(주문번호 발급, 상세 저장)는 기존 CAFE401301AP_C10 / A10 을 그대로 씁니다.
 *    이 파일의 프로시저는 "오늘 이미 주문했는지"를 확인하고 기록하는 역할만 합니다.
 *  - 주문 흐름 (API 가 순서대로 호출):
 *      A10 (오늘 자리 잡기, 이미 주문했으면 오류) → 기존 C10/A10 으로 주문 → U10 (주문번호 연결, 구분자 표시)
 *      중간에 실패하면 D10 으로 자리 잡은 것을 풀어 다시 주문할 수 있게 합니다.
 *  - 사번(@v_id)은 API 가 로그인한 사번으로 채웁니다. (화면에서 보낸 값은 무시)
 *
 *  ★ 직접 고칠 곳은 아래 U10 프로시저의 "조찬커피 구분자" 부분입니다. (주석 처리되어 있음)
 *    고치지 않아도 주문과 하루 1잔 제한은 동작하고, 구분자만 표시되지 않습니다.
 *----------------------------------------------------------------------*/

/* 안전장치: 같은 이름의 프로시저가 이미 있으면 아무것도 만들지 않고 중단한다. (기존 것을 덮어쓰지 않는다) */
IF OBJECT_ID('dbo.CAFE402001AP_R10') IS NOT NULL OR OBJECT_ID('dbo.CAFE402001AP_A10') IS NOT NULL
   OR OBJECT_ID('dbo.CAFE402001AP_U10') IS NOT NULL OR OBJECT_ID('dbo.CAFE402001AP_D10') IS NOT NULL
BEGIN
    RAISERROR('같은 이름의 프로시저가 이미 있어 중단합니다. 기존 프로시저를 확인한 뒤 이름을 바꿔서 다시 실행하세요.', 16, 1);
    SET NOEXEC ON;
END
GO

IF OBJECT_ID('dbo.CAFE_BREAKFAST') IS NULL
CREATE TABLE dbo.CAFE_BREAKFAST (
    emp_no   varchar(07) NOT NULL,                       -- 사번
    ord_dt   varchar(08) NOT NULL,                       -- 주문 일자 (yyyymmdd)
    item_cd  varchar(20) NOT NULL,                       -- 주문한 메뉴 코드
    bill_no  varchar(20) NULL,                           -- 주문번호 (주문이 끝나면 U10 이 채운다. NULL 이면 처리 중)
    reg_dt   datetime    NOT NULL CONSTRAINT DF_CAFE_BREAKFAST_reg_dt DEFAULT GETDATE(),
    CONSTRAINT PK_CAFE_BREAKFAST PRIMARY KEY (emp_no, ord_dt)   -- 하루 1잔
);
GO

/* 1) 오늘 조찬커피 주문 조회: 주문이 끝난 건만 돌려준다. (없으면 결과 0행) */
CREATE PROCEDURE dbo.CAFE402001AP_R10
      @v_id       varchar(07)
AS
    SET NOCOUNT ON
    SELECT item_cd, bill_no
      FROM dbo.CAFE_BREAKFAST
     WHERE emp_no  = @v_id
       AND ord_dt  = CONVERT(varchar(08), GETDATE(), 112)
       AND bill_no IS NOT NULL
GO

/* 2) 오늘 자리 잡기: 오늘 이미 주문했으면 오류. 주문 전에 호출한다. */
CREATE PROCEDURE dbo.CAFE402001AP_A10
      @v_id       varchar(07)
    , @v_item_cd  varchar(20)
AS
    SET NOCOUNT ON
    DECLARE @today varchar(08)
    SET @today = CONVERT(varchar(08), GETDATE(), 112)

    IF ISNULL(@v_id, '') = '' OR ISNULL(@v_item_cd, '') = ''
    BEGIN
        SELECT 1 AS err_yn, '사번 또는 메뉴 코드가 없습니다.' AS err_msg
        RETURN
    END

    IF NOT EXISTS (SELECT 1 FROM dbo.ac851m WHERE item_cd = @v_item_cd AND USE_YN = '1')
    BEGIN
        SELECT 1 AS err_yn, '사용할 수 없는 메뉴입니다.' AS err_msg
        RETURN
    END

    /* 이전 시도가 중간에 끊겨 2분 넘게 "처리 중"으로 남은 기록은 치운다. */
    DELETE dbo.CAFE_BREAKFAST
     WHERE emp_no = @v_id AND ord_dt = @today AND bill_no IS NULL
       AND reg_dt < DATEADD(minute, -2, GETDATE())

    IF EXISTS (SELECT 1 FROM dbo.CAFE_BREAKFAST WHERE emp_no = @v_id AND ord_dt = @today AND bill_no IS NOT NULL)
    BEGIN
        SELECT 1 AS err_yn, '오늘은 이미 조찬커피를 주문하셨습니다.' AS err_msg
        RETURN
    END

    BEGIN TRY
        INSERT dbo.CAFE_BREAKFAST (emp_no, ord_dt, item_cd) VALUES (@v_id, @today, @v_item_cd)
    END TRY
    BEGIN CATCH
        /* 동시에 두 번 눌렀을 때 기본키 중복으로 여기로 온다. */
        SELECT 1 AS err_yn, '주문을 처리 중입니다. 잠시 후 다시 확인하세요.' AS err_msg
        RETURN
    END CATCH

    SELECT 0 AS err_yn, '조찬커피를 접수합니다.' AS err_msg
GO

/* 3) 주문 완료 기록: 기존 주문(C10/A10)이 끝난 뒤 주문번호를 연결하고 구분자를 표시한다. */
CREATE PROCEDURE dbo.CAFE402001AP_U10
      @v_id       varchar(07)
    , @v_bill_no  varchar(20)
AS
    SET NOCOUNT ON
    IF ISNULL(@v_id, '') = '' OR ISNULL(@v_bill_no, '') = ''
    BEGIN
        SELECT 1 AS err_yn, '사번 또는 주문번호가 없습니다.' AS err_msg
        RETURN
    END

    UPDATE dbo.CAFE_BREAKFAST
       SET bill_no = @v_bill_no
     WHERE emp_no  = @v_id
       AND ord_dt  = CONVERT(varchar(08), GETDATE(), 112)
       AND bill_no IS NULL
    IF @@ROWCOUNT = 0
    BEGIN
        SELECT 1 AS err_yn, '조찬커피 접수 기록이 없습니다.' AS err_msg
        RETURN
    END

    /* ★ 조찬커피 구분자: 주문 헤더(ac852m)의 구분 컬럼과 값을 실제 것으로 바꿔서 주석을 풀어 주세요.
          예) UPDATE dbo.ac852m SET <구분컬럼> = '<조찬커피 구분값>' WHERE bill_no = @v_bill_no AND emp_no = @v_id
       ※ 구분 컬럼이 ord_cls(웹주문='20')라면 값을 바꾸는 순간 03_order_history.sql 의 조건(ord_cls='20')에
          걸려 "주문내역"에서 빠집니다. 그 경우 03 프로시저의 조건도 함께 고쳐 주세요. */
    -- UPDATE dbo.ac852m SET 구분컬럼 = '조찬커피구분값' WHERE bill_no = @v_bill_no AND emp_no = @v_id

    SELECT 0 AS err_yn, '조찬커피를 주문했습니다.' AS err_msg
GO

/* 4) 자리 풀기: 주문이 실패했을 때 API 가 호출한다. (처리 중인 기록만 지운다. 주문이 끝난 건은 지우지 않는다) */
CREATE PROCEDURE dbo.CAFE402001AP_D10
      @v_id       varchar(07)
AS
    SET NOCOUNT ON
    DELETE dbo.CAFE_BREAKFAST
     WHERE emp_no  = @v_id
       AND ord_dt  = CONVERT(varchar(08), GETDATE(), 112)
       AND bill_no IS NULL
    SELECT 0 AS err_yn, '처리했습니다.' AS err_msg
GO

/* 웹 접속 계정에 실행 권한이 필요하면 (계정명은 실제 이름으로) 아래를 실행하세요.
   GRANT EXECUTE ON dbo.CAFE402001AP_R10 TO [웹전용계정];
   GRANT EXECUTE ON dbo.CAFE402001AP_A10 TO [웹전용계정];
   GRANT EXECUTE ON dbo.CAFE402001AP_U10 TO [웹전용계정];
   GRANT EXECUTE ON dbo.CAFE402001AP_D10 TO [웹전용계정];
*/

/* 조찬커피로 쓸 메뉴 코드 찾기 (아이스 / 따뜻한 아메리카노 코드를 appsettings 에 적습니다)
   SELECT item_cd, item_nm, uprice FROM dbo.ac851m WHERE USE_YN = '1' AND item_nm LIKE '%아메리카노%' ORDER BY [sort], item_cd;
*/

SET NOEXEC OFF;
GO
