# 사건 수첩

GitHub Pages에서 열리는 한국어 개인 수첩입니다. 발급받은 초대 링크를 열고 비밀번호를 입력하면 본문과 출처를 읽을 수 있습니다. ‘수첩 잠그기’를 누르면 열린 기록을 닫습니다.

## 배포

GitHub Pages의 게시 원본은 `main` 브랜치의 `/docs` 폴더입니다. 사이트 주소는 [사건 수첩](https://emptypizza.github.io/bananamilk/)입니다.

## 본문 갱신

관리자는 저장소 밖에 원본 JSON을 보관합니다. 최상위에 `title`과 `sections`가 있으며 각 섹션에 `title`과 `items`를 둡니다. 항목은 `title`, `text`와 선택적인 출처 주소 `url`, 링크 이름 `linkLabel`을 지원합니다.

기존 수첩의 비공개 `NOTEBOOK_SEED`(32바이트 base64url)와 `NOTEBOOK_PIN`을 로컬 환경에 설정한 뒤 실행합니다.

```sh
node scripts/seal.mjs /path/to/private/notebook.json docs/notebook.enc.json
```

스크립트는 갱신할 때마다 새 salt와 IV를 생성합니다. 브라우저는 PBKDF2-SHA256과 AES-256-GCM으로 본문을 엽니다. 공개 저장소에는 화면 코드와 암호문만 게시합니다. 초대 주소는 열쇠를 포함하므로 개인적으로 보관하세요.
