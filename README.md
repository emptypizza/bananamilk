# 사건 수첩

GitHub Pages에서 열리는 한국어 개인 수첩입니다. 사이트에서 비밀번호를 입력하면 본문과 출처를 읽을 수 있습니다. ‘수첩 잠그기’를 누르거나 새로고침하면 다시 비밀번호를 입력해야 합니다.

## 배포

GitHub Pages의 게시 원본은 `main` 브랜치의 `/docs` 폴더입니다. 사이트 주소는 [사건 수첩](https://emptypizza.github.io/bananamilk/)입니다.

인증 서버는 HTTPS `POST /unlock`의 일반 텍스트 본문으로 비밀번호를 받습니다. 인증에 성공하면 `{"seed":"…"}`, 비밀번호가 틀리면 HTTP 401, 재시도가 제한되면 HTTP 429를 반환합니다. 인증 응답에는 `Cache-Control: no-store`를 설정하고 Pages 사이트의 출처에서 응답을 읽을 수 있도록 CORS를 구성합니다.

인증 주소를 변경할 때는 `docs/config.js`의 `unlockEndpoint`와 `docs/index.html`의 `connect-src`를 함께 갱신합니다. 브라우저가 새 스크립트를 받도록 HTML에 적힌 스크립트 버전도 올립니다.

## 본문 갱신

관리자는 저장소 밖에 원본 JSON을 보관합니다. 최상위에 `title`과 `sections`가 있으며 각 섹션에 `title`과 `items`를 둡니다. 항목은 `title`, `text`와 선택적인 출처 주소 `url`, 링크 이름 `linkLabel`을 지원합니다.

기존 수첩의 비공개 `NOTEBOOK_SEED`(32바이트 base64url)와 `NOTEBOOK_PIN`을 로컬 환경에 설정한 뒤 실행합니다.

```sh
node scripts/seal.mjs /path/to/private/notebook.json docs/notebook.enc.json
```

스크립트는 갱신할 때마다 새 salt와 IV를 생성합니다. 브라우저는 인증 서버에서 받은 열쇠와 입력한 비밀번호로 PBKDF2-SHA256 키를 유도하고 AES-256-GCM으로 본문을 엽니다. 두 값 모두 현재 요청에서만 사용합니다. 이전 초대 주소의 비밀 조각과 예전 버전이 탭에 보관한 열쇠는 페이지를 열 때 지웁니다.
