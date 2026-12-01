# Tempus 1987 주문 화면 (HTML 먼저)

- 열기: `index.html` 을 브라우저로 열거나 `python3 -m http.server` 후 접속. 서버 없이 가짜 데이터로 동작 (테스트 로그인: 아무 사번 / 비밀번호 1234).
- 서버 붙이기: `api.js` 맨 위 `CONFIG.MOCK = false`, `BASE` 를 API 주소로. 화면은 `api` 객체만 호출하므로 `app.js` 는 수정할 필요가 없다.

## 서버가 만들어야 할 API (JSON, 로그인 쿠키 사용)
| 메서드 | 경로 | 요청 | 응답 |
|---|---|---|---|
| GET | /api/me | - | `{user:{id,name}\|null}` |
| POST | /api/login | `{id,pw}` | `{user}` (실패 시 401 + `{message}`) |
| POST | /api/logout | - | `{}` |
| GET | /api/menu 또는 /api/menu?q=검색어 | - | `[{id,name,price,popular,category,tone,iced}]` (category: 커피/라떼/에이드·티/스무디, tone: 음료 색 #rrggbb, iced: 차가운 음료 여부. 없으면 기본 갈색) |
| GET | /api/menu/:id/options | - | `[{name,type:'radio'\|'check',items:[{label,price}]}]` |
| GET | /api/cart | - | `[{id,menuId,name,options:[],qty,unitPrice}]` |
| POST | /api/cart | `{menuId,name,options,qty,unitPrice}` | `{}` |
| PATCH | /api/cart/:id | `{qty}` | `{}` |
| DELETE | /api/cart/:id | - | `{}` |
| GET | /api/favorites | - | `[menuId, ...]` (즐겨찾기한 메뉴 id 목록) |
| POST | /api/favorites | `{menuId}` | `{}` |
| DELETE | /api/favorites/:menuId | - | `{}` |
| POST | /api/orders | `{visitId}` | `{orderNo}` |
| GET | /api/orders | - | `[{no,at,items,visit,total}]` |
| GET | /api/visits?q= | - | `[{id,manager,company,visitor}]` |
| POST | /api/visits | `{manager,company,visitor}` | `{}` |

주의: 가격은 서버가 프로시저/DB 기준으로 다시 계산해야 한다 (화면이 보낸 `unitPrice` 를 믿지 말 것).

검색 화면은 전체 메뉴를 한 번 받아 두고 화면에서 바로 걸러 보여준다(입력할 때마다 즉시 반영). 서버의 `?q=` 검색은 사용하지 않는다.

## 서버 (api/, sql/)
실제 DB 연결용 범용 프로시저 호출 API 는 `api/README.md`, 새로 만들 프로시저(로그인 템플릿, 즐겨찾기)는 `sql/` 참고.
