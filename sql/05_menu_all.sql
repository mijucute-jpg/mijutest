/*----------------------------------------------------------------------*
 *  카페 웹주문 전체 메뉴(분류·단가 포함) — 새로 만드는 조회 전용 프로시저
 *  - 새 사이트의 분류 버튼/검색/즐겨찾기에서 사용 중인 모든 메뉴를 보여 주기 위한 것
 *  - 메뉴 마스터(ac851m)에서 사용 중(USE_YN='1')인 메뉴를 정렬(sort) 순서로,
 *    이름이 '└' 로 시작하는 옵션 항목은 제외합니다.
 *  - 기존 프로시저는 건드리지 않습니다.
 *----------------------------------------------------------------------*/
/* 안전장치: 같은 이름의 프로시저가 이미 있으면 아무것도 만들지 않고 중단한다. (기존 것을 덮어쓰지 않는다) */
IF OBJECT_ID('dbo.CAFE401801AP_R10') IS NOT NULL
BEGIN
    RAISERROR('같은 이름의 프로시저가 이미 있어 중단합니다. 기존 프로시저를 확인한 뒤 이름을 바꿔서 다시 실행하세요.', 16, 1);
    SET NOEXEC ON;
END
GO

CREATE PROCEDURE dbo.CAFE401801AP_R10
AS
    SET NOCOUNT ON

    SELECT m.ITEM_CD     AS item_cd
         , m.ITEM_NM     AS item_nm
         , m.ITEM_GROUP  AS item_group
         , m.UPRICE      AS uprice
      FROM dbo.ac851m m
     WHERE m.USE_YN = '1'
       AND m.ITEM_NM NOT LIKE '└%'
     ORDER BY m.[SORT], m.ITEM_CD
GO

/* 웹 접속 계정에 실행 권한이 필요하면 (계정명은 실제 이름으로)
   GRANT EXECUTE ON dbo.CAFE401801AP_R10 TO [웹전용계정];
*/

SET NOEXEC OFF;
GO
