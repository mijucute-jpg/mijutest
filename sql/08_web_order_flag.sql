/*----------------------------------------------------------------------*
 *  웹주문 구분자: 주문 헤더(ac852m)에 "웹에서 접수한 주문" 표시 컬럼(web_yn)을 추가한다.
 *  - 포스에서 들어온 주문은 web_yn 이 비어 있고(NULL), 웹(카페 사이트, 조찬커피, 관리자 대리 주문)에서 접수한 주문은 'Y' 가 된다.
 *  - 주문 헤더를 만드는 기존 프로시저(CAFE401301AP_C10)는 건드리지 않는다.
 *    웹 서버가 주문번호를 받은 직후 아래 CAFE404001AP_U10 을 불러 표시한다.
 *
 *  ★ 실행 전에 꼭 확인하세요 (ERP 테이블을 바꾸는 작업입니다)
 *    1) 가능하면 테스트 DB 에서 먼저 실행해 포스/ERP 프로그램이 정상인지 확인하세요.
 *    2) 컬럼은 테이블 맨 끝에 NULL 허용으로 추가됩니다. 데이터는 그대로이고 보통 즉시 끝납니다.
 *    3) 포스/VB 프로그램 중 컬럼 이름 없이 값만 나열해 넣는 방식("INSERT INTO ac852m VALUES (...)")이 있으면
 *       컬럼이 늘어나 오류가 날 수 있습니다. 소스에서 ac852m 에 INSERT 하는 곳이 컬럼 이름을 적는지 먼저 확인하세요.
 *       (컬럼 이름을 적는 INSERT, SELECT, UPDATE 는 영향이 없습니다.)
 *    4) 웹 서버는 이 프로시저가 아직 없으면 표시를 건너뛰고 주문은 그대로 진행합니다. (순서: SQL 먼저, 배포 나중이 안전)
 *----------------------------------------------------------------------*/

/* 안전장치: 같은 이름의 프로시저가 이미 있으면 아무것도 만들지 않고 중단한다. (기존 것을 덮어쓰지 않는다) */
IF OBJECT_ID('dbo.CAFE404001AP_U10') IS NOT NULL
BEGIN
    RAISERROR('같은 이름의 프로시저가 이미 있어 중단합니다. 기존 프로시저를 확인한 뒤 이름을 바꿔서 다시 실행하세요.', 16, 1);
    SET NOEXEC ON;
END
GO

/* 1) 웹주문 구분 컬럼 추가 (이미 있으면 건너뜀) */
IF COL_LENGTH('dbo.ac852m', 'web_yn') IS NULL
    ALTER TABLE dbo.ac852m ADD web_yn char(1) NULL;   -- 'Y' = 웹에서 접수한 주문, NULL = 그 밖(포스 등)
GO

/* 2) 웹주문 표시: 웹 서버가 주문번호를 받은 직후 부른다. */
CREATE PROCEDURE dbo.CAFE404001AP_U10
      @v_id       varchar(07)          -- 주문한 사람의 사번
    , @v_bill_no  varchar(20)          -- 주문번호
AS
    SET NOCOUNT ON
    IF ISNULL(@v_id, '') = '' OR ISNULL(@v_bill_no, '') = ''
    BEGIN
        SELECT 1 AS err_yn, '사번 또는 주문번호가 없습니다.' AS err_msg
        RETURN
    END

    UPDATE dbo.ac852m SET web_yn = 'Y' WHERE bill_no = @v_bill_no AND emp_no = @v_id
    IF @@ROWCOUNT = 0
    BEGIN
        SELECT 1 AS err_yn, '주문 헤더를 찾을 수 없습니다.' AS err_msg
        RETURN
    END
    SELECT 0 AS err_yn, '웹주문으로 표시했습니다.' AS err_msg
GO

/* 웹 접속 계정에 실행 권한이 필요하면 (계정명은 실제 이름으로) 아래를 실행하세요.
   GRANT EXECUTE ON dbo.CAFE404001AP_U10 TO [웹전용계정];
*/

/* 이미 들어 있는 웹주문에도 표시하려면 (선택) — 주문내역 조회가 ord_cls='20' 을 웹주문으로 보고 있으므로 같은 기준으로 채웁니다.
   데이터가 많으면 업무 시간 밖에 실행하세요.
   UPDATE dbo.ac852m SET web_yn = 'Y' WHERE ord_cls = '20' AND web_yn IS NULL;
*/

/* 확인: 웹주문 / 그 밖 주문 건수
   SELECT ISNULL(web_yn, '-') AS web_yn, COUNT(*) AS cnt FROM dbo.ac852m GROUP BY web_yn;
*/

SET NOEXEC OFF;
GO
