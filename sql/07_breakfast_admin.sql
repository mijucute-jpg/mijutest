/*----------------------------------------------------------------------*
 *  카페 관리자 화면 "조찬커피 대리 주문" — 참석자 명단 테이블과 프로시저
 *  - 접속하는 DB 에서 SSMS 로 실행하세요. (테이블/프로시저 생성 권한 필요)
 *  - 대리 주문 자체는 06_breakfast_coffee.sql 의 프로시저(하루 1잔 확인) + 기존 주문 프로시저를 그대로 씁니다.
 *    이 파일은 "누가 조찬 참석자인지(명단)"와 "전 직원 검색"만 담당합니다.
 *
 *  ★ 실행 전에 직접 고칠 곳: 아래 1) 전 직원 뷰(CAFE_EMP_V)를 실제 직원 테이블에 맞게 만드세요.
 *    컬럼 이름(emp_no, emp_nm, dept_nm)은 그대로 두고 FROM / WHERE 만 바꾸면 됩니다.
 *    뷰가 없어도 프로시저는 만들어지지만, 뷰를 만들기 전에는 실행할 때 오류가 납니다.
 *----------------------------------------------------------------------*/

/* 안전장치: 같은 이름의 프로시저가 이미 있으면 아무것도 만들지 않고 중단한다. (기존 것을 덮어쓰지 않는다) */
IF OBJECT_ID('dbo.CAFE403001AP_R10') IS NOT NULL OR OBJECT_ID('dbo.CAFE403001AP_R20') IS NOT NULL
   OR OBJECT_ID('dbo.CAFE403001AP_A10') IS NOT NULL
BEGIN
    RAISERROR('같은 이름의 프로시저가 이미 있어 중단합니다. 기존 프로시저를 확인한 뒤 이름을 바꿔서 다시 실행하세요.', 16, 1);
    SET NOEXEC ON;
END
GO

/* 1) 전 직원 조회용 뷰 — 실제 직원 테이블에 맞게 고쳐서 따로 실행하세요. (재직자만 나오게 조건을 넣는 것을 권장)
   CREATE VIEW dbo.CAFE_EMP_V AS
   SELECT emp_no  = RTRIM(사번컬럼)
        , emp_nm  = RTRIM(이름컬럼)
        , dept_nm = RTRIM(부서명컬럼)
     FROM dbo.직원테이블
    WHERE 재직구분컬럼 = '재직값';
*/

/* 2) 조찬 참석자 명단 */
IF OBJECT_ID('dbo.CAFE_BREAKFAST_ROSTER') IS NULL
CREATE TABLE dbo.CAFE_BREAKFAST_ROSTER (
    emp_no   varchar(07) NOT NULL CONSTRAINT PK_CAFE_BREAKFAST_ROSTER PRIMARY KEY,   -- 사번
    reg_by   varchar(07) NULL,                                                       -- 명단에 추가한 관리자 사번
    reg_dt   datetime    NOT NULL CONSTRAINT DF_CAFE_BREAKFAST_ROSTER_reg_dt DEFAULT GETDATE()
);
GO

/* 3) 명단 조회: 명단의 사람들과 오늘 조찬커피 주문 여부 */
CREATE PROCEDURE dbo.CAFE403001AP_R10
      @v_id       varchar(07)          -- 관리자 사번 (API 가 채운다)
AS
    SET NOCOUNT ON
    SELECT e.emp_no, e.emp_nm, e.dept_nm, b.item_cd, b.bill_no
      FROM dbo.CAFE_BREAKFAST_ROSTER r
      JOIN dbo.CAFE_EMP_V e ON e.emp_no = r.emp_no
      LEFT JOIN dbo.CAFE_BREAKFAST b
             ON b.emp_no = r.emp_no
            AND b.ord_dt = CONVERT(varchar(08), GETDATE(), 112)
            AND b.bill_no IS NOT NULL
     ORDER BY e.dept_nm, e.emp_nm
GO

/* 4) 전 직원 검색 (이름 또는 부서, 이미 명단에 있는 사람은 제외, 최대 30명) */
CREATE PROCEDURE dbo.CAFE403001AP_R20
      @v_id       varchar(07)          -- 관리자 사번 (API 가 채운다)
    , @v_q        varchar(20)          -- 검색어
AS
    SET NOCOUNT ON
    SET @v_q = LTRIM(RTRIM(ISNULL(@v_q, '')))
    IF @v_q = '' RETURN

    SELECT TOP 30 e.emp_no, e.emp_nm, e.dept_nm
      FROM dbo.CAFE_EMP_V e
     WHERE (CHARINDEX(@v_q, e.emp_nm) > 0 OR CHARINDEX(@v_q, e.dept_nm) > 0)
       AND NOT EXISTS (SELECT 1 FROM dbo.CAFE_BREAKFAST_ROSTER r WHERE r.emp_no = e.emp_no)
     ORDER BY e.dept_nm, e.emp_nm
GO

/* 5) 명단에 추가 (이미 있으면 그대로 성공) */
CREATE PROCEDURE dbo.CAFE403001AP_A10
      @v_id       varchar(07)          -- 관리자 사번 (API 가 채운다)
    , @v_emp_no   varchar(07)          -- 추가할 사람의 사번
AS
    SET NOCOUNT ON
    IF ISNULL(@v_emp_no, '') = ''
    BEGIN
        SELECT 1 AS err_yn, '사번이 없습니다.' AS err_msg
        RETURN
    END
    IF NOT EXISTS (SELECT 1 FROM dbo.CAFE_EMP_V WHERE emp_no = @v_emp_no)
    BEGIN
        SELECT 1 AS err_yn, '직원 정보를 찾을 수 없습니다.' AS err_msg
        RETURN
    END
    IF NOT EXISTS (SELECT 1 FROM dbo.CAFE_BREAKFAST_ROSTER WHERE emp_no = @v_emp_no)
        INSERT dbo.CAFE_BREAKFAST_ROSTER (emp_no, reg_by) VALUES (@v_emp_no, @v_id)
    SELECT 0 AS err_yn, '명단에 추가했습니다.' AS err_msg
GO

/* 웹 접속 계정에 실행 권한이 필요하면 (계정명은 실제 이름으로) 아래를 실행하세요.
   GRANT EXECUTE ON dbo.CAFE403001AP_R10 TO [웹전용계정];
   GRANT EXECUTE ON dbo.CAFE403001AP_R20 TO [웹전용계정];
   GRANT EXECUTE ON dbo.CAFE403001AP_A10 TO [웹전용계정];
*/

/* 처음 명단을 채우려면 (사번은 실제 값으로)
   INSERT dbo.CAFE_BREAKFAST_ROSTER (emp_no) VALUES ('사번1'), ('사번2');
*/

SET NOEXEC OFF;
GO
