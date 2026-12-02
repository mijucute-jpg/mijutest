/*----------------------------------------------------------------------*
 *  카페 웹주문 주문내역 조회 — 새로 만드는 조회 전용 프로시저
 *  - 기존 주문 테이블(ac852m 헤더, ac853m 상세, ac851m 메뉴)을 읽기만 합니다.
 *  - 사번(@v_id)은 API 가 로그인한 사번으로 채웁니다. (본인 주문만 조회)
 *  - 최근 30일의 웹주문(ord_cls='20')만, 상세가 있는 주문만 돌려줍니다.
 *  - 메뉴 이름 컬럼이 item_nm 이 아니면 'Invalid column name' 오류가 납니다.
 *    그 경우 아래 m.item_nm 을 실제 컬럼명으로 바꿔서 다시 실행하세요.
 *----------------------------------------------------------------------*/
/* 안전장치: 같은 이름의 프로시저가 이미 있으면 아무것도 만들지 않고 중단한다. (기존 것을 덮어쓰지 않는다) */
IF OBJECT_ID('dbo.CAFE401501AP_R10') IS NOT NULL
BEGIN
    RAISERROR('같은 이름의 프로시저가 이미 있어 중단합니다. 기존 프로시저를 확인한 뒤 이름을 바꿔서 다시 실행하세요.', 16, 1);
    SET NOEXEC ON;
END
GO
CREATE PROCEDURE dbo.CAFE401501AP_R10
      @v_id       varchar(07)
AS
    SET NOCOUNT ON

    SELECT  h.bill_no
          , h.bill_dt
          , h.reg_dt                 AS bill_reg_dt
          , ISNULL(h.bill_amt, 0)    AS bill_amt
          , h.bill_stat
          , d.bill_sq
          , d.item_cd
          , m.item_nm
          , d.qty
          , d.opt1, d.opt2, d.opt3, d.opt4, d.opt5
      FROM dbo.ac852m h
     INNER JOIN dbo.ac853m d ON d.bill_no = h.bill_no
      LEFT JOIN dbo.ac851m m ON m.item_cd = d.item_cd
     WHERE h.emp_no  = @v_id
       AND h.ord_cls = '20'
       AND h.bill_dt >= CONVERT(varchar(08), DATEADD(day, -30, GETDATE()), 112)
     ORDER BY h.bill_no DESC, d.bill_sq
GO

/* 웹 접속 계정에 실행 권한이 필요하면 (계정명은 실제 이름으로)
   GRANT EXECUTE ON dbo.CAFE401501AP_R10 TO [웹전용계정];
*/

SET NOEXEC OFF;
GO
