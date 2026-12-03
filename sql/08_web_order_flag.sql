/*----------------------------------------------------------------------*
 *  웹주문 구분자: 주문 헤더(ac852m)의 web_yn 컬럼
 *  - 웹에서 접수한 주문(카페 사이트, 조찬커피, 관리자 대리 주문)은 'Y', 포스 등 그 밖의 주문은 비어 있음(NULL)으로 구분한다.
 *  - 값은 주문 헤더를 만드는 CAFE401301AP_C10 이 직접 넣는다. (웹 서버 코드는 이 값을 따로 쓰지 않는다)
 *
 *  ★ 실행 전에 확인하세요 (ERP 테이블을 바꾸는 작업입니다)
 *    포스/VB 프로그램 중 컬럼 이름 없이 값만 나열해 넣는 방식("INSERT INTO ac852m VALUES (...)")이 있으면
 *    컬럼이 늘어나 오류가 날 수 있습니다. 컬럼 이름을 적는 INSERT, SELECT, UPDATE 는 영향이 없습니다.
 *----------------------------------------------------------------------*/

/* 1) 웹주문 구분 컬럼 추가 (이미 있으면 건너뜀) */
IF COL_LENGTH('dbo.ac852m', 'web_yn') IS NULL
    ALTER TABLE dbo.ac852m ADD web_yn varchar(1) NULL;   -- 'Y' = 웹에서 접수한 주문, NULL = 그 밖(포스 등)
GO

/* 2) CAFE401301AP_C10 에서 값 넣기 — C10 안에서 ac852m 헤더를 INSERT 하는 문장에 web_yn 컬럼과 'Y' 를 추가하세요.
      예) INSERT INTO dbo.ac852m ( ..., web_yn ) VALUES ( ..., 'Y' )
      (C10 을 포스 쪽에서도 부르는 경우에는 그쪽이 'Y' 로 저장되지 않도록 조건을 두세요.)
*/

/* 3) 이미 들어 있는 웹주문에도 표시하려면 (선택) — 주문내역 조회가 ord_cls='20' 을 웹주문으로 보고 있으므로 같은 기준으로 채웁니다.
      데이터가 많으면 업무 시간 밖에 실행하세요.
   UPDATE dbo.ac852m SET web_yn = 'Y' WHERE ord_cls = '20' AND web_yn IS NULL;
*/

/* 확인: 웹주문 / 그 밖 주문 건수
   SELECT ISNULL(web_yn, '-') AS web_yn, COUNT(*) AS cnt FROM dbo.ac852m GROUP BY web_yn;
*/
