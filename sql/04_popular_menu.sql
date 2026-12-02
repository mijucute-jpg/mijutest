/*----------------------------------------------------------------------*
 *  카페 웹주문 인기메뉴(새 사이트 첫 화면) — 새로 만드는 조회 전용 프로시저
 *  - 최근 90일 판매 수량(ac822m) 합계가 많은 순서로 상위 12개
 *  - 사용 중(USE_YN='1')인 메뉴만, 이름이 '└' 로 시작하는 옵션 항목은 제외
 *  - 최근 판매가 적어 12개가 안 되면 나머지는 메뉴 정렬(sort) 순서로 채웁니다.
 *  - 기존 프로시저(CAFE401101AP_R10 등)는 건드리지 않습니다.
 *----------------------------------------------------------------------*/
/* 안전장치: 같은 이름의 프로시저가 이미 있으면 아무것도 만들지 않고 중단한다. (기존 것을 덮어쓰지 않는다) */
IF OBJECT_ID('dbo.CAFE401701AP_R10') IS NOT NULL
BEGIN
    RAISERROR('같은 이름의 프로시저가 이미 있어 중단합니다. 기존 프로시저를 확인한 뒤 이름을 바꿔서 다시 실행하세요.', 16, 1);
    SET NOEXEC ON;
END
GO

CREATE PROCEDURE dbo.CAFE401701AP_R10
AS
    SET NOCOUNT ON

    SELECT TOP 12
           m.item_cd
         , m.item_nm
         , ISNULL(s.qty_sum, 0) AS qty_sum
      FROM dbo.ac851m m
      LEFT JOIN (SELECT product_nm, SUM(qty) AS qty_sum
                   FROM dbo.ac822m
                  WHERE dt >= CONVERT(varchar(08), DATEADD(day, -90, GETDATE()), 112)
                  GROUP BY product_nm) s
        ON s.product_nm = m.item_nm
     WHERE m.USE_YN = '1'
       AND m.item_nm NOT LIKE '└%'
     ORDER BY ISNULL(s.qty_sum, 0) DESC, m.[sort], m.item_cd
GO

/* 웹 접속 계정에 실행 권한이 필요하면 (계정명은 실제 이름으로)
   GRANT EXECUTE ON dbo.CAFE401701AP_R10 TO [웹전용계정];
*/

SET NOEXEC OFF;
GO
