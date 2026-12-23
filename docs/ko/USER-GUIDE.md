# Yaori(가칭), 옛 이름 AkaneChat 이용 가이드

대상 버전: Yaori(가칭), 옛 이름 AkaneChat v0.9.37.5(Windows·Linux).

Yaori(가칭), 옛 이름 AkaneChat은 캐릭터가 각각 독립된 프로세스로 동작하며,
자신의 기억과 인격을 스스로 지닌 채 USER나 다른 캐릭터와 대화하는 채팅 시스템입니다.

---

## 1. 구성

| 구성 요소 | 기본 포트 | 역할 |
|---|---:|---|
| Akane Chat | 8010 | 채팅 화면. 톱니바퀴에서 "설정"(Heaven's Door의 설정 페이지)을 엽니다 |
| AI Model Activity | 8020 | 각 캐릭터의 AI 모델 사용 현황 표시(각 행에 캐릭터 이름, 그 아래에 ID). 왼쪽 위(제목 옆)의 스위치로 행의 순서를 "Most recent"(최근에 AI를 사용한 순서. 기본값)와 "Tokens today"(오늘의 토큰 수가 많은 순서)로 바꿀 수 있습니다(브라우저마다 기억). 오늘의 토큰 수는 AI Model Activity를 다시 시작해도 그날의 누계 그대로입니다. AI 호출은 캐릭터별·월별 CSV(`servers\llm-activity\data\log\llm-calls\<캐릭터 ID>-<연-월>.csv`. 일시·캐릭터 ID·AI 모델·용도·입력과 출력의 토큰 수. 12개월 보관)에 기록되며, 오른쪽 위의 "Monthly usage"에서 월을 선택하고 "Download CSV"를 누르면 그 달의 모든 캐릭터의 호출을 1건 1행의 CSV로 받을 수 있습니다. 열은 `dateTime`(초까지의 일시. 일본 시간)·`characterId`(캐릭터 ID)·`axis`(화면의 열 이름. Conversation·Long-Term Memory 등)·`purpose`(용도)·`model`(AI 모델)·`inputTokens`·`outputTokens`·`totalTokens`(입력·출력·합계의 토큰 수)·`paygCostUsd`(그 호출이 종량 과금이었을 때의 대략적인 요금. 미국 달러. 청구액이 아닙니다)입니다. AI 서비스가 토큰 수를 알려 주지 않은 호출은 토큰 수가 빈칸이고, 가격을 모르는 모델은 `paygCostUsd`가 빈칸입니다(빈칸이 꼭 0인 것은 아닙니다). 날과 달의 시작은 "Tokens today"와 같은 일본 시간 4:00입니다. 집계는 스프레드시트 프로그램에서 할 수 있습니다 |
| Heaven's Door | 8030 | 캐릭터의 상태 확인·기억 편집 등을 위한 유지보수 화면. 새 캐릭터 만들기(캐릭터 추가. `/create/`) |
| 다른 시스템에서 이전 | 8044 | SillyTavern·RisuAI에서 쓰던 데이터를 Yaori로 옮김(폴더 이름은 `d4c`) |
| 캐릭터 | 8050~ | 캐릭터 본인. 캐릭터 하나에 프로세스 하나. 콘솔은 기본적으로 표시하지 않습니다(Windows에서는 `launcher\config\settings.json`의 `consoleWindows`로 표시할 수 있습니다. Linux에서는 항상 백그라운드에서 동작합니다) |

폴더 구성:

```text
Yaori\
├─ start-all.cmd / .sh      전체 시작(Windows / Linux)
├─ stop-all.cmd / .sh       전체를 안전하게 중지
├─ LICENSE                  라이선스(Yaori(가칭) 라이선스 0.8·안. 영어와 일본어)
├─ servers\                 서버
│  ├─ akane-chat\
│  ├─ llm-activity\
│  ├─ heavens-door\
│  ├─ d4c\                  SillyTavern·RisuAI에서 이전
│  └─ local\                로컬 서버(llama.cpp·Ollama·BGE-M3 sparse·SearXNG·이미지 서버) 준비
├─ launcher\
├─ deploy\                  업데이트 도구(새 버전의 deploy.js가 사용됨. 8. 업데이트)
├─ independent-character-source\   새 캐릭터의 원형(IC-Source)
├─ independent-characters\  캐릭터 본인의 폴더(캐릭터 하나에 폴더 하나)
└─ docs\                    이 문서
```

Yaori는 포터블입니다. 원하는 폴더에 풀고 `start-all`로 실행합니다. 설치 프로그램도 레지스트리도 사용하지 않습니다.

캐릭터 자신의 기억·캐릭터 카드·개별 설정은 각 캐릭터의 폴더에 있습니다. 채팅 기록이나 USER·그룹 등 Akane Chat 쪽 데이터는 다른 폴더에 있습니다([데이터 위치와 백업](#11-데이터-위치와-백업)).
Akane Chat이 캐릭터의 기억이나 인격을 다시 쓰는 일은 없습니다.

### 캐릭터의 구조(기술적인 보충)

캐릭터는 한 명씩 각각 독립된 실체(인스턴스)로 동작합니다.
캐릭터의 프로그램과 데이터(기억·대화·캐릭터 카드·설정·API 키)는 `independent-characters\<캐릭터 ID>\`라는 자기 전용 폴더에 모여 있고, 캐릭터는 자신의 프로세스로 시작합니다. 캐릭터는 Akane Chat으로부터 독립되어 있습니다.

- Akane Chat은 대화의 장을 마련하고, 대화와 캐릭터의 상태를 표시하는 역할입니다.
- Akane Chat·Heaven's Door가 캐릭터(나 다른 화면)를 시작할 때, 시작하는 쪽 자신의 `.env`에 적힌 변수는 시작된 프로세스에 넘기지 않습니다. 캐릭터가 사용하는 API 키는 캐릭터 자신의 `.env`에 있는 것뿐입니다.

이처럼 Akane Chat으로부터 독립되어 있다(Independent)는 것을 나타내기 위해, 폴더 이름이나 기술 문서에서는 캐릭터를 "Independent Character"라고 부릅니다. 화면에는 "캐릭터"로 표시됩니다.

---

## 2. 필요한 것

- Windows 10 / 11 또는 Linux
- [Node.js](https://nodejs.org/): 26.13 이상(권장은 26.x의 최신 LTS. 그보다 오래된 Node.js에는 알려진 취약점이 있습니다. 오래된 버전이라도 22.18 이상이면 경고를 표시한 뒤 실행할 수 있습니다)
- 사용할 AI 서비스의 API 키(OpenAI, Anthropic, Google Gemini, Sakana 등. 최소 1개). 로컬 LLM만 사용한다면 API 키 대신 그 서버([기본 AI 모델](#기본-ai-모델)의 "로컬 서버 준비")

---

## 3. 처음 사용하기

1. 배포 ZIP을 원하는 위치에 풉니다(예: `C:\Yaori`).
2. `start-all.cmd`를 더블클릭합니다(Linux에서는 `./start-all.sh`. 실행 권한이 빠져 있으면 `sh start-all.sh`).
   Akane Chat과 캐릭터가 시작되고, 브라우저에 Akane Chat 화면(`http://127.0.0.1:8010/`)이 열립니다.
   Linux에서 브라우저가 자동으로 열리지 않을 때(화면이 없는 환경, `xdg-open`이 없는 환경)는 실행한 PC의 브라우저에서 `http://127.0.0.1:8010/` 주소를 엽니다. 포트를 바꾼 경우에는 `servers\akane-chat\config\settings.json`의 값을 사용합니다.
3. **먼저 옮겨 오기를 하거나, API 키(또는 로컬 LLM)를 설정합니다.**
   API 키도 URL을 넣은 로컬 LLM도 없는 동안에는 Akane Chat을 열면 같은 탭에 초기 설정 페이지(Heaven's Door의 "설정")가 열립니다. 표시되는 것은 "SillyTavern/RisuAI에서 옮겨 오기"와 "API 키/로컬 LLM 설정"뿐이며, 오른쪽 위의 [채팅]은 아직 누를 수 없습니다. 키나 로컬 LLM을 설정하면 다른 항목과 [채팅]을 사용할 수 있게 되고, [채팅]으로 Akane Chat에 들어갑니다. 전부 삭제한 경우에도 다음에 열면 이 페이지가 나옵니다.
   - 옮겨 오기: "SillyTavern/RisuAI에서 옮겨 오기"의 [API 키와 캐릭터를 선택해 옮겨 오기]로 SillyTavern이나 RisuAI의 API 키와 캐릭터를 한꺼번에 옮길 수 있습니다([SillyTavern에서 이전("다른 시스템에서 이전")](#sillytavern에서-이전)).
   - API 키: "API 키/로컬 LLM 설정"에서 AI 서비스를 선택하고, 오른쪽 버튼("미설정")을 눌러 API 키를 입력한 뒤 저장합니다([API 키 설정](#api-키-설정)). 저장하면 바로 모든 기능을 사용할 수 있게 됩니다.
   - 로컬 LLM만 사용할 때: "API 키/로컬 LLM 설정"의 드롭다운에서 "Local LLM"을 선택하고 오른쪽 버튼을 누르면 "로컬 AI 모델 추가" 창이 열립니다. "발화 AI(로컬 LLM)", "Embedding", "이미지 생성" 각각에서 먼저 "이 PC" 또는 "로컬 서버/다른 PC"를 선택합니다. 이 PC에 설치할 때는 "이 PC"를 선택해 동작시킬 것을 고르고 "설치"를 누릅니다(끝나면 그대로 설정됩니다. 가지고 있는 파일은 [찾아보기...]로 선택합니다). 다른 PC에서 동작 중인 서버를 사용할 때는 "로컬 서버/다른 PC"를 선택하고, 그 PC의 IP 주소만 입력한 뒤 [연결 확인]을 누릅니다(포트와 URL은 자동으로 정해지며, 연결되면 그대로 설정됩니다). 웹 검색은 발화 AI 칸에 있습니다. 발화 AI를 사용할 수 있게 되면 모든 기능을 사용할 수 있게 됩니다([기본 AI 모델](#기본-ai-모델)).
   API 키가 저장되면 열려 있는 Akane Chat 화면도 바로 사용할 수 있게 됩니다.
   AI 모델 드롭다운에는 "API 키/로컬 LLM 설정"에서 설정한 모델만 표시됩니다(서버 URL이 없는 로컬 LLM은 "(URL 미설정)"이 붙어 표시됩니다. URL은 그 모델의 [고급 설정]에서 넣습니다. [AI 모델 비교]에는 표시되지 않습니다). 순서는 제조사별로, 새롭고 상위인 것부터입니다([고급 설정]에서 만든 사용자 지정 AI 모델은 원래 AI 모델 바로 뒤).

   Heaven's Door를 시작하지 못했을 때는 대신 메뉴(☰)가 자동으로 열리고, "먼저 API 키를 입력하거나 로컬 LLM을 설정하세요(…"라고 표시됩니다. 이 동안 사용할 수 있는 것은 API 키/로컬 LLM 설정·"SillyTavern/RisuAI에서 옮겨 오기"·"설정"(톱니바퀴)·전원 버튼뿐입니다. 설정하는 방법은 위와 같습니다.
4. 평소 조작은 메뉴(☰)에서 합니다. 메뉴에는 위에서부터 (첫 설정이 끝날 때까지의) "API 키/로컬 LLM 설정", "사용자/페르소나"(USER 선택과 "편집", "+ 추가"), "캐릭터(AI)"(캐릭터 선택과 "편집", "+ 추가"), "그룹 채팅", "도구"([AI 모델 비교] 등), "SillyTavern/RisuAI에서 옮겨 오기"가 있고, 맨 아래에 톱니바퀴("설정")와 전원 버튼이 있습니다. 옮겨 오기 칸은 옮겨 오기가 한 번 성공하거나, 등록한 캐릭터가 컨시어지 등을 포함해 5명 이상이 되면 "설정"으로 옮겨집니다. 메뉴는 바깥쪽을 클릭하거나 Esc 키로 닫습니다. 메뉴의 USER나 캐릭터 드롭다운에서 선택해도 닫히지 않습니다.
   톱니바퀴를 누르면 "설정" 페이지(Heaven's Door)가 채팅 화면 위에 겹쳐서 열립니다(다른 탭으로 열리는 것은 AI Model Activity뿐입니다). API 키·기본 AI 모델·UI 설정([UI 언어]와 "라이트 모드 | 다크 모드 | 시스템 설정 따르기")·사용자/페르소나·캐릭터·그룹 채팅·백업·최근 오류 등이 있습니다. 오른쪽 위의 [채팅]으로 닫고 채팅으로 돌아갑니다.
   시간대는 채팅 화면의 🌐에 있습니다([10. 언어와 시간대](#10-언어와-시간대)). 캐릭터 추가(백그라운드에서 만들 때)·AI Model Activity·다른 시스템에서 이전은 필요할 때 시작합니다. 계정 BAN한 캐릭터는 "설정"의 "캐릭터"에서 [Heaven's Door]로 여는 캐릭터 목록의 "깨우기"로 되돌립니다([7. 캐릭터 계정 BAN](#7-캐릭터-계정-ban)).
5. 메뉴(☰)의 "캐릭터(AI)"의 [+ 추가](또는 "설정" → "캐릭터"의 [+ 추가])로 "캐릭터 추가"를 열고 첫 캐릭터를 만듭니다([5. 캐릭터 추가](#5-캐릭터-추가)). 저장한 API 키는 새 캐릭터에 자동으로 들어갑니다.
6. 대화 목록에 캐릭터의 채팅이 나타납니다. 열어서 말을 걸어 보세요.

처음 넣은 API 키의 프로바이더(또는 처음 넣은 로컬 LLM)가 기본 AI 모델이 됩니다([기본 AI 모델](#기본-ai-모델)). 그때 사용법을 안내하는 캐릭터 "컨시어지"와, 마찬가지로 사용법을 안내하는 캐릭터 "집사"도 화면의 언어로 추가됩니다([컨시어지와 컨시어지 카운터](#컨시어지와-컨시어지-카운터), [집사](#집사)).

### API 키 설정

"API 키/로컬 LLM 설정"은 API 키를 하나라도 저장하거나 로컬 LLM에 URL을 넣을 때까지는 메뉴(☰)의 맨 위(와 초기 설정 페이지)에 있고, 그 뒤에는 (다음에 메뉴나 "설정"을 열 때부터) "설정"(메뉴(☰) 아래의 톱니바퀴 아이콘)의 맨 위 "API 키" 칸으로 옮겨집니다. AI 서비스를 선택하면 오른쪽 버튼에 상태가 표시됩니다
("설정됨", "일부만 설정됨", "미설정"). 버튼을 눌러 API 키를 입력하고 "저장"하면,
API 키는 **앞으로 만들 캐릭터용으로 저장되고**, 또한 **등록된 모든 캐릭터(실행 중이든 중지됨이든)**의 `.env`에 저장됩니다.
실행 중인 캐릭터는 자신의 `.env`에 써서 바로 사용하고, 중지된 캐릭터는 Akane Chat이 그 `.env`의 API 키 행만 다시 씁니다(다음에 시작할 때부터 사용합니다).

- 고를 수 있는 AI 서비스는 Anthropic Claude, DeepSeek, Google Gemini, Meta Model API, Mistral AI, Moonshot AI Kimi, OpenAI ChatGPT, Sakana.AI(종량제와 월정액), SpaceXAI입니다(그 밖에 OpenAI 호환 라우터와 웹 검색용 Brave Search). 대화는 사용하는 AI 모델의 서비스 서버로 보내집니다(Mistral AI는 프랑스 회사, DeepSeek과 Moonshot AI는 중국 회사입니다).
- 저장하기 전에 그 AI 서비스에 연결해 키를 확인합니다. 먼저 요금이 들지 않는 요청(모델 목록 등)으로 확인합니다. 그것으로 판단할 수 없을 때(목록이 없는 서비스 등)에만 그 키로 작은 메시지(몇 토큰)를 생성해 확인합니다(이때는 아주 적은 요금이 들 수 있습니다). 확인할 수 없는 키는 저장하지 않습니다. 생성되었는지는 서비스의 응답 안에 생성 결과가 있는지로 판단합니다(HTTP 번호가 성공이라도 관리 화면 페이지나 오류를 나타내는 응답처럼 생성 결과가 없는 응답이면 키를 저장하지 않습니다. 창에는 "응답에 생성된 메시지가 없습니다"라고 표시됩니다. Akane Chat이 말하는 이유는 화면의 언어로 표시됩니다. 서비스가 반환한 말은 그대로 표시됩니다). OpenAI 호환 라우터의 API 키는 창에서 선택해 저장한 라우터의 모델로 확인합니다(대화 모델이 없어도 확인할 수 있습니다). 대화 모델이 있으면 작은 메시지를 생성해서, 없으면 Embedding 모델로 짧은 문장의 임베딩을 만들게 해서, Embedding 모델도 없고 이미지 모델만 있을 때는 그림을 1장 만들게 해서 확인합니다(그 1장의 요금이 듭니다). 라우터 창의 [저장]에서 이름으로 넣은 모델이 그때 넣은 API 키로 응답했을 때는 그것이 키 확인이 되며, 이어지는 키 저장에서 다시 만들게 하지 않습니다(이름으로 넣은 이미지 모델과 키를 함께 저장하면 그림은 1장입니다). 모델을 하나도 선택하지 않았을 때는 확인할 수 없으므로 API 키를 저장하지 않습니다. 서비스가 받아들이지 않는 키, 그리고 서비스에 연결되지 않거나 확인할 수 없을 때는 어디에도 저장하지 않고, 창에 이유(서비스 이름·HTTP 번호·서비스의 응답)를 표시합니다. 입력한 키는 창에 남으므로 고쳐서 다시 저장할 수 있습니다. 키를 삭제할 때는 확인하지 않습니다.
- 캐릭터가 아직 없어도 저장할 수 있습니다. API 키는 `independent-character-source\.env`에 저장되고, "캐릭터 추가"로 만드는 캐릭터의 `.env`에 들어갑니다.
- 캐릭터가 없을 때는 버튼에 이 저장분의 상태가 표시됩니다. 캐릭터가 있을 때는 모든 캐릭터(중지된 캐릭터는 그 `.env`)의 상태가 표시됩니다.
- "일부만 설정됨"일 때는 버튼 아래에 API 키가 없는 캐릭터의 이름이 표시됩니다.
- API 키는 화면에 다시는 표시되지 않습니다.
- 저장·삭제 결과에는 캐릭터마다 반영되었는지가 표시됩니다. `.env`가 없는 등의 이유로 반영되지 않은 캐릭터는 이름과 이유가 표시됩니다.
- 새 캐릭터는 저장한 API 키만 사용합니다. 메뉴에서 삭제한 API 키는 중지된 캐릭터에 남아 있더라도 이어받지 않습니다.
- 각 캐릭터는 자신의 `.env`에 있는 API 키를 사용합니다. 누가 캐릭터를 시작하든(런처·Akane Chat·Heaven's Door의 "깨우기" 등), 시작한 쪽에서 이어받은 값보다 캐릭터 자신의 `.env`가 우선합니다. 그래서 Heaven's Door에서 "책으로 만들기" → "깨우기"를 한 캐릭터도 API 키는 그대로입니다.
- "API 키 삭제"로 앞으로 만들 캐릭터용 저장분과 모든 캐릭터(실행 중이든 중지됨이든)에서 그 API 키를 삭제합니다.
- **캐릭터별 API 키**: 캐릭터의 `.env`에 캐릭터 ID를 앞에 붙인 이름으로 API 키를 쓰면, 그 캐릭터만 다른 API 키를 사용할 수 있습니다. 캐릭터는 AI 모델의 API 키를 다음 순서로 찾아, 처음으로 설정되어 있는 것을 사용합니다.
  1. 캐릭터ID_기본 API 키 이름
  2. 기본 API 키 이름(API 키 종류마다 정해진 이름. 예: `OPENAI_API_KEY`)

  캐릭터 ID는 대문자로 하고 `-`는 `_`로 바꿉니다(예: 캐릭터 ID가 `chara1`이면 `CHARA1_OPENAI_API_KEY`). Sakana의 종량제(Namazu) 모델이 구독(Fugu)의 API 키를 사용하는 일은 없습니다. 이 순서는 캐릭터 편집 화면의 AI 모델 아래에도 표시됩니다.
- 빈 값과 `PASTE_KEY_HERE`는 API 키로 취급하지 않습니다.

### OpenAI 호환 라우터

"API 키/로컬 LLM 설정"의 드롭다운에서 "OpenAI 호환 라우터"를 선택하고, 오른쪽 버튼으로 창을 엽니다(OpenRouter·OrcaRouter·Vercel AI Gateway·LiteLLM·Together AI 등).

- 라우터 여러 개: URL 칸은 드롭다운이며, 저장한 라우터가 나열됩니다. 오른쪽의 [+ 추가]를 누르면 URL을 넣는 작은 창(팝업)이 열립니다. URL을 넣고 [OK]를 누르면 드롭다운에 "(URL)(저장되지 않음)"이 표시됩니다. API 키를 넣고 [목록 업데이트]로 모델을 선택해 [저장]하면 라우터가 하나 늘어납니다(모델을 하나도 선택하지 않으면 저장할 수 없습니다. 다른 라우터와 같은 URL도 저장할 수 없습니다. URL은 표준 형식으로 저장되며, 스킴과 호스트 이름의 대소문자나 기본 포트(https의 443 등)의 표기만 다른 URL도 같은 URL입니다. 경로의 대소문자는 구별합니다). [편집]은 선택한 라우터의 URL을 다시 넣는 팝업을 엽니다([OK] 뒤 [저장]으로 저장합니다). 팝업의 [취소]로는 아무것도 바뀌지 않습니다. [삭제]는 확인한 뒤 선택한 라우터를 지웁니다. 그 라우터의 모델·API 키(모든 캐릭터에서도)·아이콘 이미지가 지워집니다. 그 라우터의 모델이 사용되는 동안(기본 AI 모델, 캐릭터의 AI 모델, Aux·폴백, 이미지 생성 전문 캐릭터 등)에는 지울 수 없습니다. API 키·모델 목록과 체크·[아이콘 이미지]는 드롭다운에서 선택한 라우터의 것입니다. API 키는 라우터마다 따로이며, 어떤 라우터의 키를 다른 라우터로 보내는 일은 없습니다. 두 번째부터의 라우터 모델은 "(이름) (router 2)"처럼 표시되므로, 같은 모델을 두 라우터에서 선택해도 구별할 수 있습니다. 모델의 그림은 그 라우터의 아이콘 이미지입니다.

- 라우터의 URL(예: `https://openrouter.ai/api/v1`. [+ 추가]나 [편집]의 팝업에서 넣습니다)과 API 키를 넣고 [목록 업데이트]를 누르면 라우터의 모델 목록을 받습니다. API 키 칸이 비어 있을 때는 저장된 API 키로 목록을 받습니다(저장된 API 키를 보내는 것은 URL이 저장된 라우터와 같은 대상(스킴·호스트·포트가 같음)일 때뿐입니다. URL을 다른 대상으로 바꿨을 때는 API 키 칸에 넣은 키만 보냅니다. 비어 있으면 키 없이 요청하고, 그것이 실패하면 이유 끝에 "저장된 API 키는 보내지 않았습니다(다른 주소의 API 키입니다). 이 라우터의 API 키를 입력하세요."라고 표시됩니다. [저장]과, 이름으로 넣은 모델의 확인도 마찬가지입니다. 라우터를 다른 대상으로 바꿔 저장했을 때는 API 키를 넣었는지와 관계없이, 저장과 함께 이전 라우터의 API 키를 지웁니다(이전 라우터의 키를 새 대상에 보내지 않기 위해서입니다. 결과에 "라우터 주소가 바뀌었기 때문에 이전 라우터의 API 키를 삭제했습니다."라고 표시됩니다). 새 라우터의 API 키는 그 뒤에 확인해서 저장합니다. 받아들여지지 않았을 때는 라우터의 API 키가 없는 상태가 되므로, 올바른 키를 넣고 다시 [저장]합니다. 이전 라우터의 모델이 사용되고 있어 뺄 수 없을 때(기본 AI 모델, Aux·폴백, 캐릭터의 AI 모델)는 다른 대상으로 바꾸는 저장을 할 수 없습니다("다음 모델을 사용 중이라 라우터 주소를 바꿀 수 없습니다: …"). 그 모델에 체크한 채로 저장하거나, 먼저 사용하는 쪽을 다른 모델로 바꾸세요. 이전 라우터에 API 키가 없을 때도 마찬가지입니다). 다른 라우터(다른 회사)도 사용할 때는 [+ 추가]로 라우터를 추가합니다(위의 "라우터 여러 개"). 지금 라우터의 URL을 바꿀 때는 [편집]으로 URL을 다시 넣고, 그 라우터의 API 키를 넣은 뒤 [목록 업데이트]를 누릅니다(목록을 받을 때 그 API 키로 인증합니다).
- 모델 목록을 반환하지 않는 라우터일 때: [목록 업데이트]로 목록을 받지 못하면 창에 모델 이름 입력 칸이 나타납니다. 사용할 모델의 이름(그 라우터에서의 모델 이름)을 입력하세요. [+ 모델 칸 추가]로 칸을 늘릴 수 있습니다. [저장]을 누르면 그 URL과 모델 이름으로 작은 메시지(몇 토큰. 아주 적은 요금이 들 수 있습니다)를 생성해 확인하고, 생성된 모델만 저장합니다(응답 안에 생성 결과가 있는 것만. 번호가 성공이라도 페이지나 오류를 반환하는 URL은 저장되지 않습니다). 생성되지 않은 모델은 저장되지 않고, 창에 이름과 이유가 표시됩니다(이름은 칸에 남으므로 고쳐서 다시 저장할 수 있습니다). 저장한 모델은 다음에 창을 열면 목록에 체크된 상태로 표시됩니다. API 키만 바꿀 때나 모델의 체크만 해제할 때는 모델 이름을 넣지 않고 그대로 [저장]할 수 있습니다(라우터의 모델을 하나도 남기지 않는 저장은 할 수 없습니다. "라우터의 모델이 하나도 남지 않게 됩니다. …라우터를 삭제할 때는 [삭제]를 누르세요. 아무것도 저장하지 않았습니다."라고 표시됩니다. 라우터를 지울 때는 [삭제]를 누릅니다). 모델을 추가할 때는 [목록 업데이트]를 누르면 입력 칸이 나타납니다. 목록을 반환하지 않는 라우터로 바꿀 때는 이전 라우터 모델의 체크를 모두 해제하고, 새 라우터의 모델을 이름으로 넣어 [저장]합니다(이전 모델에 체크를 남긴 채 이름으로 넣은 것이 이미지 모델뿐일 때는 URL을 확인하기 위해 목록이 필요하므로 저장할 수 없습니다. 이름으로 넣은 대화 모델이나 Embedding 모델이 응답하면 체크를 남겨 두어도 저장할 수 있습니다. 이름으로 넣은 모델이 하나도 응답하지 않고 이전 모델이 하나도 남지 않을 때는 아무것도 저장되지 않습니다. 이유가 표시되므로 이름을 고쳐 다시 [저장]합니다).
- 라우터의 Embedding 모델: 목록에는 라우터의 Embedding 모델도 "Embedding"이라고 적혀 표시됩니다. 체크하고 [저장]하면 각 AI 모델의 고급 설정에 있는 "Embedding 모델" 목록에 "(이름) (router)"로 표시되므로, 거기서 체크해서 사용합니다(라우터의 API 키가 등록되어 있을 때 사용할 수 있습니다). 목록을 반환하지 않는 라우터에서는 이름 칸 왼쪽에서 종류(대화·Embedding·이미지)를 선택하고 이름을 입력합니다. Embedding 모델은 짧은 문장의 Embedding을 만들게 해서 확인하고, 만들어진 것만 저장합니다.
- 라우터의 이미지 모델: 목록에는 라우터의 이미지 모델도 "이미지"라고 적혀 표시됩니다. 체크하고 [저장]하면 이미지 모델을 선택하는 곳(AI 모델 고급 설정의 이미지 모델, 이미지 생성 전문 캐릭터)에 "(이름) (router)"로 표시됩니다(라우터의 API 키가 등록되어 있을 때). 목록을 반환하지 않는 라우터에서는 이름 칸 왼쪽에서 종류로 "이미지"를 선택하고 이름을 입력합니다. 이미지 모델은 그림을 1장 생성하게 해서 확인하고(그 1장의 요금이 듭니다), 응답에 그림이 있던 것만 저장합니다. 라우터의 이미지 모델은 OpenAI 이미지 API와 같은 형식(`/images/generations`)으로 호출합니다. 그 형식으로 그림을 반환하지 않는 모델은 이름으로 넣었을 때 이유와 함께 거부됩니다. 목록에서 선택한 모델은 AI 모델 고급 설정의 [시험 삼아 그리기]로 확인할 수 있습니다. 라우터의 AI 모델을 사용하는 캐릭터는 그 AI 모델에 이미지 모델을 선택하지 않았으면 라우터의 이미지 모델(첫 번째 것)로 그립니다.
- 사용할 모델에 체크하고 [저장]하면 먼저 모델을 저장하고(목록은 그때 넣은 API 키로 다시 받습니다), 그것이 끝난 뒤 API 키를 저장합니다.
  - "모델을 저장하지 못했습니다. API 키·AI 모델·드롭다운은 원래대로입니다. 이유: …"라고 표시되었을 때는 아무것도 바뀌지 않았습니다.
  - "모델은 저장했지만 API 키를 저장하지 못했습니다. API 키는 원래대로입니다. 이유: …"라고 표시되었을 때는 모델은 저장되었고 API 키는 이전 그대로입니다. 이유를 해결한 뒤 다시 [저장]합니다.
  - "모델은 저장했지만 API 키를 저장하지 못했습니다. 라우터 주소가 바뀌었기 때문에 이전 라우터의 API 키는 삭제했습니다. 이유: …"라고 표시되었을 때(라우터를 다른 대상으로 바꾼 저장)는 모델은 저장되었고 라우터의 API 키는 없는 상태입니다. 새 라우터의 API 키를 넣고 다시 [저장]합니다.
  - 창을 열 때 현재 설정을 읽지 못했으면 "현재 설정을 읽지 못했기 때문에 이 창에서는 저장할 수 없습니다. 창을 다시 여세요. 이유: …"라고 표시되며, [저장]은 누를 수 없습니다(목록을 보는 것은 할 수 있습니다).
- 목록에 표시되지 않는 모델: 라우터 목록의 유형이나 출력 형식으로 보아 대화·Embedding·이미지 중 어느 모델도 아닌 것(음성·동영상 등)으로 판단되는 것은 표시되지 않습니다.
- 저장 결과에는 추가하지 않은 모델(다른 AI 모델과 이름이 같은 것)과 전달하지 못한 캐릭터가 표시됩니다. 이 저장으로 빼는 모델과 이름이 같은 모델은 교체로서 추가됩니다.
- 이전 저장에서 모델을 전달하지 못한 캐릭터에게도, 같은 내용으로 다시 [저장]하면 다시 전달합니다.
- 라우터 목록에서 이미지를 받지 않는 모델은 [저장]하면 이미지를 보내지 않는 설정으로 바뀝니다.

### 설정 페이지

메뉴(☰)의 톱니바퀴로 여는 "설정" 페이지에는 간단·상세 전환이 없습니다(항상 모든 항목이 표시됩니다). 채팅 화면 위에 겹쳐서 열리며, 오른쪽 위의 [채팅]으로 닫습니다.

- "캐릭터"의 [+ 추가]는 "캐릭터 추가"를, [편집]은 그 캐릭터의 편집([6. 캐릭터 편집](#6-캐릭터-편집))을 채팅 화면 위에 겹쳐서 엽니다.
- "캐릭터"의 [Heaven's Door]는 Heaven's Door의 캐릭터 목록을 엽니다. 계정 BAN한 캐릭터의 "깨우기", 기억 열람과 편집, 포크, 성별·유형과 생년월일 변경은 여기서 합니다.
- 캐릭터가 멈춰 있어도 편집할 수 있으며, 그때는 저장한 설정이 캐릭터가 다음에 시작할 때부터 사용됩니다. 캐릭터가 깨어 있으면 그 자리에서 반영됩니다.

### 기본 AI 모델

"설정"의 "API 키" 다음에 "기본 AI 모델"이 있습니다. 새 캐릭터와, AI 모델을 사용할 수 없는 캐릭터의 AI 모델을 지정합니다. 선택할 수 있는 것은 API 키가 들어 있고 비활성화하지 않은 프로바이더의 AI 모델과 로컬 LLM입니다(로컬 LLM은 URL을 넣기 전부터 선택할 수 있으며 "(URL 미설정)"으로 표시됩니다. 캐릭터의 AI 모델 선택과 같은 규칙. "자동"은 API 키를 가진 첫 프로바이더의 기본 모델입니다).

- **새 캐릭터의 초깃값**: "캐릭터 추가"의 AI 모델은 이 모델에서 시작합니다(그때 사용할 수 없는 모델이면 첫 프로바이더의 기본 모델).
- **사용할 수 없을 때의 대체**: 캐릭터 자신의 AI 모델을 사용할 수 없을 때(그 프로바이더의 API 키가 없음·만료되어 지웠음·프로바이더를 비활성화했음 등) 캐릭터는 이 모델을 대신 사용합니다. 캐릭터 카드의 AI 모델은 바뀌지 않습니다. 선택한 모델은 IC-Source(새 캐릭터의 원형)의 `config\settings.json`의 `defaultModel`에 저장되고 캐릭터에게도 전달됩니다(캐릭터의 설정은 캐릭터 자신이 저장합니다). 실행 중인 캐릭터는 그 자리에서 자신의 `config\settings.json`에 저장해 사용하기 시작합니다. 중지된 캐릭터는 다음에 시작할 때 스스로 가져옵니다(그때까지는 `character-pending-default-model.json`이 놓입니다).
- **"모든 캐릭터에 설정"**: 선택 칸 오른쪽의 버튼으로 모든 캐릭터의 AI 모델을 이 모델로 합니다(확인이 표시됩니다). 실행 중인 캐릭터는 바로 자신의 설정을 바꾸고, 중지된 캐릭터는 다음에 시작할 때 스스로 바꿉니다(그때까지는 `character-pending-model.json`이 놓입니다). 결과는 캐릭터마다 표시됩니다("변경했습니다", "다음 시작 때 바뀝니다", "변경하지 못했습니다").
- **[고급 설정]**: "모든 캐릭터에 설정" 왼쪽의 버튼으로 기본 AI 모델의 세부 설정(사고 처리·사고 강도·temperature·답변의 상세도·출력 상한·응답 대기 상한·입력 상한·폴백 순서·Aux 모델)과 Embedding 모델을 화면에서 바꿀 수 있습니다. 순서는 캐릭터 "편집"의 [고급 설정]과 같습니다. `models.json`을 손으로 고쳐 쓰지 않아도 됩니다.
  - 선택할 수 있는 것은 그 AI 모델에서 사용할 수 있고 실제로 보내지는 값뿐입니다. 저장은 캐릭터 시작 때와 같은 검사를 통과했을 때만 하므로, 저장한 값 때문에 캐릭터가 시작하지 못하게 되는 일은 없습니다(통과하지 못하면 이유가 표시되고 아무것도 바뀌지 않습니다).
  - "설명 표시"에 체크하면 각 항목의 설명이 표시됩니다.
  - 저장 위치는 새 캐릭터의 원형입니다. 지금 있는 캐릭터에도 쓰려면 "모든 캐릭터에 설정"을 누릅니다(AI 모델과 함께 이 설정도 배포되며, 각 캐릭터가 다음에 시작할 때부터 사용됩니다).
  - Aux 모델 오른쪽의 [고급 설정]으로 그 Aux 모델의 설정도 바꿀 수 있습니다("모든 캐릭터에 설정"으로 함께 배포됩니다). Aux 모델에는 캐릭터의 AI 모델로는 선택할 수 없는(숨겨진) 모델도 선택할 수 있습니다. 폴백 순서는 각 행 왼쪽의 ↑ ↓로 바꿉니다.
  - 맨 아래의 Embedding 모델은 캐릭터 "편집"과 같은 칸으로, 새 캐릭터 원형의 Embedding 모델을 정합니다(선택하는 방법은 아래 "폴백과 AI 서비스에 의한 거부"의 Embedding 모델 설명과 같습니다). 그 자리에서 저장되며, "모든 캐릭터에 설정"으로 지금 있는 캐릭터에도 배포됩니다(각 캐릭터가 다음에 시작할 때부터). [연결 확인]은 실행 중인 캐릭터를 통해 시험하므로, 캐릭터가 한 명도 실행 중이지 않을 때는 확인할 수 없습니다.
  - **AI 모델은 한 세트**: AI 모델은 발화·Aux·Embedding·이미지의 세트입니다. 이미지 모델도 [고급 설정]의 항목이며, 선택하지 않으면 같은 프로바이더의 이미지 모델을 사용합니다(캐릭터마다 이미지 모델을 선택하는 칸은 없습니다).
  - **이름과 사용자 지정 AI 모델**: 맨 위의 "이름"은 드롭다운에 표시되는 AI 모델의 이름입니다. 이름을 바꾸지 않고 [저장]하면 그 AI 모델의 설정이 바뀌고, 이름을 바꿔 [저장]하면 원래 AI 모델은 그대로 두고 그 이름의 **사용자 지정 AI 모델**이 생깁니다. 사용자 지정 AI 모델은 새 캐릭터에도, 지금 있는 캐릭터에도 배포되며(중지된 캐릭터는 다음 시작부터), AI 모델 드롭다운에서 선택할 수 있습니다. 배포하지 못한 캐릭터(그 AI 모델에 필요한 것이 없는 등)는 이름과 이유가 표시됩니다. 사용자 지정 AI 모델의 [고급 설정]에는 [삭제]가 있어, 어느 캐릭터도 사용하지 않을 때 지울 수 있습니다(기본 AI 모델이나 다른 AI 모델의 Aux·폴백으로 되어 있는 것은 지울 수 없습니다). 캐릭터 "편집"·Heaven's Door·캐릭터 추가의 [고급 설정]에서도 같습니다.
  - **이미지 모델 폴백**: 이미지 모델로 그리지 못했을 때 다음 이미지 모델을 차례로 시도합니다(발화 모델의 폴백과 같음). 기본 순서는 이미지 모델 → 로컬 이미지 서버 → OpenAI의 최신 → Google(Gemini)의 최신 → xAI의 최신입니다. [고급 설정]의 "이미지 모델 폴백"에서 발화 모델과 마찬가지로 ↑ ↓·[삭제]·[추가]로 순서를 바꿀 수 있고, [기본 순서로 되돌리기]로 원래대로 돌아갑니다. API 키가 없는 이미지 모델은 "(API 키가 없어 지금은 건너뜀)"으로 표시되며, 키를 넣을 때까지 건너뜁니다. 예를 들어 Claude의 키만 있어도 로컬 이미지 서버를 등록하면 그림을 그릴 수 있습니다.
  - **그리는 모델을 캐릭터가 선택**: 이미지 모델과 폴백에 그리는 모델이 2개 이상 있으면, 캐릭터는 그림마다 어느 모델로 그릴지 스스로 선택합니다. 선택할 때 보는 것은 각 모델의 코멘트입니다. 코멘트는 이미지 모델의 [고급 설정](이미지 모델 드롭다운 오른쪽 버튼으로 여는 작은 창. 폴백의 그리는 모델은 목록 각 행의 [고급 설정])의 "코멘트" 칸에 "애니메이션풍 그림을 그릴 때 사용", "사진을 찍을 때 사용"처럼 씁니다(1줄·200자까지. 같은 그리는 모델이면 어느 AI 모델에서든 같은 코멘트입니다. [모든 캐릭터에 설정]으로 모든 캐릭터에 전달됩니다). 코멘트가 없는 모델은 모델 이름을 보고 선택합니다. 선택한 모델로 그리지 못했을 때는 나머지를 폴백 순서대로 시도합니다. 그리는 모델이 하나뿐일 때는 선택하는 일이 없습니다.
  - **이미지 모델에 건넨 프롬프트**: 캐릭터가 그린 그림을 클릭하면, 확대한 그림의 아래(세로 화면)나 옆(가로 화면)에 이미지 모델에 실제로 건넨 프롬프트가 나옵니다. 선택해서 복사할 수 있고, [복사]도 있습니다. "그 밖의 지정"에는 모델·크기 등과, 로컬 이미지 서버가 사용한 steps·negative·seed(이미지 모델이 프롬프트를 다시 썼을 때는 그 프롬프트도)가 나옵니다. 저장한 PNG에도 프롬프트가 들어 있습니다. 캐릭터와의 채팅에 올라온 그림도 클릭하면 이미지 모델에 건넨 프롬프트가 나옵니다. Gemini 4 Carbon(Google의 가장 강한 모델. 많이 생각하므로 답변 1회의 요금이 높아지기 쉽습니다)이 AI 모델에 들어 있습니다.
  - **채팅에 첨부할 그림 그리기(🎨)**: 캐릭터 없이 이미지 모델에 그리게 하려면, 캐릭터와의 채팅 입력란에서 📎 옆의 🎨("그림을 그려서 첨부")를 누릅니다. 창에서 이미지 모델을 고르고 프롬프트를 써서 [그리기](Ctrl+Enter)를 누르면, 이미지 모델이 그린 그림이 창에 나옵니다(이 1장의 크기를 바꿀 수 있고, 로컬 이미지 서버라면 steps·CFG scale·seed·negative prompt도. 빈칸은 이미지 모델의 설정 그대로. "설명 표시"로 각 칸의 설명이 나옵니다). 마음에 들지 않으면 다시 [그리기]를 누릅니다. 마음에 들면 [첨부]로 입력란의 첨부 파일이 됩니다. 그다음 [발언]으로 보내면 채팅에 올라갑니다(다른 첨부 파일과 마찬가지로 캐릭터에게도 전해집니다). 이 창은 기준 이미지를 받지 않습니다(기준 이미지로 그리려면 아래의 "이미지 생성 전문 캐릭터"를 쓰세요). 이미지 생성 전문 캐릭터의 채팅에는 🎨이 나오지 않습니다. 🎨으로 그린 그림의 호출은 AI Model Activity에 "Akane Chat"의 이미지 생성으로 나옵니다.
  - 로컬 이미지 서버가 업데이트로 새 버전이 되는 방식과, 직접 다시 시작해야 할 때는 [8. 업데이트](#8-업데이트)에 정리했습니다.
  - **열고 닫기**: "이름" 아래는 ▶파라미터·▶폴백·▶Aux 모델·▶Embedding 모델·▶이미지 모델로 나뉘며, 제목을 누르면 열리고 닫힙니다(처음에는 닫혀 있습니다).
  - AI 모델 칸 아래의 폴백 순서와 API 키를 찾는 방법은 [설명 표시]에 체크되어 있을 때만 나옵니다.
  - Embedding 모델 줄도 [설명 표시]에 체크되어 있을 때만 나옵니다(Heaven's Door의 편집·캐릭터 추가, Akane Chat의 캐릭터 추가).
- **설정 페이지**: 기본 AI 모델의 드롭다운에는 고를 수 있는 모델이 나옵니다. "캐릭터"의 [Heaven's Door]는 Heaven's Door의 캐릭터 목록을 설정 페이지 위에 엽니다. 다른 시스템에서 API 키와 캐릭터를 옮기는 버튼은 "SillyTavern/RisuAI에서 옮겨 오기"의 [API 키와 캐릭터를 선택해 옮겨 오기]입니다(처음에는 메뉴(☰)에 있으며, 이전이 한 번 성공하거나 캐릭터가 5명 이상이 되면 "설정"으로 옮겨 갑니다).
- **이미지 모델의 크기와 기준 이미지의 강도**: AI 모델 [고급 설정]의 "이미지 모델"에서 이미지 모델을 고르고 오른쪽의 [고급 설정]을 누르면, 클라우드 이미지 모델은 크기(GPT Image는 1024×1024·1536×1024·1024×1536 중 하나), 로컬 이미지 서버는 크기와 "기준 이미지 강도"를 바꿀 수 있습니다. 크기는 어느 화면에서나 너비와 높이 두 칸입니다. 한쪽만 입력하면 빈 쪽은 칸에 흐리게 나온 값이 됩니다. 강도는 이미지 생성 전문 캐릭터에게 기준 이미지를 줄 때나 캐릭터가 기준 이미지로 그림을 그리게 할 때, Z-Image Turbo처럼 첫 번째 장을 밑그림으로 다시 그리는 모델에서 효과가 있습니다(작을수록 기준 이미지에 가깝습니다. 빈칸이면 0.7). FLUX.2·FLUX.3 klein과 클라우드 이미지 모델에는 강도 지정이 없습니다. 설정 페이지의 기본 AI 모델 [고급 설정] 대화 상자의 [저장]은 🎨 "그림을 그려서 첨부", 이미지 생성 전문 캐릭터(자신의 강도가 없는 것), 앞으로 만드는 캐릭터에 적용됩니다. 지금 있는 캐릭터에는 [모든 캐릭터에 설정]으로 나눠 줍니다.
- **애니메이션 계열 이미지 모델**: [API 키/로컬 LLM 설정]의 "로컬 AI 모델 추가" 창의 이미지 생성(이 PC)에서 모델로 WAI-illustrious-SDXL·JANKU Trained + NoobAI + RouWei·Nova Anime XL(Illustrious)·Anima Turbo 2B·Anima Aesthetic 2B·Anima-Expanded 3.8B·JANIMA v1.0·IllustMixLuminous v1을 선택할 수 있습니다. 라이선스를 읽고 동의한 뒤 [설치]를 누르기만 하면 됩니다.
  - 앞의 3개와 Anima-Expanded 3.8B는 CivitAI에서 그때의 최신 버전을 내려받습니다(어느 버전을 내려받았는지는 설치 출력에 표시됩니다). CivitAI의 모델 중에는 CivitAI API 키가 없으면 내려받을 수 없는 것이 있습니다. CivitAI의 설정 → API Keys에서 키를 만들고, 창의 "CivitAI API 키"에 넣어 [저장]하세요(이 PC에만 두며 화면에는 표시하지 않습니다). 그래도 내려받을 수 없을 때는 브라우저로 CivitAI에서 파일을 내려받아 "브라우저로 내려받은 모델 파일"에서 선택하세요.
  - 이 모델들은 Danbooru식 태그로 그리게 하면 의도대로 되기 쉬우므로, 캐릭터는 그림 설명을 태그로 씁니다(Anima는 태그와 문장을 섞습니다). 캐릭터의 이미지 모델로 선택하려면 창의 [연결 확인] 뒤에 AI 모델 [고급 설정]의 "이미지 모델"에서 선택합니다.
  - JANKU·Anima는 비상업용 라이선스입니다(Anima로 그린 그림은 상업적으로 사용할 수 있습니다).
- **언어에 맞는 로컬 LLM 후보**: [API 키/로컬 LLM 설정]의 "로컬 AI 모델 추가" 창(설정 페이지의 [+ 추가]도 같음)에서 발화 AI의 "이 PC"를 선택하면 "설치할 모델"이 표시됩니다. 후보에는 목록에 나오는 것, 이 PC의 후보로 고를 수 있는 것, 설치로 설치되는 것의 차이가 있습니다. **목록에 나오는** 것은 처음에는 권장 후보뿐입니다. 권장은 다국어 후보와 UI 언어·채팅 언어의 후보 중, 여기서 설치할 수 있고 이 PC의 GPU(GPU가 없으면 CPU) 메모리에서 동작하는 것입니다(중국 기업이 공개한 그대로의 모델은 권장하지 않으며, 다른 후보 중 마지막에 나옵니다). 오른쪽의 "전체"를 켜면 다른 후보도 모두 목록에 나옵니다(메모리가 부족한 것과 여기서는 설치할 수 없는 것도 각각 이유와 함께). **이 PC의 후보로 고를 수 있는** 것은 여기서 설치할 수 있는 후보뿐입니다(메모리가 부족한 후보도 필요한 메모리 양이 표시된 채로 고를 수 있습니다). 여기서는 설치할 수 없는 후보는 목록에 나와도 비활성이며 고를 수 없습니다. **설치로 설치되는** 것은 고른 후보입니다. 설치할 후보는 칸의 드롭다운에서 선택하고, 더 설치할 때는 [+]로 칸을 늘립니다(개수 상한은 없습니다. 모든 칸이 선택되어 있고, 아직 선택하지 않은 설치 가능한 후보가 남아 있을 때 [+]를 쓸 수 있습니다). 선택한 후보는 [설치]로 설치되며, 각각 하나의 AI 모델("이름 (local)")이 됩니다. 그중 함께 들어 있는 모델(Qwen3.5 35B-A3B·27B·9B, Gemma 4 12B)은 llama.cpp의 llama-server에서, 다른 후보는 Ollama에서 동작합니다. 이 가이드에 나오는 Qwen3.5와 Gemma 4는 예이며, 설치할 수 있는 후보와 설치할 수 없는 후보의 모든 이름은 "[함께 들어 있는 AI 모델과 로컬 LLM 후보](#함께-들어-있는-ai-모델과-로컬-llm-후보)"에 있습니다. [상세]에 라이선스가 있습니다(비상업용인 것도 있습니다).
- **[UI 언어]의 Auto**: [UI 언어] 맨 위의 "Auto"는 브라우저의 표시 언어로 표시합니다(Yaori의 16개 언어에 없는 언어라면 영어). 새로 설치했을 때는 Auto입니다. 업데이트는 [UI 언어] 설정을 바꾸지 않으므로, Auto로 하고 싶을 때는 [UI 언어]에서 선택합니다.
- **페이지의 언어**: Heaven's Door의 "설정" 페이지도 UI 언어로 된 페이지로 열립니다. UI 언어가 "Auto"이면 Heaven's Door와 D4C의 화면도 연 브라우저의 언어가 됩니다.
- **설정 페이지의 스크롤**: 설정 페이지는 세로로 스크롤됩니다. 낮은 창에서는 메뉴(☰)도 스크롤됩니다.
- **이미지 서버의 GPU를 차례로 사용**: 이미지 서버에 GPU가 2개 이상 있을 때, 한 장씩 그리는 그림은, 비어 있는 GPU 가운데 그 그림의 모델을 불러와 있는 GPU(아직 아무것도 불러오지 않은 GPU도) 중에서 가장 오래전에 쓴 GPU로 보냅니다(같은 조건의 GPU가 2개라면 번갈아). 다른 모델을 불러와 있는 GPU에는 차례를 맞추기 위해서만 모델을 바꿔 가며 보내지 않습니다. 그래서 GPU마다 쓰이는 정도와 열은 그리는 모델과 GPU의 상태에 따라 고르지 않을 수 있습니다. 두 번째 GPU로 처음 그릴 때만 모델을 불러오는 시간이 걸립니다(업데이트 뒤의 이미지 서버 다시 시작은 [8. 업데이트](#8-업데이트)). 사용하는 것은 이미지 서버 설정에 있는 GPU뿐입니다. 하나만 사용될 때는 브라우저에서 http://127.0.0.1:8070/health 를 열고 `devices`에 GPU가 몇 개 있는지 보세요. 하나라면 [고급 설정]의 "이 PC에 설치"의 이미지 서버에서 "모든 GPU 사용"에 체크하고 설치를 다시 실행합니다(설치한 모델은 남습니다).
- **로드 밸런서가 있는 PC에서는 이미지 모델도 로드 밸런서를 거쳐 사용**: GPU가 2개 이상이고 발화 모델을 로드 밸런서로 동작시키는 PC에서는 그림 요청도 로드 밸런서가 받습니다. 그림은 발화 요청에 응답하고 있지 않은 GPU로 가고, 발화 요청은 그림을 그리고 있지 않은 GPU로 갑니다(다른 모델이 올라가 있는 GPU로 그림을 옮겨 모델을 교체하는 일은 하지 않습니다). 그 PC의 이미지 모델 URL은 `http://<그 PC>:11434/yaori-images/v1`이 됩니다(로드 밸런서가 없는 PC는 `http://<그 PC>:8070/v1`). 이미지 서버를 LAN에 열지 않은 PC에서는 다른 PC에서 로드 밸런서를 거쳐서도 사용할 수 없습니다(그 PC에서 "LAN 안의 다른 PC에서 사용합니다."에 체크하고 이미지 모델을 다시 설치하세요). 이미지 서버가 다른 PC에도 있을 때는 로드 밸런서 설정 파일 `servers\local\llm-balancer\config.json`의 `images`에 나열하면 비어 있는 이미지 서버로 보내집니다.
- **이미지 생성 전문 캐릭터**: Heaven's Door 설정 페이지의 "이미지 생성 전문 캐릭터"에서 [+ 추가]를 누르고, 이름을 정하고 이미지 모델을 골라 저장하면 Akane Chat의 대화 목록에 그 캐릭터가 나타납니다. 보낸 글이 그대로 이미지 모델에 대한 프롬프트가 되고, 첨부한 PNG는 기준 이미지가 됩니다. 그리는 동안에는 "그리는 중…"이 나오고, 다 그리면 그림이 도착합니다. 페이지를 닫아도 계속 그리며, 그림은 채팅에 남습니다. Akane Chat이 도중에 멈췄을 때의 그림은 다시 보내 주세요.
  - [+ 추가]로 나오는 창("이미지 생성 전문 캐릭터 추가")에 이름·이미지 모델·이미지의 너비와 높이(px. 빈칸인 쪽은 이미지 모델 크기의 값, 둘 다 빈칸이면 이미지 모델의 크기. OpenAI의 이미지 모델은 1024×1024·1536×1024·1024×1536 중 하나)를 입력합니다. 1장을 기다리는 시간(타임아웃, 초)과, 로컬 이미지 서버의 모델이라면 기준 이미지 강도도 입력할 수 있습니다(빈칸이면 이미지 모델의 설정 그대로). 칸은 캐릭터나 사용자/페르소나와 같은 형태이며, 이름 드롭다운 오른쪽의 [편집]으로 언제든 이름·이미지 모델·크기를 고칠 수 있습니다(채팅과 기준 이미지는 그대로). 고른 캐릭터의 이미지 모델과 크기는 드롭다운 아래에 나옵니다.
  - 기준 이미지는 채팅마다 [×]로 뺄 때까지 남습니다(3장까지). 첨부한 PNG와 그림 아래의 [기준 이미지로 사용]으로 더한 그림이 입력란 위에 늘어서며, 다음 프롬프트부터도 함께 보내집니다. 그린 그림을 바탕으로 다시 그리게 하려면 그 그림의 [기준 이미지로 사용]을 누른 뒤 프롬프트를 보냅니다. 로컬 이미지 서버에서는 FLUX.2·FLUX.3 klein이 기준 이미지를 참조해 그리고, Z-Image Turbo는 첫 번째 장을 밑그림으로 다시 그립니다(img2img. 얼마나 다시 그릴지는 "기준 이미지 강도"). 캐릭터의 아이콘은 이미지 모델의 종류(이 PC·클라우드)로 정해지며, 채팅 제목에 이미지 모델의 이름이 나옵니다.
- **5분을 넘는 그림**: 로컬 이미지 서버로 그리는 데 5분을 넘는 그림(큰 크기, 느린 GPU)도 그릴 수 있습니다. 기다리는 시간은 이미지 서버의 `timeoutSeconds`(기본 1800초)와 이미지 모델의 시간 제한(로컬은 7200초)입니다. 그리지 못했을 때는 이유(이미지 서버에 연결되지 않음·5분 안에 응답이 없음·도중에 끊김)가 표시됩니다.
- **이퀄라이저의 Tokens today**: 토큰 수를 반환하지 않는 Embedding이나 이미지 생성(로컬 서버, Gemini 등)도 오늘의 호출 횟수로 빛납니다. 마우스를 올리면 "N calls (no tokens reported)"라고 표시됩니다.
- **이퀄라이저와 이미지 생성 전문 캐릭터**: 로컬 이미지 모델이 몇 분씩 걸려 그리는 동안에도 이퀄라이저의 막대가 다 그릴 때까지 표시됩니다. 머리글의 "Calls / Day" 오른쪽의 "(no tokens reported)"는 표시되지 않습니다(마우스를 올리면 설명이 나옵니다).

#### 함께 들어 있는 AI 모델과 로컬 LLM 후보

함께 들어 있는 `models.json`의 AI 모델·이미지 모델·Embedding 모델과, 로컬 LLM 후보의 이름입니다(화면에 나오는 이름 그대로입니다). AI 모델과 이미지 모델이 드롭다운에 나오는 것은 그 AI 서비스의 API 키를 넣었을 때입니다(로컬 LLM은 URL을 넣기 전부터 "(URL 미설정)"이 붙어서 나옵니다). "(Aux용)"인 것은 캐릭터의 AI 모델 드롭다운에는 나오지 않으며, Aux 모델과 폴백에서 고를 수 있습니다. Sakana.AI의 같은 이름의 모델은 종량 과금(Namazu)과 월정액(Fugu) 양쪽에 있습니다. 여기에 없는 모델도 `models.json`에 쓰면 쓸 수 있습니다([MODELS-JSON.md](MODELS-JSON.md)).

| AI 서비스 | AI 모델 |
|---|---|
| Anthropic Claude | Claude Fable 5.2; Claude Fable 5.1; Claude Fable 5; Claude Opus 5.6; Claude Opus 5.5; Claude Opus 5; Claude Opus 4.8; Claude Opus 4.8 (aux, light) (Aux용); Claude Opus 4.7; Claude Opus 4.6; Claude Opus 4.5; Claude Sonnet 5.6; Claude Sonnet 5.5; Claude Sonnet 5; Claude Sonnet 4.6; Claude Haiku 5.5 |
| DeepSeek | DeepSeek V4 Pro; DeepSeek V4.1 Flash |
| Google Gemini | Gemini 4 Neon; Gemini 4 Carbon; Gemini Helium; Gemini 4 Hydrogen; Gemini 3.1 Pro; Gemini 3.8 Flash; Gemini 3.7 Flash (Aux용); Gemini 3.6 Flash; Gemini 3.5 Flash (Aux용); Gemini 3.5 Flash Lite; Gemini 3 Flash Preview (Aux용) |
| Meta Model API | Muse Wonder; Muse Spark 1.3; Muse Spark 1.2; Muse Ember |
| Mistral AI | Mistral Large 4 |
| Moonshot AI Kimi | Kimi K3.1 Pro |
| OpenAI ChatGPT | ChatGPT 6.3 Astra; ChatGPT 6.2 Astra; ChatGPT 6.2 Sol; ChatGPT 6 Astra; ChatGPT 6.1 Sol; ChatGPT 6 Sol; ChatGPT 5.6 Sol; ChatGPT 6.1 Terra; ChatGPT 5.6 Terra; ChatGPT 6 Luna; ChatGPT 5.6 Luna; ChatGPT 5.5 |
| Sakana.AI | Sakana Fugu Ultra; Sakana Fugu Ultra v2.0; Sakana Fugu Ultra v1.1; Sakana Fugu Ultra v1.0; Sakana Fugu Max; Sakana Fugu Max v2.0; Sakana Fugu Max v1.0; Sakana Namazu; Sakana Fugu |
| SpaceXAI | XAI Grok 4.7; XAI Grok 4.3 |
| 로컬 LLM | Gemma 4 12B (local); Gemma 4 12B (local, aux) (Aux용); Qwen3.5 35B-A3B (local); Qwen3.5 27B (local); Qwen3.5 9B (local); Qwen3.5 9B (local, aux) (Aux용) |

이미지 모델(AI 모델 [고급 설정]의 "이미지 모델"과 이미지 생성 전문 캐릭터에서 고릅니다. 로컬 이미지 서버의 모델은 위의 "애니메이션 계열 이미지 모델" 등에서 설치합니다):

| AI 서비스 | 이미지 모델 |
|---|---|
| OpenAI | OpenAI GPT Image 2.6 Sunburst (quality); OpenAI GPT Image 2.6 Sunburst (quality, moderation low); OpenAI GPT Image 2.6 Flare (fast); OpenAI GPT Image 2.6 Flare (fast, moderation low); OpenAI GPT Image 2.5 Sunburst; OpenAI GPT Image 2.5 Sunburst (moderation low); OpenAI GPT Image 2.5 Flare; OpenAI GPT Image 2.5 Flare (moderation low); OpenAI GPT Image 2; OpenAI GPT Image 2 (moderation low); OpenAI GPT Image 1.5; OpenAI GPT Image 1.5 (moderation low); OpenAI GPT Image 1 mini (low cost); OpenAI GPT Image 1 mini (low cost, moderation low); OpenAI ChatGPT Image (latest) |
| Google | Google Nano Banana 3 (newest); Google Nano Banana 2.1; Google Nano Banana 2 (Gemini 3.1 Flash Image); Google Nano Banana 2 Lite (fastest, cheapest); Google Nano Banana Pro (Gemini 3 Pro Image); Google Nano Banana (Gemini 2.5 Flash Image, legacy) |
| xAI | xAI Grok Imagine Image 2.0 |
| Meta | Meta Muse Image 2 |

Embedding 모델(AI 모델 [고급 설정]의 "▶ Embedding 모델"에서 "기본값 사용"을 해제하면 목록에 모두 나옵니다. 아래 "폴백과 AI 서비스의 거부"의 Embedding 모델 설명):

| 찾는 방식 | Embedding 모델 |
|---|---|
| 말(의미의 가까움) | OpenAI text-embedding-3-small; OpenAI text-embedding-3-large; Qwen3-Embedding 0.6B; Qwen3-Embedding 4B; Qwen3-Embedding 8B |
| 말과 그림(의미의 가까움) | Google gemini-embedding-2 (1536·3072차원의 2가지); Qwen3-VL-Embedding 2B; Qwen3-VL-Embedding 8B |
| 키워드(sparse. 밀집 벡터도) | BGE-M3 sparse |

로컬 LLM 후보("로컬 AI 모델 추가"의 발화 AI에서 "이 PC"를 골랐을 때의 "설치할 모델". 오른쪽의 "전체"를 켜면 모두 목록에 나옵니다). 다음 표는 이 PC의 후보로 고를 수 있고 [설치]로 설치되는 후보입니다. 설치한 후보는 "이름 (local)"의 AI 모델이 됩니다. 후보가 맞는 언어별로 늘어놓았습니다(여러 언어에 맞는 후보는 각각의 행에 나옵니다):

| 언어 | 로컬 LLM 후보 |
|---|---|
| 다국어 | Qwen3.5 35B-A3B; Qwen3.5 27B; Qwen3.5 9B; Gemma 4 12B; Gemma 4 12B Uncensored (Q4_K_M); Llama 3 ELYZA JP 8B Heretic (Q6_K); Qwen3.8 27B Huihui Abliterated (Q4_K_M); Qwen3.5 27B Huihui Abliterated (Q4_K_M); Qwen3.5 9B Abliterated (Q4_K_M); Qwen3 14B Abliterated (Q4_K_M); DeepSeek R1-0528 Qwen3 8B Heretic (Q6_K); Phi-4 14B Abliterated (Q4_K_M); gpt-oss 20B Abliterated (Q4_K_M); Aya Expanse 8B Abliterated (Q4_K_M); Llama 3.1 8B Abliterated (Q6_K); DeepSeek R1 Distill Qwen 14B Abliterated v2 (Q4_K_M); DeepSeek R1 Distill Llama 8B Abliterated (Q6_K); Qwen3 8B Abliterated (Q4_K_M); Qwen3.8 9B Abliterated-25 (Q4_K_M); Aya Expanse 32B Abliterated (Q4_K_M); DeepSeek R1 Distill Qwen 32B Abliterated (Q4_K_M); Gemma 4 31B it Heretic (Q4_K_M); gpt-oss 120B (MXFP4); gpt-oss 120B Heretic (MXFP4_MOE); Qwen3.5 122B-A10B (Q4_K_M, MoE); Mistral Large Instruct 2411 123B (Q4_K_M); GLM 5.3 Flash abliterated (UD-Q2_K_XL, MoE); DeepSeek V4 Flash (UD-Q4_K_XL, MoE); Qwen3.5 397B-A17B (Q3_K_M, MoE); Hermes 4 405B (Q3_K_M); GLM 5.3 Flash abliterated (UD-Q4_K_XL, MoE); R1 1776 (DeepSeek-R1 with its censorship removed, Q4_K_M, MoE); Mistral Large 3 675B Instruct 2512 (Q4_K_M, MoE); Qwen3.5 397B-A17B (Q8_0, MoE); GLM 5.3 Flash abliterated (Q8_0, MoE) |
| 벵골어 | Sarvam-M 24B; TigerLLM-9B-it; DeepSeek V4 Flash (UD-Q4_K_XL, MoE); R1 1776 (DeepSeek-R1 with its censorship removed, Q4_K_M, MoE) |
| 독일어 | Teuken-7B-instruct-commercial-v0.4; Llama-3.1-SauerkrautLM-8b-Instruct; Mistral Small 3.2 24B Heretic (Q4_K_M); Apertus-70B-Instruct-2509 (Q8_0); Hermes 4 405B (Q3_K_M); Mistral Large 3 675B Instruct 2512 (Q4_K_M, MoE); Dolphin Mistral 24B Venice Edition (Q4_K_M) |
| 영어 | Hermes 4 14B; Hermes 4.3 36B (Q4_K_M); Gemma 4 26B-A4B Uncensored (Q4_K_M); Hermes 4 70B (Q8_0); Hermes 4 405B (Q3_K_M); Hermes 4 405B (Q8_0) |
| 스페인어 | Latam-GPT (Llama-3.1-70B-LatamGPT-SFT-1.0); Salamandra 7B Instruct; Mistral Small 3.2 24B Heretic (Q4_K_M); Latam-GPT (Llama-3.1-70B-LatamGPT-SFT-1.0, Q8_0); Hermes 4 405B (Q3_K_M); Mistral Large 3 675B Instruct 2512 (Q4_K_M, MoE); Dolphin Mistral 24B Venice Edition (Q4_K_M) |
| 프랑스어 | Lucie-7B-Instruct-v1.1; Mistral Small 3.2 24B Heretic (Q4_K_M); Ministral 3 14B Absolute Heresy (Q4_K_M); Mistral Large Instruct 2411 123B (Q4_K_M); Hermes 4 405B (Q3_K_M); Mistral Large 3 675B Instruct 2512 (Q4_K_M, MoE); Dolphin Mistral 24B Venice Edition (Q4_K_M) |
| 힌디어 | Sarvam-M 24B; Gemma 4 26B-A4B Uncensored (Q4_K_M); Hermes 4 405B (Q3_K_M); Hermes 4 405B (Q8_0) |
| 인도네시아어 | Gemma2 9B CPT Sahabat-AI v1 Instruct; Gemma-SEA-LION-v4-27B-IT; Apertus-SEA-LION-v4-8B-IT; Nemotron-SEA-LION-v4.8-120B-A12B (Q4_K_M, MoE); Nemotron-SEA-LION-v4.8-120B-A12B (Q8_0, MoE); Qwen3.5 397B-A17B (Q8_0, MoE) |
| 이탈리아어 | Minerva-7B-instruct-v1.0; Velvet-14B; Mistral Small 3.2 24B Heretic (Q4_K_M); Apertus-70B-Instruct-2509 (Q8_0); Hermes 4 405B (Q3_K_M); Mistral Large 3 675B Instruct 2512 (Q4_K_M, MoE); Dolphin Mistral 24B Venice Edition (Q4_K_M) |
| 일본어 | Shisa V2.1 14B (shisa-v2.1-unphi4-14b); GPT-OSS Swallow 20B RL v0.1; Shisa v2 Mistral Nemo 12B Abliterated (Q4_K_M); GPT-OSS Swallow 120B RL v0.1 (MXFP4_MOE); Shisa V2 405B (shisa-v2-llama3.1-405b, IQ3_XS); Shisa V2 405B (shisa-v2-llama3.1-405b, Q8_0) |
| 한국어 | Kanana 1.5 8B Instruct (kanana-1.5-8b-instruct-2505); EXAONE 3.5 32B Instruct abliterated; EXAONE 4.0 32B; A.X 4.0 abliterated (Q8_0); K-EXAONE 236B-A23B (Q4_K_M, MoE); K-EXAONE 236B-A23B (BF16, MoE) |
| 포르투갈어 | AMALIA 9B; Amadeus-Verbo-FI-Qwen2.5-14B-PT-BR-Instruct; GAIA (Gemma-3-Gaia-PT-BR-4b-it); Amadeus-Verbo-FI-Qwen2.5-72B-PT-BR-Instruct (Q8_0); Hermes 4 405B (Q3_K_M); Mistral Large 3 675B Instruct 2512 (Q4_K_M, MoE) |
| 러시아어 | GigaChat 3.1 Lightning (10B-A1.8B); YandexGPT-5-Lite-8B-instruct; Saiga YandexGPT 8B; gpt-oss 120B (MXFP4); DeepSeek V4 Flash (UD-Q4_K_XL, MoE); GigaChat 3.5 (432B-A28B, Q6_K, MoE) |
| 튀르키예어 | Kumru-2B; Sungur-9B; Turkish-LLM-14B-Instruct; gpt-oss 120B (MXFP4); DeepSeek V4 Flash (UD-Q4_K_XL, MoE); R1 1776 (DeepSeek-R1 with its censorship removed, Q4_K_M, MoE) |
| 베트남어 | Gemma-SEA-LION-v4-27B-IT; Vistral-7B-ChatML; Arcee-VyLinh (3B); Nemotron-SEA-LION-v4.8-120B-A12B (Q4_K_M, MoE); Nemotron-SEA-LION-v4.8-120B-A12B (Q8_0, MoE); Qwen3.5 397B-A17B (Q8_0, MoE) |
| 중국어(간체) | Qwen3.8 27B mrfakename Abliterated (UD-Q4_K_XL); Gemma-SEA-LION-v4-27B-IT; Qwen3.8 27B RANA Abliterated (Q4_K_M); Huihui Qwen3.5 122B-A10B abliterated (Q4_K, MoE); Huihui Qwen3.5 397B-A17B abliterated (Q3_K, MoE); R1 1776 (DeepSeek-R1 with its censorship removed, Q4_K_M, MoE) |
| 중국어(번체) | Llama-Breeze2-8B-Instruct (text only); Llama-3.1-TAIDE-LX-8B-Chat; Breeze-7B-Instruct-v1_0; Llama-3-Taiwan-70B-Instruct (Q8_0); Hermes 4 405B (Q3_K_M); R1 1776 (DeepSeek-R1 with its censorship removed, Q4_K_M, MoE) |

다음 후보는 목록에 나올 뿐 설치할 수 없습니다("전체"를 켜면 이유와 함께 목록에 나오지만, 비활성이라 고를 수 없고 설치로도 설치되지 않습니다):

| 설치할 수 없는 후보 | 언어 | 설치할 수 없는 이유 |
|---|---|---|
| Sarvam-30B (MoE, 2.4B active) | 벵골어, 힌디어 | 여기서는 설치할 수 없음: Ollama가 아직 읽을 수 없는 형식 |
| Sarvam-105B (Q4_K_M, MoE, 10.3B active) | 벵골어, 힌디어 | 여기서는 설치할 수 없음: Ollama가 아직 읽을 수 없는 형식 |
| Mistral NeMo 12B Abliterated (Q4_K_M) | 다국어 | 여기서는 설치할 수 없음: 배포 파일이 정해져 있지 않음(검색 페이지) |

#### 폴백과 AI 서비스의 거부

여러 AI 서비스의 API 키를 설정하면, 사용 중인 모델에서 **오류**(통신 실패, 타임아웃, 일시적인 혼잡 등)가 일어났을 때 캐릭터의 AI 모델 설정에 표시되는 폴백 순서(대화는 AI 모델의 폴백 순서, 기억 정리나 발언 판단 등은 Aux 모델의 폴백 순서)에 따라 다음 모델(다른 서비스 포함)로 전환합니다. 평소의 응답이 동시에 여러 서비스로 보내지는 일은 없습니다.

AI 서비스가 내용을 이유로 **거부**한 경우(HTTP 451, Gemini의 `PROHIBITED_CONTENT`, 콘텐츠 필터, Claude의 `refusal` 등), 지켜지는 것은 캐릭터의 발언뿐입니다. 발언을 다른 모델로 우회하는 일은 없습니다.

- 캐릭터의 발언은 거부된 시점에서 멈춥니다. 그 발언은 남지 않으며, 채팅에는 거부 내용이 오류로 표시됩니다.
- 말할지 여부의 판단이 거부되었을 때는 폴백 순서상 다음 모델이 판단합니다. 다만 고를 수 있는 것은 사람이 대화에서 그런 상황이 되었을 때 하는 일뿐입니다. **침묵하는** 것, 또는 **믿을 수 있는 사람에게 상담하는** 것입니다. 상담은 그 사람과 이미 함께 있는 다른 채팅(판단이 거부된 대화 이외. 예를 들어 1:1 채팅이나 친한 사람과의 소규모 그룹)에서 이야기하거나, 새 채팅을 만들어 그 사람을 초대하는 것(초대할 수 있는 것은 채팅에 함께 있었던 적이 있는 사람뿐)입니다. 판단이 거부된 대화에서는 말하지 않습니다. 캐릭터에게는 AI 서비스나 거부에 대해 전하지 않고, "지금은 이 대화에서는 말할 수 없을 것 같다"는 기분으로 생각하게 합니다. 폴백 순서의 모든 모델이 거부한 경우에는 그때는 입을 다물고, 다음 평소의 타이밍에 다시 생각합니다.
- 상담 메시지는 평범한 발언입니다. 다른 발언과 마찬가지로 거부된 시점에서 멈춥니다.
- 그룹 초대에 참여할지의 판단은 발언이 아니라 생각하는 것이므로, 거부되었을 때는 폴백 순서상 다음 모델이 판단합니다(참여도 사양도 고를 수 있습니다). 모든 모델이 거부한 경우에는 초대가 그대로 남고, 나중에 다시 생각합니다. 거부를 사양으로 취급하는 일은 없습니다.
- 캐릭터가 만든 채팅의 첫 발언([캐릭터가 만드는 채팅](#캐릭터가-만드는-채팅))이 거부되었을 때는 다시 하지 않습니다.
- 발언이 되지 않는 내부의 사고와 기억은 어떤 거부든 폴백 순서상 다음 모델로 넘어갑니다. 관심사 판정, 자율 연구의 모든 단계, 최근 대화를 기억으로 정리하는 처리, 장기 기억 정리가 대상입니다. 한 서비스의 거부로 캐릭터의 관심·연구·기억이 멈추는 일은 없습니다. 폴백 순서의 모든 모델이 거부한 경우에는 아무것도 보충하지 않습니다. 최근 대화는 정리될 때까지 그대로 남고, 장기 기억 정리에서는 원래 대화를 그대로 저장한 뒤 거부된 것으로 기록하고, 다음 밤에 다시 시도합니다(새 대화가 없는 밤에도).
- Embedding 모델은 거부든 오류든 다른 모델로 전환하지 않습니다. 기억은 임베딩끼리 비교해서 찾기 때문에, 두 Embedding 모델이 섞이면 올바르게 비교할 수 없게 되기 때문입니다. Embedding 모델을 사용할 수 없는 동안은 PC에서 단어 일치로 기억을 찾고, 새 기억의 임베딩은 나중에 재개합니다. API 키가 설정되어 있는데 임베딩에 실패하고 있을 때는 로그와 "최근 오류"에 `[ERROR] [Embedding]`이 나옵니다(API 키 교체 등).
- Embedding 모델은 AI 모델마다 정해져 있습니다(Aux 모델과 같음). 캐릭터는 자신의 AI 모델의 것을 사용하며, 폴백 모델이 답하는 동안에도 바꾸지 않습니다. 고르지 않았을 때는 기본값으로, 같은 회사의 1536차원 모델(ChatGPT라면 OpenAI의 `text-embedding-3-small`, Gemini라면 Google의 1536차원. OpenAI 호환 라우터의 AI 모델이라면 라우터 창에서 저장한 1536차원 Embedding 모델), 없으면 등록한 로컬 LLM, 그것도 없으면 API 키를 등록한 회사의 것(OpenAI → Google)을 사용합니다. Claude 등 Embedding 모델이 없는 회사의 AI 모델은 로컬 LLM이나 API 키가 있는 회사의 것이 됩니다. 아무것도 없는 동안은 문자 검색만으로 떠올리며, API 키를 저장하면 바로 사용합니다.
- 직접 고를 수도 있습니다. 캐릭터 "편집"의 AI 모델 [고급 설정] 맨 아래의 "▶ Embedding 모델"을 열고, "기본값 사용"을 해제한 뒤 사용할 것에 체크합니다. 해제하면 목록 전체(OpenAI 3-small·3-large, Gemini 1536·3072, Qwen3-Embedding 0.6B·4B·8B, BGE-M3 sparse, Qwen3-VL-Embedding 2B·8B. 이름은 "[함께 들어 있는 AI 모델과 로컬 LLM 후보](#함께-들어-있는-ai-모델과-로컬-llm-후보)")가 나옵니다. 각 줄 오른쪽의 [고급 설정]에서 그 모델의 설정을 합니다: 목록의 Qwen은 서버 URL(`/v1`까지)을 입력하면 등록되어 체크할 수 있습니다. 차원 수도 입력할 수 있습니다(모델이 고를 수 있을 때만. 비우면 모델 그대로). 다른 로컬 LLM(OpenAI 호환 서버. Ollama·LM Studio 등)은 목록 아래의 [로컬 Embedding 추가]에서 모델 이름·URL·차원 수·키의 환경 변수 이름(선택)을 입력해 추가할 수 있습니다(몇 개든. 추가한 것은 [고급 설정]의 [삭제]로 지울 수 있습니다). 아무것도 체크하지 않으면 사용하지 않습니다. [연결 확인]으로 그 자리에서 시험할 수 있습니다(체크한 것을 하나씩. 사용할 수 있는지, 차원 수, 사용할 수 없으면 그 이유). 캐릭터의 다음 시작부터 사용되며, 기억을 새 모델로 차례로 다시 만듭니다(시간이 걸리고, API에서는 요금도 듭니다). 이전 모델로 만든 분량은 남으므로, 원래대로 되돌리면 다시 만들지 않습니다. 체크한 것은 상황과 관계없이 사용하고, 해제한 것은 사용하지 않습니다.
- **로컬 서버 준비**: Qwen3-Embedding·BGE-M3 sparse·이미지 Embedding(Qwen3-VL-Embedding)·발화용 로컬 LLM(Qwen3.5·Gemma 4 등의 예 외에 [후보](#함께-들어-있는-ai-모델과-로컬-llm-후보) 중 어느 것이든)·웹 검색용 SearXNG·이미지 서버는, 서버를 동작시킬 PC에 Yaori를 압축 해제해 시작하고 설정 페이지의 "로컬 AI 모델 추가"를 열어 설치합니다(설치 화면은 이것과, AI 모델 [고급 설정] 안의 "▶ 이 PC에 설치"(아래)입니다). 조사해서 설치하는 대상은 화면을 띄우고 있는 Yaori가 동작하는 PC입니다(어느 PC의 브라우저에서 열어도 같습니다). 화면이 그 PC의 GPU·Ollama·Docker·LAN 주소를 조사해 표시하므로, 동작시킬 것(Embedding의 크기, 발화 모델과 사용할 GPU)과 설정("LAN 안의 다른 PC에서 사용합니다.", Ollama 설치 프로그램의 위치)에 체크하고 "설치"를 누릅니다. 부족한 것(llama.cpp·Ollama·Python·PyTorch·Docker Desktop 등)을 설치하고, 모델을 받고, 각각 응답하는지 확인합니다. 몇 GB를 받으므로 시간이 걸리고, 도중에 관리자 승인을 요구받습니다. 끝나면 창에 서버의 URL이 나오고, 이 PC의 Yaori에 바로 설정됩니다(복사해서 입력할 URL은 없습니다. 다른 PC의 서버는 그 PC의 주소로 등록합니다: 아래의 "로컬 서버/다른 PC"와 [연결 확인]). Docker Desktop을 설치했을 때나 Docker가 응답하지 않을 때는 Docker Desktop을 열어 첫 시작의 동의(Accept)나 WSL 2·다시 시작 요구를 마치고, "Engine running"이 나온 뒤 다시 "설치"를 누릅니다. "설치 출력"에 Docker가 무엇이라고 했는지와 할 일(다시 로그인하기, `wsl --update`, BIOS에서 가상화를 켜기 등)이 나옵니다. 화면이 작은 PC에서는 창 크기를 바꾸거나 스크롤해서 "설치"를 누릅니다. "LAN 안의 다른 PC에서 사용합니다."에서는, Windows가 이전의 "액세스를 허용하시겠습니까?"를 (취소 등으로) 거부한 채로 남아 Ollama·llama-server·Docker Desktop을 막고 있는 규칙이 있으면, 관리자 승인을 요청해 그 규칙에서 해당 서버의 포트만 뺍니다(는 다른 포트는 막힌 채로. 는 다른 규칙이 그 포트를 LAN 밖에도 허용하고 있으면 아무것도 바꾸지 않고 멈추고, 그 규칙의 이름을 보여 줍니다. Windows는 이 질문을 두 번 다시 띄우지 않기 때문입니다). 이 PC에서의 확인은 방화벽을 거치지 않으므로, Yaori를 동작시키는 PC에서도 확인하세요(그 PC의 "로컬 AI 모델 추가"에서 해당 칸의 "로컬 서버/다른 PC"를 고르고, 서버 PC의 주소를 입력해 [연결 확인]). 화면이 없는(SSH로만 쓰는) 서버 PC에서는 사용 중인 PC에서 `ssh -L <포트>:127.0.0.1:<포트> <서버>`로 접속하고(`<포트>`는 그 서버의 Yaori 포트. 사용 중인 PC 쪽도 같은 번호로 합니다), 사용 중인 PC의 브라우저에서 `http://127.0.0.1:<포트>`를 열면 그 서버의 Yaori 화면을 쓸 수 있습니다. 서버는 자동으로 시작되지 않습니다(Yaori는 포터블 버전이므로 `%LOCALAPPDATA%`에도, 시작 프로그램에도 아무것도 두지 않습니다): 그 PC의 `start-all.cmd`가 준비한 서버(`servers\local\launch.json`에 적힌 것)를 Yaori와 함께 시작하고, `stop-all.cmd`가 멈춥니다. 서버를 다른 PC에서 동작시킬 때도 그 PC에서 `start-all.cmd`를 실행합니다. SearXNG는 Docker(Windows는 Docker Desktop)가 동작하고 있는 것이 전제입니다. 각 서버의 설정·기록·모델은 `servers\local\` 안(`image-server\`·`llm-balancer\`·`bge-m3-sparse\`·`searxng\`·`speech-llm\`·`vl-embedding\`)에 있으며, Yaori 폴더째 옮길 수 있습니다.
- **이미지 서버의 여러 모델과 GPU**: 이미지 서버는 PC에 하나이며, 설치한 모델은 모두 남습니다. 다른 모델을 하나 더 설치하면 목록에 추가되고(같은 이름이면 교체), 캐릭터는 이미지 모델에서 고른 모델로 그립니다. 창의 이미지 생성에서 "모든 GPU 사용"에 체크하면 GPU마다 한 장씩 나란히 그립니다. 그 모델을 불러온 GPU가 있으면 거기서 그리고, 없으면 비어 있는 GPU에 그 모델을 불러옵니다(그리는 도중인 GPU의 모델은 바꾸지 않습니다. 불러오기에는 모델 크기에 따라 시간이 걸립니다). [GPU 확인]으로 stable-diffusion.cpp가 센 GPU의 번호와 이름을 알 수 있습니다(작업 관리자의 번호와는 다를 수 있습니다). 설치할 때의 시험 그리기는 GPU마다, 그리기 전에 그 GPU를 지정하므로 작업 관리자에서 움직이는 GPU를 확인할 수 있습니다. GPU는 이름으로도 기억하므로, PC를 다시 시작해 번호가 바뀌어도 같은 GPU로 그립니다(찾지 못하면 그리지 않고 오류가 됩니다). 설치된 모델과 사용 중인 GPU는 "로컬 AI 모델 추가"의 "이미지 생성"의 [상세]에 나옵니다. 모델 줄의 [빼기]로 이미지 서버에서 뺄 수 있습니다(파일은 남습니다. 마지막 하나는 뺄 수 없습니다. 뺀 뒤 Yaori의 이미지 모델 목록에서는 AI 모델의 [고급 설정]에서 뺍니다). GPU 줄의 [시험 삼아 그리기]는 그 GPU를 지정해 작은 그림을 한 장 그립니다. 일부 GPU만 사용할 때는 "모든 GPU 사용"의 체크를 해제하고 "GPU 번호"에 쉼표로 구분해 입력합니다(예: 0,2).
  - "모든 GPU 사용"이 처음부터 선택되어 있습니다. GPU를 고르는 것은 일부만 쓰고 싶을 때입니다. 두 번째 이후의 GPU는 동시에 요청이 왔을 때만 모델을 불러옵니다. 내장 GPU(PC의 메모리를 공유하는 GPU)는 다른 GPU가 있으면 "모두"에서 뺍니다. 모델을 불러오지 못한 GPU에는 다른 GPU가 그릴 수 있는 동안 5분간 그 모델을 돌리지 않습니다. 같은 모델의 GPU가 두 장 있으면 프로그램에는 같은 이름으로 보여 구별할 수 없으므로, "모든 GPU 사용" 그대로 두는 것이 확실합니다.
- **Krea 2 Turbo and its content filter**: in image generation of "Add local AI model" you can choose Krea 2 Turbo (photographs and pictures; about 18.2 GB, 16 GB of VRAM or more). It needs no API key. Krea 2's license has whoever uses it filter what it makes, so installing this model also installs a checker (Qwen3-VL 4B with llama.cpp's llama-server; about 0.8 GB more is downloaded), and the image server checks the prompt before drawing and the picture after. Only the three things the license and Krea's safety guide name as unlawful are stopped: sexual content involving a minor, sexual content without consent, and sexual content of a real, identifiable person. Sexual content of fictional adults is not stopped. What is stopped is not drawn or not sent; the Character is told why and tries the next model of its image fallback. The checker runs on the CPU, not the GPU, so checking takes time for every picture. When the checker cannot start or does not answer, no unchecked picture is sent: the picture fails. Commercial use is allowed only under US$1M of yearly revenue (the license).
- **[고급 설정] 안에서 설치하기("이 PC에 설치")**: 위의 창을 열지 않아도, AI 모델 [고급 설정] 안의 로컬 항목 칸(Embedding 모델 목록의 로컬 LLM의 [고급 설정], 로컬 이미지 서버의 [고급 설정], 로컬 LLM의 URL·검색 URL 아래)에 있는 "▶ 이 PC에 설치"를 열면, 그 화면을 띄우고 있는 프로그램(Akane Chat·Heaven's Door·캐릭터 추가)이 자신이 동작하는 PC에 있는 것(GPU·Ollama·Docker·LAN)을 조사해 표시합니다(브라우저를 다른 PC에서 열고 있어도, 조사해서 설치하는 대상은 그 프로그램의 PC입니다). 위의 창과 같은 선택(모델은 그 줄의 것. 발화 모델은 크기와 메모리에 계속 올려 둘지, 이미지는 백엔드·GPU·크기와 라이선스 승낙, 검색은 "다른 PC의 Yaori에서 사용(LAN에 공개)")에 체크하고 [이 PC에 설치]를 누르면 같은 설치가 실행되고, 진행 상황이 그 자리에 흘러나옵니다. 끝나면 URL이 그 줄의 URL 칸에 들어가므로, [연결 확인]을 누르고 [저장]합니다. 기록은 `servers\local\logs\`에 남습니다(위의 창과 같은 위치). 한 프로그램에서 동시에 실행되는 것은 하나입니다. 설치하기 전에 설치할 것(llama.cpp, Ollama, 모델 등)과 각각의 약관·라이선스 이름과 URL을 나열한 확인 창이 나옵니다(위의 창도 같습니다). [OK]로 동의했을 때만 설치하고, 취소하면 아무것도 설치하지 않습니다.
- 목록의 Qwen3-Embedding을 사용하려면, 위의 화면에서 설치한 뒤 나온 URL(`http://<그 PC의 주소>:11434/v1`. 같은 PC라면 `http://127.0.0.1:11434/v1`)을 "기본값 사용"을 해제한 목록의 해당 Qwen 줄의 [고급 설정]에 입력하고, 체크해서 [연결 확인]한 뒤 저장합니다. 0.6B는 GPU가 없어도 동작합니다.
- 서버를 LAN의 다른 PC에서 동작시킬 때는 그 PC의 화면에서 "LAN 안의 다른 PC에서 사용합니다."에 체크합니다(모든 주소에서 대기하며, 방화벽을 LAN에만 엽니다). Ollama와 llama-server에는 비밀번호가 없으므로 LAN의 어느 PC에서나 사용할 수 있습니다. 서버 PC의 주소는 공유기의 DHCP 예약 등으로 고정하세요(바뀌면 연결되지 않습니다). Windows에서 네트워크가 "공용"으로 되어 있으면 연 규칙이 적용되지 않으므로 "개인"으로 하세요.
- 여러 개에 체크하면, 체크한 모델마다 대화 기억과 연구 기억의 벡터를 만들고, 떠올릴 때는 모든 모델로 동시에 찾습니다. 어느 모델에서든 찾은 기억을 떠올리므로 모델 하나보다 찾기 쉬워집니다. 그 대신 모델 수만큼 시간과 요금이 듭니다. 떠올리기는 대화와 별도로 병행해 진행되므로, 느린 모델이 있어도 발언을 기다리게 하지 않습니다(그 기억을 떠올리는 것이 조금 늦어질 뿐입니다). 5분이 지나도 응답하지 않는 모델은 그 회차에는 포기하고 다른 모델로 떠올립니다. 모델별 결과와 키워드 검색 결과는 유사도 숫자가 아니라 순위로 합칩니다(모델에 따라 유사도가 나오는 방식이 다르기 때문). API 키가 등록되지 않은 OpenAI·Google Gemini와 등록하지 않은 로컬 LLM은 회색이 되어 고를 수 없습니다.
- 각 모델의 [고급 설정]에 "하한"이 있습니다(처음에는 Embedding 모델이 0.22, BGE-M3 sparse가 0). 그 모델의 유사도가 이 값 이상인 기억이나 지식을 그 모델의 후보로 삼습니다(아무것도 미치지 못할 때는 그 절반부터). 작게 하면 찾는 수가 늘고, 크게 하면 가까운 것만 남습니다. 0~1의 수로 입력합니다. 캐릭터의 다음 시작부터 사용됩니다.
- 목록의 "BGE-M3 sparse"는 키워드로 찾는 칸입니다. 단어(토큰)별 가중치로 찾으며, 100개 이상의 언어를 다룰 수 있습니다. 사용할 때는 위의 화면에서 서버를 설치하고(Python·PyTorch·FlagEmbedding을 전용 환경에 설치하고, 모델(약 2.3 GB)을 받습니다. 서버는 `start-all`이 시작합니다. Windows에서는 PyTorch에 필요한 Microsoft Visual C++ 런타임이 오래되었으면 Microsoft의 것을 설치합니다), 나온 URL(`http://<그 PC의 주소>:8090`)을 "BGE-M3 sparse" 줄에 입력하고 체크합니다(기본적으로는 선택되지 않습니다). [연결 확인]은 가중치를 붙인 토큰의 수를 보여 줍니다. BGE-M3가 같은 한 번의 계산으로 만드는 밀집 벡터(dense)도 사용합니다(출하 시부터. [고급 설정]의 "밀집 벡터(dense)도 사용"으로 전환하고, 그 아래에서 밀집 벡터의 하한을 정합니다). 단어의 가중치와 밀집 벡터는 함께 정착시키고, 떠올릴 때는 따로따로 찾아 순위로 합치므로, GPU가 적은 PC에서도 BGE-M3만으로 두 가지 검색 방법을 쓸 수 있습니다. [연결 확인]은 밀집 벡터의 차원 수도 보여 줍니다. ColBERT의 결과는 사용하지 않습니다.
- 목록의 "Qwen3-VL-Embedding 2B"와 "8B"는 말과 채팅에 붙여 넣은 그림을 하나의 공간에 넣습니다. AI 서비스 없이도 캐릭터가 그림에 담긴 것으로 그림을 떠올릴 수 있습니다. llama.cpp의 llama-server에서 동작합니다(Ollama는 그림의 벡터를 만들지 않습니다). 쓰려면 그 창의 "Embedding"에서 "이미지 Embedding(Qwen3-VL-Embedding)"를 체크하고 크기를 골라 설치합니다(llama.cpp와 모델: 2B 약 2.7 GB, 8B 약 9.2 GB. 시작 전에 llama.cpp와 모델의 라이선스에 동의합니다. 서버는 `start-all`이 띄웁니다). 이 PC에서만 받으며(`http://127.0.0.1:8095/v1`), 설치가 끝나면 목록의 그 행에 이 URL이 들어갑니다. 그다음 체크합니다.
  - **GPU 빌드와 CPU 빌드**: llama.cpp는 공개된 릴리스에 이 PC의 OS용 GPU 빌드(어느 제조사의 GPU에서도 동작하는 Vulkan 빌드. macOS는 Metal이 들어간 빌드)가 있으면 그것을, 없으면 CPU 빌드를 설치합니다(CPU 빌드는 CPU에서 동작합니다). 어느 쪽을 설치했는지는 설치 로그에 나옵니다. GPU 빌드를 설치한 것과 그 PC의 GPU에서 동작하는 것은 별개입니다: 설치 마지막의 확인(그 PC의 서버가 단어 하나와 작은 그림 하나의 벡터를 만듭니다)으로 동작하는지 알 수 있습니다. 통과하지 못하면 설치는 실패하며, 크기를 바꿨을 때는 이전 서버로 되돌립니다.
  - **확인한 범위**: 제품의 시험은 실제 서버 대신 가짜 서버로 하고 있습니다. 실제 GPU·모델에서의 동작(GPU 제조사별 동작, 속도, 떠올리는 정확도)은 확인하지 않았습니다.
- **캐릭터의 발화를 로컬 LLM으로**: AI 모델 목록에 "Qwen3.5 35B-A3B (local)" "Qwen3.5 27B (local)"이 있습니다(API 키는 필요 없습니다). 여기서는 함께 들어 있는 설정이 있는 Qwen3.5와 Gemma 4를 예로 들지만, [로컬 LLM 후보](#함께-들어-있는-ai-모델과-로컬-llm-후보) 중 설치할 수 있는 후보는 어느 것이든 같은 방법으로 설치하며 "이름 (local)"의 AI 모델이 됩니다(설치할 수 없는 후보는 목록에 나올 뿐 고를 수 없습니다). (1) LLM을 동작시킬 PC에서 위의 화면의 "발화 AI(로컬 LLM)"에 체크하고 모델을 골라 설치합니다(35B-A3B는 약 22.9 GB로 GPU 메모리가 약 24 GB, 27B는 약 17.7 GB로 약 20 GB, Qwen3.5 9B는 약 6.6 GB로 약 9 GB, Gemma 4 12B는 약 7.3 GB로 약 9 GB 필요합니다. 대화의 길이(컨텍스트 길이)는 32768로 합니다). GPU가 1장이면 llama.cpp의 llama-server(어느 제조사의 GPU에서나 동작하는 Vulkan 판. macOS는 Metal이 들어간 판)가 그 모델의 GGUF(그림을 읽는 부분 포함)로 동작하고, 설치한 발화 모델 전부를 서버 1개(포트 8096)가 맡습니다. 여러 GPU의 부하 분산(아래)과, 후보 목록 중 함께 들어 있는 모델이 아닌 후보는 Ollama에서 동작합니다. (2) 캐릭터 "편집"이나 Akane Chat 설정의 기본 AI 모델에서 "Qwen3.5 … (local) (URL 미설정)" 등을 고르고, [고급 설정]의 "서버 URL"에 화면에 나온 URL(`http://<그 PC의 주소>:8096/v1`)을 입력해 저장합니다. 캐릭터의 다음 시작부터 사용합니다. URL이 없는 동안 그 캐릭터는 기본 AI 모델로 이야기합니다. 로컬 LLM은 사용할 수 없을 때 다른 모델(API 키가 있는 것)로 폴백합니다. 클라우드로 넘기고 싶지 않다면 [고급 설정]에서 폴백을 지우세요. 생각하는 처리는 처음부터 OFF입니다(빨리 답하기 위해). 로컬 LLM이 한 번에 읽을 수 있는 길이(32,768토큰)는 클라우드 모델보다 짧으므로, LLM에 건네는 것을 다음 순서로 들어가는 만큼 넣습니다: ① 캐릭터 카드·규칙·획득 자기인식·대화 상대·최신 발언(항상 전부), ② 지금의 대화(새로운 순), ③ 지금의 관심(Active Context), ④ 일화 기억, ⑤ 장기 기억, ⑥ 완전 기억, ⑦ 연구 지식, ⑧ RAG 검색 결과. 다 들어가지 않는 기억은 한 건씩 통째로 빼며, 도중에 자르는 일도, 오류로 말하지 않게 되는 일도 없습니다. 추정치는 로컬 LLM이 실제로 센 토큰 수로 맞춰 갑니다. 뺀 것은 그 캐릭터 폴더의 `data\log\console.txt`의 `[InputBudget]` 줄에 나옵니다. ①만으로 다 들어가지 않을 때는 최신 발언만으로 이야기하며, 그 줄에 무엇이 큰지가 나옵니다. 캐릭터 카드가 그 AI 모델에 너무 클 때는 캐릭터를 편집할 때 "이 AI 모델(…)의 상한은 약 …자입니다"라고 나옵니다([캐릭터 카드의 크기](#캐릭터-카드의-크기)). 장기 기억 정리는 로컬 LLM에서도 읽을 수 있는 크기로 나누어 합니다. 로컬 LLM 서버는 한 번에 하나씩만 응답하므로, 말할지 여부의 판단(Speech Intent)과 발화를 먼저 하고, 그때 동작 중인 뒤쪽 처리(관심사·기억 정리 등)는 멈췄다가 나중에 다시 합니다. 관심사는 어느 AI 모델이든 발언 1건당 1회, 기억을 다 읽은 뒤에 만듭니다. 인간 캐릭터의 답변은 완성된 뒤 "타이핑 속도"(기본 1글자 0.1초)로 입력해 보여 주므로, 긴 답변은 그만큼 시간이 걸립니다(0으로 하면 한 번에 나옵니다).
- **여러 GPU에서 같은 모델을 동작시켜 부하를 분산하기**: GPU가 2장 이상인 PC에서는 발화 AI의 "이 PC"에서 모델과 사용할 GPU를 고르면, 고른 모델 중 가장 큰 필요 메모리(VRAM)를 고른 GPU 중 적어도 2장이 각각 1장으로 충족할 때 자동으로 부하 분산이 됩니다(체크는 없습니다. GPU 메모리를 합산해서 정하는 것이 아니므로, 크기가 다른 GPU 조합에서는 사용되지 않을 수 있습니다). 부하 분산에서는 Ollama를 GPU마다 하나씩 동작시키고, 그 앞에 분배 역할을 둡니다(11434). 분배 역할은 요청을 그때 비어 있는 GPU로 보내고, 발화 계열을 먼저 처리하며, 한 답변 안의 검색 왕복은 되도록 같은 GPU로 합니다. OpenAI 호환이므로 다른 앱에서도 같은 URL로 사용할 수 있습니다. Windows에서는 Ollama 앱을 로그인할 때 시작하지 않게 합니다. GPU별 Ollama와 분배 역할은 시작 프로그램이 아니라, 다른 로컬 서버와 마찬가지로 Yaori의 `start-all`/`stop-all`이 시작·중지합니다(위의 "로컬 서버 준비". Ollama를 업데이트했다면 다시 설치하세요). 그다음 고른 모델의 AI 모델(기본값은 "Qwen3.5 9B (local)". Gemma 4 12B라면 "Gemma 4 12B (local)")을 고르고, [고급 설정]에 `http://<그 PC의 주소>:11434/v1`을, 그 안의 Aux 모델("Qwen3.5 9B (local, aux)" 등)의 [고급 설정]에도 같은 URL을 입력합니다. 모델을 바꿀 때는 같은 PC에서 다시 설치하면 덮어씁니다(이전 모델은 Ollama에 남으므로, 필요 없으면 `ollama rm gemma4:12b`로 지울 수 있습니다).
- **로컬 LLM의 웹 검색**: SearXNG를 사용합니다. SearXNG를 동작시킬 PC의 위의 화면에서 "웹 검색(SearXNG)"에 체크하고 설치하면, Docker(Windows·macOS는 Docker Desktop) 안에서 SearXNG를 동작시키고, 확인한 뒤 URL(`http://<그 PC의 주소>:8888`)을 보여 줍니다. 그 URL을 로컬 LLM의 [고급 설정]의 "웹 검색용 SearXNG URL"에 입력합니다. 캐릭터의 웹 검색이 ON이면 필요할 때 모델이 검색하고, 답 뒤에 출처가 붙습니다. SearXNG는 동봉하지 않으며, 공식 Docker 이미지를 그대로 동작시킵니다. Docker Desktop은 큰 조직(직원 250명 이상 또는 연 매출 1,000만 달러 이상)에서 사용하려면 유료 계약이 필요합니다. Docker Desktop은 Windows 10 22H2·Windows 11 23H2보다 이전의 Windows(Windows 10의 오래된 버전이나 LTSC 버전 등)에서는 동작하지 않으므로, 그때는 Yaori의 PC 등 다른 PC에서 준비하세요(화면이 그렇게 알려 줍니다).
- **Brave Search로 웹 검색**: 아무것도 설치하지 않고 웹 검색을 하고 싶을 때는 Brave의 Brave Search API 키를 받아, 그 로컬 LLM의 [고급 설정]의 "Brave Search API 키"의 [설정]에서 입력합니다("API 키/로컬 LLM 설정"의 "Local LLM"의 [설정됨]으로 여는 창의 발화 AI 부분에서도 입력할 수 있습니다. 풀다운에는 나오지 않습니다). [고급 설정]의 "웹 검색용 SearXNG URL"이 비어 있는 로컬 LLM은 이 키로 검색합니다(URL이 있으면 SearXNG를 사용합니다). 검색어는 Brave로 보내집니다. 요금이나 무료로 쓸 수 있는 횟수는 Brave의 플랜에 따릅니다.
- **모델을 메모리에 올려 둔 채로 두기**: Ollama는 사용되지 않는 상태가 5분 계속되면 모델을 내립니다. "로컬 AI 모델 추가"에서 설치하면 항상 올려 둔 채로 둡니다(`OLLAMA_KEEP_ALIVE=-1`을 남기고 Ollama를 다시 시작합니다). [고급 설정]의 "▶ 이 PC에 설치"에서는 "모델을 항상 메모리에 올려 두기"에 체크했을 때만 그렇게 합니다. GPU 1장에서 동봉된 발화 모델을 동작시키는 llama-server는 다른 모델이 요청될 때까지 모델을 올려 둔 채로 둡니다.
- 캐릭터의 발언이 거부되었을 때, 캐릭터는 "상황에 맞지 않는 발언을 삼갔다"고 자신의 기억에 남깁니다(채팅에는 나오지 않습니다). 다시 시작해도 그 발언에 대한 답변을 다시 하지 않습니다(스스로 입을 다물기로 정한 발언도 같습니다).
- 모델이 일반 문장으로 거절한 경우("답변할 수 없습니다" 등)는 거부로 판별할 수 없으므로, 그대로 발언으로 표시됩니다.

USER(당신 자신)는 처음에 `user1` 한 명이 등록되어 있습니다. 이름이나 생년월일은 "설정"의 "사용자/페르소나" 칸에서 바꿀 수 있습니다. 메뉴(☰)의 "사용자/페르소나" 오른쪽의 "+ 추가"에서도 USER를 추가할 수 있습니다. USER를 "+ 추가"할 때도 ID 입력은 필요 없습니다(자동으로 붙습니다).

---

## 4. 시작과 중지

| 조작 | 방법 |
|---|---|
| 시작 | `start-all.cmd`(Linux는 `./start-all.sh`)(Akane Chat과 캐릭터) |
| 다른 화면 열기 | "설정"의 "AI Model Activity"의 "시작", 메뉴(☰)의 "SillyTavern/RisuAI에서 옮겨 오기"의 [API 키와 캐릭터를 선택해 옮겨 오기](시작되어 있지 않으면 시작합니다. 옮겨 오기가 한 번 성공하거나 캐릭터가 5명 이상이 된 뒤에는 "설정"의 같은 칸). "설정"의 "캐릭터"의 [Heaven's Door]. 메뉴와 "설정"의 [+ 추가]는 채팅 화면 위에 겹쳐 열립니다 |
| 전부 중지 | `stop-all.cmd`(Linux는 `./stop-all.sh`)("다른 시스템에서 이전" "캐릭터 추가"·Heaven's Door·캐릭터·Akane Chat·AI Model Activity에 일제히 중지를 요청하고, 각각의 종료 처리를 최장 30분 병렬로 기다린 뒤 Akane Chat → AI Model Activity 순서로 멈춥니다) |
| 캐릭터 한 명만 멈추기·깨우기 | Heaven's Door 캐릭터 목록의 "책으로 만들기"(중지)·"깨우기"(시작) |

- 중지는 되도록 `stop-all.cmd`로 하세요. 캐릭터의 기억 쓰기가 끝날 때까지 기다린 뒤 멈춥니다.
- Akane Chat 메뉴에 있는 전원 버튼("종료")에서는 종료할 범위를 고를 수 있습니다.
  - **전체 종료**(기본값): Akane Chat의 캐릭터와 다른 화면도 종료합니다. `stop-all.cmd`와 같은 절차로 Launcher가 화면과 캐릭터를 일제히 멈추고, 마지막으로 Akane Chat과 AI Model Activity를 멈춥니다. Akane Chat이 캐릭터를 직접 멈추는 일은 없습니다. 끝나면 Akane Chat에서 연 화면의 탭과 Akane Chat의 탭을 닫습니다(브라우저가 닫지 못하게 하는 탭에는 "이 창은 닫아도 됩니다"라고 표시합니다). 멈추지 않은 것이 있었다면 Akane Chat은 동작하는 채로 남고, Launcher 기록의 위치가 표시됩니다.
  - **채팅만 종료**: Akane Chat의 화면 프로세스만 멈춥니다. 캐릭터와 다른 화면은 동작하는 채로입니다. 나중에 `start-all.cmd`로 시작해도 동작 중인 캐릭터와 화면은 다시 시작하지 않습니다.
- 설정 페이지와 Heaven's Door에는 오른쪽 위와 오른쪽 아래에 "채팅" 버튼이 있습니다. 누르면 Akane Chat으로 돌아갑니다. Heaven's Door는 버튼으로는 종료하지 않습니다. Heaven's Door의 왼쪽 위에는 채팅과 같은 메뉴(☰) 버튼이 있어, 누르면 채팅과 같은 메뉴가 나옵니다(사용자·캐릭터·그룹 채팅 선택, 도구, 설정, 종료). 맨 아래의 [채팅]과 같은 줄의 왼쪽 끝에는 설정 페이지와 같은 순서로 메뉴와 같은 설정·업데이트·전원 아이콘이 있습니다. 설정 아이콘은 캐릭터 목록을 닫고 설정 페이지로 돌아가며, 업데이트 아이콘은 "Yaori 업데이트"를, 전원 아이콘은 "종료"를 엽니다(채팅 화면의 창이 열립니다. 메뉴의 같은 아이콘과 같습니다). 메뉴 버튼과 이 3개의 아이콘이 나오는 것은 채팅에서 연 설정 페이지 위에 캐릭터 목록을 열었을 때뿐입니다(채팅을 열기 전의 처음 설정 페이지에서 열었을 때는 나오지 않습니다).
- "캐릭터 추가"·"다른 시스템에서 이전"의 오른쪽 위 × 버튼은 그 화면만 종료합니다(확인은 없습니다). 작업 도중이면 마친 뒤 종료하고, Akane Chat에서 연 탭은 자동으로 닫힙니다. 다시 사용할 때는 Akane Chat에서 열면 시작합니다.
- **AI Model Activity는 채팅 화면 안에도 표시할 수 있습니다.** "설정"의 "기본 AI 모델" 다음의 "AI Model Activity"에서, "시작" 왼쪽에서 "채팅 화면 안에 표시"(기본값) 또는 "다른 탭에서 표시"를 고를 수 있습니다(브라우저마다 기억). "채팅 화면 안에 표시"에서 "시작"을 누르면 설정 탭을 닫고 채팅으로 돌아가, 채팅 화면 안에 나옵니다. 채팅 화면 안에서는 창이 가로로 길면 채팅의 오른쪽, 세로로 길면 아래에 표시되며, 창의 모양이 바뀌면 그 자리에서 전환됩니다. 사이의 경계선은 드래그(또는 선택한 뒤 화살표 키)로 움직일 수 있으며, 크기는 기억됩니다. 이때 오른쪽 위의 ×는 칸을 닫고 채팅을 전체 화면으로 되돌릴 뿐입니다. "다른 탭에서 표시"일 때의 ×도 탭을 닫을 뿐입니다. 어느 쪽이든 AI Model Activity는 동작하는 채로 집계를 계속하며, `stop-all.cmd`나 메뉴 전원 버튼의 "전체 종료"로 멈춥니다. 연 채로 새로 고침하면 다시 표시됩니다. "화면 안에 표시"로 연 채로 종료한 경우에는, 다음에 Akane Chat을 열었을 때 AI Model Activity가 자동으로 시작되어 원래대로 표시됩니다("다른 탭에서 표시"는 브라우저의 제한으로 자동으로 열 수 없습니다). 멀티 디스플레이에서 다른 화면에 두고 싶을 때는 "다른 탭에서 표시"로 합니다.
- **AI Model Activity의 POWER 아이콘**: 오른쪽 위의 ×와 연결 램프는 하나의 POWER 아이콘입니다. 기호의 색이 연결 상태입니다(검정(라이트 모드는 회색): 연결되지 않음, 빨강: 연결 중, 초록: 연결됨). 빨강이나 초록일 때 누르면 메뉴의 전원 버튼과 같은 "전체 종료" "채팅만 종료"를 고를 수 있습니다. 검정(회색)일 때 누르면 AI Model Activity와 설정(Heaven's Door)을 시작합니다(Akane Chat이 동작하지 않을 때는 `start-all.cmd`를 실행하세요). 채팅 화면 안의 AI Model Activity를 닫으려면 메뉴의 [AI Model Activity]를 다시 누릅니다. 연결 글자와 시계는 하나의 검은 표시에 나옵니다(다크 모드에서는 도트 표시이며, 연결 중에는 글자가 흐릅니다).
- **How long a reply took (Reply timing)**: under the meters of AI Model Activity, each reply of a Character is listed with its number of AI calls, their IN and OUT tokens together ("—" or " + —" marks calls whose AI service did not report the number) and its total seconds, newest first. Click a row (the newest is open already) to see its steps from the message to the end of the reply (waiting for its turn, Speech Intent, RAG search, recall, speech, typing, publishing and so on) and the AI model calls inside them (purpose, model, IN and OUT tokens), as bars on a time line with their seconds. Waiting for its turn names what it waited behind (an earlier reply, a late recall and so on) and the chat. Looking at attachments runs alongside the other preparation, and only the time spent waiting for it shows as "Waiting for the attachments". Use it to see where the time goes. The same is in the Character's console as one `[ReplyTiming]` line.
- 시작·중지 결과는 `launcher\data\log\launcher-latest.log`에 기록됩니다.
- **Linux에서는** 모든 프로그램이 창 없이 뒤에서 동작합니다(콘솔은 각 폴더의 `data/log/console.txt`). 브라우저는 화면이 있는 환경에서만 자동으로 열립니다. 열리지 않을 때는 브라우저에서 직접 `http://127.0.0.1:8010/` 주소를 여세요. 전원 버튼의 "전체 종료", 캐릭터와 다른 화면의 시작, Heaven's Door의 "책으로 만들기" "깨우기", 계정 BAN과 부활은 Windows와 똑같이 사용할 수 있습니다. "다른 시스템에서 이전"의 폴더 선택은 데스크톱에 zenity나 kdialog가 있으면 그 대화 상자를 사용하고, 없으면 폴더 경로를 입력합니다.
- **콘솔 로그**: 모든 시스템(Akane Chat·각 캐릭터·AI Model Activity·Heaven's Door·"캐릭터 추가"·"다른 시스템에서 이전"·Launcher)이 같은 방법으로 각자 폴더의 `data\log\console.txt`에 기록합니다(각 줄에 일시. 오류는 `[ERROR]`, 경고는 `[WARN]` 붙음). 시작 도중에 멈춘 경우(파일이 없음, 설정 오류 등)의 오류도 기록됩니다. 이전 3회분은 `console1.txt` 등으로 남습니다.
- 표시 중인 콘솔 창은 오류로 끝났을 때는 닫히지 않고 멈춥니다(키를 누르면 닫힙니다).
- Launcher(`start-all.cmd`)는 이미 동작 중인 것을 다시 시작하지 않습니다(`launcher-latest.log`에 `RUNNING ... (not started again)`). 동작 중인지 여부는 각 프로그램이 시작 직후부터 종료까지 계속 쥐고 있는 잠금(캐릭터는 `ownership\lock.sqlite`, Akane Chat·AI Model Activity·Heaven's Door·D4C는 `data\instance\lock.sqlite`)으로 확인하므로, 시작 도중인 것도 동작 중인 것으로 취급하며, 같은 포트를 다른 앱이 쓰고 있어도 동작 중이라고 보지 않습니다. Heaven's Door의 편집 화면이 열려 있는 캐릭터는 시작하지 않고 오류로 기록합니다. 그래도 이중으로 시작되었을 때는 두 번째가 "이미 실행 중"(already running)이라는 경고를 `console.txt`에 남기고 바로 끝나며, 동작 중인 쪽에는 영향이 없습니다. 중지(`stop-all.cmd`·"전체 종료")도 이 잠금에 기록된 프로세스 번호와 앱 이름으로 상대를 정하므로, 같은 포트를 쓰는 다른 앱을 멈추는 일은 없습니다. Launcher의 시작·중지 오류는 설정의 "최근 오류"에도 표시됩니다.
- **화면을 모두 닫으면 10분 뒤에 멈춥니다**: 열려 있는 화면(채팅·설정·Heaven's Door·캐릭터 추가·다른 시스템에서 이전·AI Model Activity)은 30초마다 열려 있다는 것을 서버에 알립니다(백그라운드 탭에서는 브라우저가 1분에 한 번 정도로 늦출 수 있습니다). Akane Chat은 1분마다 자신의 화면과 실행 중인 다른 화면에서 온 마지막 알림을 확인하고, 10분 동안 어느 화면에서도 알림이 없으면 서버와 캐릭터를 멈춥니다. 다른 화면이 하나라도 열려 있는 동안은 멈추지 않습니다. Akane Chat의 화면을 한 번도 열지 않았을 때(브라우저를 열지 않고 시작했을 때 등)는 이 방식으로는 멈추지 않습니다(`stop-all.cmd`로 멈추세요). 캐릭터 편집의 [상시 가동]에 체크한 캐릭터는 멈추지 않고 자율 연구나 SNS 참여를 계속합니다(그 캐릭터가 쓸지도 모르므로 이 PC의 로컬 서버도 동작하는 채로). 다시 사용할 때는 `start-all.cmd`를 실행합니다.
- 모든 시스템의 최근 오류는 "설정" 맨 아래의 "최근 오류" → "오류 표시"에서 한꺼번에 확인할 수 있습니다(Akane Chat이 동작하지 않아도 볼 수 있습니다. 설정 페이지를 띄우고 있는 Heaven's Door가 직접 로그를 읽습니다)(각 시스템의 서로 다른 오류를, 마지막으로 일어난 순서로 시스템마다 최대 20건. "복사"로 텍스트로 복사할 수 있습니다). 같은 오류는 한 건으로 묶이며, 열면 몇 번 일어났는지와 처음과 마지막으로 일어난 일시와 버전이 나옵니다. 아무리 오래전의 오류도 나옵니다(각 프로그램의 `data/log/errors.txt`를 읽습니다). D4C는 화면 이름(다른 시스템에서 이전)으로 표시합니다.
- 캐릭터와 각 화면의 콘솔 창은 기본적으로 표시되지 않습니다. 표시하고 싶을 때는 `launcher\config\settings.json`의 `consoleWindows`를 `"visible"`로 하세요(`characters`: 캐릭터, `screens`: Akane Chat·AI Model Activity·Heaven's Door·"캐릭터 추가"·"다른 시스템에서 이전"). Launcher·Akane Chat·Heaven's Door 중 어디에서 시작하든 이 설정을 따릅니다.

### Heaven's Door의 "책으로 만들기" "깨우기"

캐릭터는 동작하는 동안에는 Heaven's Door에서 읽고 쓸 수 없습니다. 캐릭터 목록의 각 캐릭터에 상태(실행 중/중지됨)가 표시됩니다.

- **책으로 만들기**(인간): 누르면 바로(확인 없이) 그 캐릭터 자신에게 중지를 요청합니다. 기억 쓰기를 마친 뒤 멈추고, 편집할 수 있게 됩니다. 채팅에는 아무 말 없이 멈추므로, 채팅 쪽에서는 갑자기 응답이 없어진 것처럼 보입니다. 멈추지 않는 경우에는 강제 종료하지 않고 그 사실을 표시합니다.
- **깨우기**: 그 캐릭터의 `start.cmd`로 시작합니다. 캐릭터는 자신의 `.env`의 API 키를 그대로 사용합니다. 편집 화면을 열고 있는 동안에는 누를 수 없습니다. 계정 BAN한 캐릭터의 "깨우기"를 누르면 "BAN한 캐릭터를 부활시키겠습니까?"라고 묻습니다. "YES"면 부활해서 시작하고, "NO"면 아무것도 바뀌지 않습니다([7. 캐릭터 계정 BAN](#7-캐릭터-계정-ban)). 시작을 확인하지 못한 경우에는 그 캐릭터 로그의 위치를 표시합니다.
- **유지 관리/다시 시작**(AI·안드로이드): 멈추기 전에, 캐릭터가 스스로 고른 채팅에 "유지 관리로 잠시 자리를 비운다"는 뜻의 한 문장을 자신의 말로 남깁니다(AI 모델을 사용합니다). 한 문장을 남기지 못한 경우(Akane Chat이 멈춰 있음, AI 모델이 응답하지 않음 등)에도 중지는 하며, 그 이유를 표시합니다.
  - 깨워서 Akane Chat에 연결되면, 자리를 비운다고 말한 것과 같은 채팅에 "돌아왔다"는 뜻의 한 문장을 자신의 말로 한 번만 남깁니다. 그 채팅이 없어졌거나 캐릭터가 멤버가 아니게 된 경우에는 아무 말도 하지 않습니다.
- **전뇌화 의체**: 목록의 "멈출 때"에서 책으로 만들지 유지 관리로 할지를 캐릭터마다 고를 수 있습니다(기본값은 책으로 만들기). 선택은 `servers\heavens-door\data\stop-styles.json`에 저장됩니다.
- 실패했을 때는 위의 메시지에 더해 그 캐릭터의 줄에도 표시됩니다.
- **서버가 멈춰 있었을 때**: Heaven's Door 화면을 연 채로 그 서버만 멈추는 일이 있습니다(배포 후 등). 화면은 "책으로 만들기" "깨우기"를 누르기 전·10초마다·탭으로 돌아왔을 때 서버의 응답을 확인합니다. 멈춰 있으면 화면 맨 위에 "다시 시작합니다"라고 표시하고 Akane Chat에 시작을 요청해, 다시 시작한 서버에서 페이지를 다시 불러옵니다(묻지 않습니다). 멈춰 있던 동안 누른 조작은 실행되지 않았으므로, 상태를 확인한 뒤 다시 누르세요. Akane Chat도 멈춰 있을 때는 그 사실을 표시하고, Akane Chat이 시작되면 다시 시작합니다.
  - "캐릭터 추가" "다른 시스템에서 이전" 화면도 같습니다. 캐릭터 추가에서 입력 중인 내용이나 이전 미리 보기에서 고른 내용이 있을 때는 페이지를 다시 불러오지 않고 그대로 둡니다.
  - 화면을 자체 × 버튼으로 종료했을 때는 탭이 열려 있어도 다시 시작하지 않습니다.

---

## 5. 캐릭터 추가

Akane Chat 메뉴(☰)의 "캐릭터(AI)"의 [+ 추가]나 "설정" → "캐릭터"의 [+ 추가]를 누르면 "캐릭터 추가" 화면(Heaven's Door의 `/create/`)이 채팅 화면 위에 겹쳐 열립니다. 어느 쪽이든 같은 화면이며, 성별·유형과 생년월일, "인지·기억", "고급 설정", AI 모델의 [고급 설정]까지 입력할 수 있습니다(메뉴에서 열었을 때도 AI 모델의 [고급 설정]이 나옵니다). 캐릭터 [편집]과 같은 배치이며, 다른 점은 성별·유형과 생년월일을 고를 수 있다는 것([편집]에서는 표시만)과 버튼 이름([추가], [캐릭터 카드로 만들기])입니다.

- 배치는 "편집"과 같습니다: [캐릭터 카드로 만들기], 이름(필수)｜성별·유형(Prosthetic이라면 전뇌화 전의 성별)｜생년월일(한 줄), SNS/게시판 참여, AI 모델(필수. 처음에는 "기본 AI 모델"), 프로필, 캐릭터 이미지(2:3으로 잘라내기), 캐릭터 카드([내보내기]).
- "캐릭터 카드로 만들기"로 캐릭터 카드(PNG)를 고르면 이름과 프로필이 들어갑니다(Yaori 캐릭터 카드라면 생년월일·유형·AI 모델도). 카드의 성격과 첫 인사도 함께 사용됩니다. "캐릭터 카드 빼기"로 카드를 쓰지 않게 됩니다.
- SNS/게시판 참여는 "편집"과 마찬가지로 [설정]에서 접속처를 입력하고 [연결]을 고를 수 있습니다. 캐릭터를 만든 뒤 새 캐릭터에 설정됩니다([연결 확인]은 캐릭터가 생긴 뒤 "편집"에서 사용할 수 있습니다). 이 캐릭터가 글을 쓸 수 있는지의 표시도 "편집"과 마찬가지로 나옵니다(성별·유형과 "일본 국내용 서비스" 표시에 맞춰 바뀝니다).
- [내보내기]는 지금 입력 중인 내용으로 캐릭터 카드(PNG)를 내보냅니다(이름을 입력하면 누를 수 있습니다).
- [추가]를 누르면 새 캐릭터가 만들어지고 Akane Chat에 등록됩니다. 그 뒤 캐릭터가 Akane Chat에 연결되기를 최장 3분 기다리며, 연결되면 "캐릭터 추가" 화면이 닫힙니다. 만들지 못했을 때는 이유가 표시되고 아무것도 바뀌지 않습니다.
  - "등록은 끝났지만 아직 연결되지 않았다"고 표시되었을 때(시작에 시간이 걸리고 있음, 시작에 실패함)는 캐릭터가 만들어져 있습니다. 같은 캐릭터를 다시 만들지 말고, 캐릭터 목록과 그 캐릭터의 시작 로그를 보세요.
  - "Akane Chat에서 응답이 없어 캐릭터가 등록되었는지 확인하지 못했습니다"라고 표시되었을 때는 캐릭터 폴더를 남겨 둡니다. Akane Chat이 동작하는지 확인하고 캐릭터 목록을 보세요. 목록에 없으면, 다음에 캐릭터를 추가하거나 포크할 때 남은 폴더가 정리됩니다.
- "편집"에서는 같은 자리의 [캐릭터 카드 불러오기]로 캐릭터 카드를 불러올 수 있습니다. 이름과 프로필이 들어가며, [저장]으로 캐릭터 카드의 성격·첫 인사·이미지도 씁니다(성별·유형, 생년월일, 그 밖의 설정은 바뀌지 않습니다). AI 모델의 [고급 설정]도 [편집] 안에 있습니다(메뉴의 [편집]도).
- 여기서 입력하지 않은 설정은 기본값이 됩니다. 만든 뒤 캐릭터 [편집]이나 Heaven's Door의 편집 화면에서 바꿀 수 있습니다.
- 만드는 것은 뒤에서 동작하는 Heaven's Door의 "캐릭터 추가"입니다(Heaven's Door의 일부. 전체 항목 화면은 `http://127.0.0.1:8030/create/`). Heaven's Door는 필요하면 자동으로 시작되며, 그 화면을 열고 있지 않으면 끝난 뒤 멈춥니다.

Akane Chat 메뉴(☰)의 "캐릭터(AI)"에 있는 [+ 추가]나, "설정" → "캐릭터"의 [+ 추가]를 누르면 "새 캐릭터에게 생명을 불어넣기"가 나오고, 모든 항목이 있는 "캐릭터 추가" 화면이 열립니다(Heaven's Door가 실행 중이 아니면 먼저 시작합니다). Heaven's Door의 캐릭터 목록에는 캐릭터를 만드는 버튼이 없습니다. 아래는 이 화면의 설명입니다.

- 이 화면에도 **[SNS/게시판 참여]**(성별·유형 설명 아래)와 캐릭터 카드의 **[내보내기]**(캐릭터 이미지 아래)가 있습니다. SNS/게시판 참여는 Akane Chat의 "+ 추가"와 마찬가지로 [설정]에서 접속처를 입력하고 [연결]을 고를 수 있습니다. 입력한 설정은 새 캐릭터의 `.env`에 함께 쓰이며, 캐릭터의 첫 시작부터 사용됩니다([연결]을 고르지 않으면 연결하지 않고 설정만 들어갑니다. [연결 확인]은 캐릭터가 시작된 뒤 Akane Chat의 "편집"에서 사용할 수 있습니다). [내보내기]는 지금 입력 중인 내용(고른 이미지, 없으면 불러온 캐릭터 카드의 이미지, 그것도 없으면 기본 이미지)으로 캐릭터 카드(PNG)를 내보냅니다(이름을 입력하면 누를 수 있습니다).

### 화면 배치

"캐릭터 추가"의 생성 화면과 Heaven's Door의 편집 화면은 배치가 같습니다(Akane Chat의 "편집"은 이름·AI 모델·프로필·캐릭터 이미지와 "인지·기억" "고급 설정". [6. 캐릭터 편집](#6-캐릭터-편집)).
모든 항목은 "제목 → 설명 → 입력 칸" 순서로 표시됩니다. 필수 항목(이름과 AI 모델)에는 빨간 * 가 붙습니다.
설명은 화면 오른쪽 위(Akane Chat과 Heaven's Door의 편집 화면에서는 그 제목 옆에도)의 "설명 표시"에 체크했을 때만 표시됩니다(기본값은 OFF. 세 화면에서 공통인 설정이며, Akane Chat에 저장됩니다). "캐릭터 추가"에는 언어 선택이 없습니다. 화면의 언어는 "설정"의 "UI 설정"에서 고른 언어가 됩니다([10. 언어와 시간대](#10-언어와-시간대)). Heaven's Door 편집 화면의 제목 옆 "설명 표시"는 편집 화면을 연 채로 바꿀 수 있습니다. 편집 화면에는 언어 선택이 없습니다(캐릭터가 말하는 언어와 헷갈리기 때문. 화면의 언어는 "설정"의 "UI 설정"에서 고릅니다). 되돌릴 수 없음을 알리는 주석(미설정에서 정한 유형 등)과 상태 표시는 OFF여도 표시됩니다.

1. 맨 위의 한 줄: 이름 ｜ 성별·유형 ｜ 생년월일(캐릭터 ID는 표시하지 않습니다). 성별·유형의 설명은 그 아래. 그 아래에 [SNS/게시판 참여](Heaven's Door의 편집 화면에서는 이름 줄 위에 [캐릭터 카드 불러오기]도)
2. AI 모델(전체 너비): 설명은 선택 칸 위, AI 모델의 폴백 순서·Aux 모델의 폴백 순서·Embedding 모델(그 AI 모델의 것)·API 키를 찾는 순서([API 키 설정](#api-키-설정))는 선택 칸 아래. 선택 칸 오른쪽의 **[고급 설정]**에서 그 AI 모델의 세부 설정(Aux 모델의 [고급 설정]도)과 맨 아래의 Embedding 모델을 바꿀 수 있습니다. "캐릭터 추가"에서는 저장한 설정이 만들 때 함께 전달되어 캐릭터의 첫 시작부터 사용됩니다(템플릿의 설정은 바뀌지 않습니다)
3. 프로필(카드의 description): 제목, 카드의 어느 항목을 고쳐 쓰는지의 설명, 입력 칸
4. "캐릭터 이미지": 제목(프로필과 같은 모양) 아래에 왼쪽 정렬로 이미지 버튼("캐릭터 추가"는 "이미지 변경" "이미지 빼기", Heaven's Door는 "이미지 변경")과 그 상태. 그다음 줄에 "캐릭터 카드" 제목과 "내보내기" 버튼
5. "인지·기억" 틀(아래 19항목의 번호 순서: 획득 자기인식, 관심사, "그룹 채팅에서는 경량 모델(Aux 모델)이 발언 여부를 판단", "관심사·획득 자기인식을 호버 표시", 단기 기억, 검색 증강(RAG / Lorebook. 유형이 AI·Synthetic인 캐릭터), 일화 기억, 절차 기억(미구현. 회색 줄), 장기 기억, "자율 연구"(체크하면 그 설정이 들여쓰기되어 나옵니다. 유형이 AI인 캐릭터는 체크할 수 없습니다), 연구 기억, 완전 기억, 기억 감쇠(미구현. 회색 줄), 외부 기억, 머릿속 회의)
6. "고급 설정" 틀(타이핑 속도, 성격, 첫 인사, "system_prompt 사용" "post_history_instructions 사용". Heaven's Door에서는 포크도)

AI 모델 설명(선택 칸 위):

- "AI 모델은 주로 대화와 사고에 사용합니다. 캐릭터의 마음의 움직임(기억 정리나 발언 판단 등)에는 AI 모델과 같은 프로바이더의 Aux 모델을 사용합니다. 대화 기억과 연구 기억을 떠올리는 검색에는 Embedding 모델을 사용합니다. Embedding 모델은 AI 모델마다 정해지며, 선택하지 않았다면 기본값(같은 회사의 1536차원 모델, 없으면 등록한 로컬 LLM, 그것도 없으면 API 키가 있는 회사의 것)을 사용합니다. [고급 설정]에서 다시 선택할 수 있습니다."
- "여러 프로바이더의 API 키를 설정하면 오류가 발생했을 때 프로바이더를 넘나들어 폴백합니다."

"인지·기억" 틀에서는:

- 기억과 인지의 이름은 다음 19항목입니다. 일본어 화면에서는 이름 뒤에 영어를 ( )로 덧붙입니다. 틀에 줄이 있는 것은 이 번호 순서로 늘어섭니다. 7 절차 기억과 13 기억 감쇠는 아직 만들지 않았으므로, 회색의 조작할 수 없는 줄에 "아직 구현되지 않았습니다(지금은 아무것도 하지 않습니다)."라고 나옵니다("설명 표시"가 OFF여도 나옵니다).

| 번호 | 이름 | 설명 |
|---|---|---|
| 1 | 속성 설정(Character Card) | 캐릭터의 기본 설정(편집 화면 위쪽 칸) |
| 2 | 획득 자기인식(Acquired Identity) | 나중에 몸에 익힌 자기 인식·역할·숙명 |
| 3 | 관심사(Active Context Domain) | 지금 신경 쓰이는 화제를 7±2건으로 정리한 것 |
| 4 | 단기 기억(Live conversation / Current Chat) | 최근의 발언 |
| 5 | 검색 증강(RAG / Lorebook) | 자료를 매번 넣거나, 화제에 맞춰 찾아서 넣는다 |
| 6 | 일화 기억(Recent Episodic Memory) | 사건을 정리한 에피소드의 기억 |
| 7 | 절차 기억(Procedural memory) | 미구현 |
| 8 | 장기 기억(Long-term Memory) | 잠든 동안 기억을 정착시킨다 |
| 9 | 자율 연구(Autonomous Research) | 깨어 있는 동안 궁금한 것을 스스로 조사한다 |
| 10 | 연구 기억(Semantic Knowledge) | 자율 연구로 익힌 것 |
| 11 | 완전 기억(Direct Chat Archive) | 채팅 기록의 전문 검색 |
| 12 | 기억 상기(Unified Recall / Deliberate Recall) | 기억을 찾는 것(모호·의미·키워드). 틀에는 줄이 없습니다 |
| 13 | 기억 감쇠(Memory decay / Unintentional forgetting) | 미구현 |
| 14 | 외부 기억(Web Search) | 필요할 때 웹을 조사하고 채팅의 링크를 연다 |
| 15 | 일정표(Schedule / Reminder) | 일정에 적은 것을 그 시각에 알린다. 틀에는 줄이 없습니다 |
| 16 | 자율 발화(Speech Intent / Speak) | 말할지 여부의 판단과 발언, 입을 다문 이유를 기억하는 것 등. 틀에는 줄이 없습니다 |
| 17 | 개념 지도(Concept Map) | 사람·개념·가치관과, 그와 관련된 기억의 지도. 틀에는 줄이 없습니다 |
| 18 | 인지 구조(Cognitive structure / Gestalt) | 경험에서 파악하는 방식을 만들고, 자신의 입장·역할을 안다. 틀에는 줄이 없습니다 |
| 19 | 머릿속 회의(Deliberation) | 신중하게 생각할 때 마음속에 상담 상대를 불러 회의한다 |

- **Active Context의 화제와 장면에 따른 전환**: 캐릭터는 스스로 관심사를 화제별로 묶고 각 화제에 짧은 이름을 붙입니다(이름을 붙이는 방법과 묶는 방법은 캐릭터가 정합니다). 답하기 전에 "지금 무슨 일이 일어나고 있는지" 판단할 때, 그 장면에서 마음의 앞에 있는 화제도 스스로 말합니다. 장면이 바뀌어 다른 화제가 앞에 오면, 그 화제의 관심사와 그에 관련된 획득 자기 인식(문맥으로 고르는 것)이 함께 앞에 나옵니다. 다른 화제의 관심사도 사라지지 않고 그 뒤에 남으며, 이전 장면으로 돌아가면 원래대로 돌아옵니다. 핵심 획득 자기 인식은 장면에 따라 바뀌지 않습니다.
- **예상과 장면을 다시 보기**: 답하기 전에 "지금 무슨 일이 일어나고 있는지"를 판단할 때, 캐릭터는 다음에 일어날 것 같은 일(상대가 어떻게 받아들일지, 다음에 무슨 일이 일어날지)도 말할 수 있습니다. 말할지 말지는 캐릭터가 정합니다. 말한 예상은 누군가 반응하기 전에 답과 함께 남습니다. 밤(3:00)에 캐릭터 스스로 각 예상을 그 뒤에 이어진 발언과 대조해 "예상대로", "달랐다", "아직 모르겠다"를 판단합니다. 보는 것은 그 답 바로 뒤의 발언 10건까지입니다(자신의 다음 발언도 셉니다. 그 뒤의 이야기는 다른 장면으로 봅니다). 다른 누구(USER나 다른 캐릭터)도 아직 반응하지 않은 예상은 보지 않고 다음 밤을 기다립니다(자신의 다음 발언은 예상에 대한 반응이 아닙니다). "아직 모르겠다"인 예상은 발언이 더 이어진 밤에 다시 보며, 10건이 지나도 모르겠으면 그대로 둡니다. 달랐던 예상은 그때의 사물을 보는 방식과 함께 캐릭터에게 돌아가고, 캐릭터는 그 장면을 다르게 볼지 그대로 둘지를 스스로 정합니다. 예상은 맞든 틀리든 지워지지 않습니다.
- **자율 연구**는 "자율 연구"에 체크한 캐릭터가 합니다. 유형이 AI인 캐릭터는 체크할 수 없습니다. 연구 기억은 체크하지 않아도 열람·편집할 수 있습니다.
- 자율 연구의 시작 임계값·간격·시각(Synthetic에서는 시간대 제한 없이 연구할 수 있다는 설명)은 "자율 연구"에 체크되어 있는 동안만 표시됩니다. 체크를 해제해 숨겨진 동안에도 입력한 값은 유지됩니다.
- "자율 연구 간격(분)"은 자율 연구 1회분(캐릭터가 연구를 시작해 "오늘은 여기까지"라고 매듭지을 때까지)과 다음 1회분 사이의 간격입니다. 1회분 안의 AI 호출은 연이어 합니다. 도중에 멈추는 것은 제자리걸음이 되었을 때(같은 것의 반복, 1회분이 200걸음을 넘었을 때 등. 아래의 "제자리걸음 중지")입니다. 다음 1회분은 마지막 호출에서 간격을 두고 시작됩니다. 1~120의 정수이며, 기본값은 30분(미설정 캐릭터도 30분). 설명: "간격을 좁히면 연구는 진척되지만 API 이용료에 주의하세요." 변경은 바로 반영되며, 실행 중인 연구는 일단 멈췄다가 새 간격으로 이어집니다. AI 유형에는 없습니다. 캐릭터의 인지 상태(진단)에도 읽기 전용으로 표시되며, 연구 로그에는 간격(interval=…m)과 다음 호출 가능 시각이 나옵니다.
- 긴 웹 페이지는 나누어서, 한 부분당 한 번의 AI 호출로 읽습니다. 한 부분의 크기는 캐릭터의 AI 모델(과 폴백 대상)이 안전하게 읽을 수 있는 양입니다: 가장 작은 컨텍스트 윈도의 약 80%에서 지시분(약 4,000)과 답의 몫(가장 작은 max_tokens)을 뺀 양입니다(24,000자보다 작게 하지 않으며, 200,000자까지. 모델의 크기를 알 수 없을 때는 24,000자). 컨텍스트 윈도가 작은 모델(동봉된 로컬 모델 등)에서는 24,000자가 됩니다. 연구가 도중에 멈췄을 때(대화가 시작되어 연구를 양보했을 때 등)는 다음 회차에 멈춘 곳부터 이어 갑니다: 같은 페이지의 다음 부분과 아직 읽지 않은 페이지입니다. 다 읽은 페이지를 다시 가져오거나 다시 읽지는 않습니다. 같은 부분이 3회 연속 실패했을 때는 그 부분을 건너뛰고(그 페이지는 실패로 처리), 연구가 멈춘 채로 남지 않게 합니다. 연구 로그([ResearchIngestion])에는 페이지 번호·부분 i/n·부분의 크기가 나옵니다.
- 시각은 "자율 연구 시작과 종료 시각"이라는 하나의 제목 아래에 설명이 있고, 그 아래에 시작 시각과 종료 시각 입력 칸이 가로로 늘어섭니다.
- 관심사와 단기 기억은 켜고 끄는 것이 아니라 건수로 정하는 항목이므로, 제목 앞에 체크된(바꿀 수 없는) 체크 박스가 있습니다(건수를 0으로 하면 사용하지 않습니다).
- 단기 기억은 제목 아래에 설명(최근 대화를 지정한 수만큼 단기적인 기억으로 유지한다는 것. 적게 하면 집중력이 높아지고, 많게 하면 많은 것을 기억해 둘 수 있다는 것)이 있고, 그 아래에 수 입력 칸이 있습니다.
- 유형이 Human·Prosthetic이고 장기 기억이 켜진 캐릭터는 잠들면 단기 기억이 끊어집니다: 밤의 장기 기억 정리가 무사히 끝나면, 그때까지의 대화(와 USER가 붙인 이미지)는 단기 기억에서 빠지고 일화 기억·장기 기억·완전 기억에서 떠올리게 됩니다. 정리하는 동안 도착한 발언은 단기 기억에 남습니다. 정리가 실패했을 때는 끊지 않습니다. AI·Synthetic과 장기 기억이 꺼진 캐릭터는 끊지 않습니다. 대화 기록은 사라지지 않습니다.
- 일화 기억·장기 기억·완전 기억의 체크는 하나씩 다른 줄에 있으며, 각각 바로 아래에 설명이 표시됩니다.
  - 일화 기억: 사건을 에피소드로 정리해, 채팅을 넘어 떠올리기 쉬워집니다. 대화에 들어가는 것은 최근 36시간의 에피소드와, 그보다 오래된 에피소드 중 지금의 화제에 맞는 것(장기 기억과 마찬가지로 단어와 Embedding 모델의 의미의 가까움으로 찾습니다. Embedding은 밤에 만듭니다)입니다. 정리한 에피소드는 지우지 않고 가지고 있습니다. 장기 기억은 이 에피소드를 전제로 하므로, 장기 기억을 ON으로 하면 일화 기억도 ON이 되고, 일화 기억을 OFF로 하면 장기 기억도 OFF가 됩니다. 에피소드 정리에 Aux 모델을 사용하므로 API 이용료에 주의하세요.
  - 장기 기억도 ON인 캐릭터에서, PC가 밤에 꺼져 있었던 등의 이유로 장기 기억으로 가져오기가 늦어진 날은, 아직 가져오지 않은 에피소드를 36시간이 지나도 대화에 계속 넣습니다(7일까지). 가져오기가 끝나면 36시간으로 돌아갑니다.
  - 장기 기억: 매일 밤 일화 기억의 에피소드에서 사건·약속·관계 변화 등을 요약한 기억을 만들고, 이야기의 의미와 말 양쪽으로 찾아 떠올립니다(오늘의 대화는 밤의 정리 후부터 들어갑니다). 일화 기억의 에피소드를 전제로 하므로, ON으로 하면 일화 기억도 ON이 됩니다. Aux 모델로 기억을 정리하고 Embedding 모델도 사용하므로 API 이용료에 주의하세요. 밤의 정리는 일화 기억의 에피소드로 장기 기억을 만듭니다(아직 에피소드가 되지 않은 대화는 먼저 에피소드로 정리합니다. 하나뿐인 발언이나 정리하지 못한 발언은 그대로 사용합니다). OFF인 동안에는 장기 기억에서 떠올리는 것도, 밤의 기억 정리도 하지 않습니다. ON으로 되돌리면 다음 밤에 OFF였던 동안의 대화도 함께 정리합니다(OFF가 길었을 때는 정리에 며칠 밤이 걸리고, 그만큼 Aux 모델 이용료가 듭니다).
  - 장기 기억이나 완전 기억이 ON인 캐릭터는 답변 전에 "무엇을 떠올리고 싶은지"를 스스로 생각해 찾습니다(의도적 상기). 대화에서 자동으로 떠오르는 기억에 더해, 캐릭터가 떠올리려 한 기억이 먼저 전달됩니다. 찾지 못했을 때는 지어내지 않고 "떠올릴 수 없다"고 말하기도 합니다. 답변마다 Aux 모델 호출이 1회 늘어납니다.
    - 장기 기억은 의미의 가까움으로 찾는 Embedding 모델과, 문자를 대조해 찾는 키워드 검색(BM25) 양쪽으로 매번 찾고, 결과를 순위로 합칩니다. Embedding 모델이 없을 때는 키워드 검색만으로 찾습니다(사용 방법을 고르는 풀다운은 없습니다. 항상 양쪽을 사용합니다). 키워드 검색은 API 요금이 들지 않습니다. 문자를 3글자씩 대조하므로, 일본어의 2글자 단어(「記憶」 등)만으로는 찾을 수 없습니다.
  - "처음 ~한 것" "마지막으로 ~한 것은"처럼 처음·마지막을 떠올리고 싶을 때, 캐릭터는 찾은 것을 시각 순서로 늘어놓고 찾습니다(여러 번 있었던 일이라도 가장 오래된 대화에 닿습니다). 떠올릴 때는 바꿔 말한 단어(키스·뽀뽀·입맞춤 등)도 함께 찾습니다. 장기 기억에는 처음 있었던 일을 "처음"이라고 분명히 남기고, 매일같이 반복되는 일은 매번 남기지 않고 습관으로 정리합니다.
  - 처음·마지막을 단어로 찾을 때는 찾은 곳을 "사건"(틈을 두지 않고 이어진 하나의 대화)마다 하나로 묶어, 세 사건까지 떠올립니다. 그 일을 화제로 삼았을 뿐인 대화가 적중을 다 채우지 않으므로, 실제로 있었던 때까지 닿습니다. 캐릭터는 가장 오래된 것이 화제로 삼았을 뿐인 것일 수 있다는 것을 전달받고, 앞뒤 발언으로 무엇이 있었는지를 가려냅니다.
  - "단어로" 찾을 때 찾지 않는 것은 지금 캐릭터에게 보이는 발언과, 일화 기억(최근 사건의 기억)이 지금 떠올리고 있는 발언뿐입니다(일화 기억의 가장 오래된 한 묶음은 단어로도 찾습니다). 시간으로는 끊지 않습니다. 일화 기억이 OFF인 캐릭터(새 캐릭터의 기본값)는 지금 보이는 발언 이외를 모두 찾습니다.
  - 찾은 발언이 매우 길어 떠올릴 수 있는 양에 들어가지 않을 때는 단어 주변을 더 짧게 잘라 내서 넣습니다(통째로 빼지 않습니다).
  - 캐릭터가 직접 쓴 긴 문장이나 코드 블록(자신에 대해 쓴 것·약속·만든 것·이름 붙인 것)도 장기 기억에 남습니다.
  - 새로운 대화에서 예전에 기억한 것이 바뀌었거나 틀렸다는 것을 알게 되면, 밤의 정리에서 새 기억이 지금의 견해가 됩니다. 예전 기억은 지워지지 않고 남습니다. 캐릭터가 그 일을 떠올릴 때는 지금의 견해와 함께 '과거에 이렇게 생각했다'(언제부터 언제까지, 상황이 바뀐 것인지 잘못 알았던 것인지)도 떠올립니다. 예전 기억만 떠올리는 일은 없습니다. 대화로는 어느 쪽이 맞는지 알 수 없을 때는 둘 다 지금의 기억으로 남고, 하나를 떠올리면 다른 기억과 어긋난다는 것도 알 수 있습니다.
  - 캐릭터는 떠올리고 싶은 것을 "단어로"(그때 말한 단어 그 자체) 찾을지 "의미로"(무슨 이야기였는지) 찾을지를 스스로 정하고, 알면 "언제"도 씁니다. "단어로" 찾을 때는 장기 기억을 거치지 않고, 완전 기억의 모든 대화에서 그 단어를 포함한 발언을 직접 찾아, 찾은 발언을 그 앞뒤와 함께 가장 먼저 떠올립니다(긴 발언은 단어 주변을 잘라 냅니다). 지금 캐릭터에게 보이는 발언은 찾지 않습니다. 찾지 못하면 캐릭터에게는 "찾지 못했다"고 전해지며, 근처의 발언으로 대신하지 않습니다.
  - 완전 기억: "이 캐릭터가 참여한 모든 채팅의 발언을 요약하지 않고 그대로, 지금 대화와 같은 말을 포함한 곳을 찾아 떠올립니다(채팅을 넘나들며, 오늘의 발언도). 장기 기억도 ON이면 떠올린 기억의 원래 발언을, 입력에 들어가는 범위에서 요약 대신 사용합니다. 기록을 찾는 일 자체에는 AI 모델을 쓰지 않지만, 캐릭터가 찾을 말을 스스로 생각할 때는 Aux 모델을 호출합니다. 떠올린 만큼 발언의 입력이 늘어납니다. 지금 보이는 최근 대화는 겹쳐 넣지 않습니다."
  - 장기 기억과 완전 기억이 둘 다 켜져 있을 때는, 완전 기억은 먼저 장기 기억으로 떠올린 기억의 원래 발언(그 기억의 근거가 된 발언)을 요약 대신 떠올립니다. 캐릭터가 떠올리려 한 기억은 근거 발언 전부를, 저절로 떠오른 기억은 근거 발언 중 지금 대화에 가장 가까운 3개까지입니다(기억마다의 수입니다). 그다음 남은 여유 범위에서 지금 대화의 단어로 과거 대화를 스스로도 찾습니다(장기 기억으로 정리되지 않은 대화도 단어가 맞으면 떠올릴 수 있습니다). 원래 발언을 찾지 못하거나 입력에 들어가지 않는 기억은 장기 기억의 문장을 다시 후보로 돌려 들어가는 만큼 떠올립니다(그것도 들어가지 않으면 그 기억은 떠올리지 않습니다).
- 장기 기억 정리는 매일 3시가 지난 뒤, 대화가 60분 이상 끊겼을 때 합니다. 캐릭터마다 시작을 0~29분 늦추므로, 모두가 동시에 AI를 호출하는 일은 없습니다.
- 획득 자기인식과 연구 기억은 체크를 해제하면 끌 수 있습니다(처음에는 켜짐). AI 호출을 줄이고 싶을 때 사용합니다. 연구 기억을 끄면 익힌 지식을 대화에서 떠올리지 않게 되며, 그를 위한 Embedding 모델 호출도 하지 않습니다(연구할지 여부는 "자율 연구"로 정해집니다). 획득 자기인식을 끄면 장기 기억을 정리할 때 획득 자기인식을 만들지 않고, 발언에도 사용하지 않습니다. 어느 쪽이든 지금 있는 것은 사라지지 않으며, 켜면 다시 사용합니다.
- "그룹 채팅에서는 경량 모델(Aux 모델)이 발언 여부를 판단"(처음에는 켜짐): 켜져 있으면 그룹 채팅에서 말할지 여부와 대화의 무게에 맞는 답하는 방법을 Aux 모델(Speech Intent)이 먼저 정한 뒤 말합니다(잡담은 Aux 모델이, 신중해야 하는 것은 AI 모델이, 숙고는 머릿속 회의 뒤에 숙고 모델이 씁니다). 체크를 해제하면 개별 채팅과 마찬가지로, Speech Intent를 거치지 않고 캐릭터가 "말할지 여부"와 답하는 방법을 그 자리에서 정해 그대로 답합니다(Aux 모델이 AI 모델과 다르면 개별 채팅과 같이 Aux 모델이 답하는 방법을 고르고 잡담이면 그대로 답하며, 같으면 평소의 답은 AI 모델이 1회에 답합니다. 숙고를 고르면 상의와 마지막 답의 호출이 늘어납니다). 생략되는 것은 말할지 여부를 먼저 정하는 호출뿐이라 그만큼 빨라지지만, 전체 시간은 답하는 방법과 모델에 따라 다릅니다. 이때 캐릭터 모델의 최대 컨텍스트 크기가 131,072토큰 이상이면, 자신을 기다리는 다른 채팅의 새 발언도 함께 보고 그쪽에서 말하는 것을 선택할 수 있습니다. 그보다 작은 모델(동봉된 로컬 LLM은 32,768)은 눈앞의 채팅에만 답합니다. 유형이 AI여도 사용할 수 있습니다.
- Heaven's Door에서는 완전 기억 제목 오른쪽에 "편집", 장기 기억 제목 오른쪽에 "기억 정착"과 "보기", 획득 자기인식과 연구 기억 제목 오른쪽에 "편집"이 있습니다([완전 기억 편집](#완전-기억-편집), [장기 기억 보기, 연구 기억·획득 자기인식 편집](#장기-기억-보기-연구-기억획득-자기인식-편집)).
- 유형이 AI인 캐릭터는 관심사·획득 자기인식·일화 기억·장기 기억·자율 연구·연구 기억을 사용하지 않습니다. 완전 기억은 켜고 끌 수 있습니다(처음에는 켜짐). AI의 편집 화면에는 획득 자기인식과 연구 기억(과 "편집")이 표시되지 않습니다.
- 외부 기억에 체크하면, 캐릭터는 발언할 때 필요에 따라 Web을 검색하고, 채팅에 쓰인 링크(페이지·PDF·이미지)를 열어 읽습니다. 자율 연구에도 이 체크가 필요합니다. 체크를 해제하면 검색도 링크 열기도 하지 않고, 자율 연구도 하지 않습니다. 채팅에 첨부한 파일은 체크와 관계없이 읽습니다. 체크 아래에 같은 내용의 설명이 표시됩니다.
- 외부 기억에 체크하면, 캐릭터의 AI 모델이 검색 횟수를 받을 수 있는 경우(Anthropic Claude, 로컬 LLM, 라우터의 모델, Mistral AI, DeepSeek, Moonshot AI Kimi) 그 아래에 "발언당 검색 횟수" 칸이 나타납니다. 처음에는 4이며 1~20의 정수로 바꿀 수 있습니다. 다른 AI 서비스(OpenAI ChatGPT, Google Gemini, SpaceXAI, Meta Model API, Sakana.AI)는 검색 횟수를 제공자가 정하므로 칸이 나타나지 않습니다. 체크를 해제했을 때도 나타나지 않습니다. AI 모델을 바꾸면 칸이 나타나고 사라지는 것도 바뀝니다. 칸이 보이지 않을 때 저장해도 횟수는 그대로입니다. 검색 결과가 AI 모델의 문맥(context)에 더 들어가지 않게 되면, 횟수가 남아 있어도 거기서 검색을 멈추고 캐릭터는 그때까지 찾은 것으로 답합니다(Claude 외에 캐릭터가 직접 검색하는 모델).

### 입력 항목

| 항목 | 내용 |
|---|---|
| ID | 표시되지 않으며 입력도 필요 없습니다. 만들 때 자동으로 붙습니다(예: `chara-3f9a1c`). 나중에 바꿀 수 없으며, 캐릭터의 폴더 이름도 됩니다 |
| 이름 | 표시 이름 |
| 생년월일 | 선택. 입력하지 않으면 나이는 계산되지 않으며, 캐릭터에게는 나이에 관한 정보를 아무것도 건네지 않습니다("모른다"는 것도 건네지 않습니다) |
| 성별·유형 | 미설정(기본값)·남·여·🌈(다양)·AI·Prosthetic(전뇌화 의체)·Synthetic(안드로이드). **미설정**은 인간(Human)으로 취급합니다. 만든 뒤에는 Heaven's Door에서 미설정을 남·여·🌈 중 하나로 **한 번만** 정할 수 있습니다(정한 뒤에는 미설정으로 되돌릴 수 없으며, 그 뒤로는 아래의 규칙대로). 다른 유형은 **여기서 한 번만 고를 수 있습니다.** 나중에 바꿀 수 있는 것은 [유형의 차이](#유형의-차이) 표와 같습니다([6. 캐릭터 편집](#6-캐릭터-편집)) |
| 전뇌화 전의 성별 | 유형이 Prosthetic일 때만(Prosthetic에서 Synthetic으로 바꾼 캐릭터에서는 이력으로 남으며, 화면에는 나오지 않습니다) |
| AI 모델 | 사용할 수 있는 모델(API 키가 들어 있고, 비활성화하지 않은 프로바이더의 모델)만 목록에 나옵니다. 초깃값은 "설정"의 [기본 AI 모델](#기본-ai-모델)("자동"일 때나 사용할 수 없을 때는 API 키를 가진 첫 프로바이더의 기본 모델)입니다. 선택 칸 위에 AI 모델과 프로바이더를 넘나드는 폴백 설명, 선택 칸 아래에 AI 모델의 폴백 순서·Aux 모델의 폴백 순서·Embedding 모델(그 AI 모델의 것)·API 키를 찾는 순서가 나옵니다. 사용할 수 있는 모델이 없을 때는 API 키와 비활성화한 프로바이더(`models.json`의 `disabledProviders`)를 확인하라고 표시됩니다 |
| 인지·기억 | Heaven's Door의 "인지·기억"과 같은 항목과 배치(19항목의 번호 순서: 획득 자기인식·"관심사"·"그룹 채팅에서는 경량 모델(Aux 모델)이 발언 여부를 판단"·"관심사·획득 자기인식을 호버 표시"·단기 기억·일화 기억·절차 기억(미구현)·장기 기억·자율 연구·연구 기억·완전 기억·기억 감쇠(미구현)·외부 기억(Web Search)·머릿속 회의 등). 유형별 범위·표시도 같으며, 유형을 바꾸면 그 유형의 규칙으로 다시 설정합니다. 초깃값은 새 캐릭터의 기본값(일화 기억·장기 기억·자율 연구는 OFF, 완전 기억과 웹 검색은 ON. 유형이 AI여도 완전 기억은 ON)입니다. 자율 연구의 시작 임계값은 0.05 단위입니다. 수치는 범위 안으로 맞춰집니다(최대보다 큰 값은 최대로, 최소보다 작은 값은 최소가 되며, 오류가 되지 않습니다) |
| 고급 설정 | 타이핑 속도, 성격·첫 인사, "system_prompt 사용" "post_history_instructions 사용". 포크는 Heaven's Door에서 합니다 |
| 관심사·획득 자기인식을 호버 표시 | "인지·기억"의 "그룹 채팅에서는 경량 모델(Aux 모델)이 발언 여부를 판단" 바로 아래. 기본값은 OFF. [9. 채팅 화면](#9-채팅-화면) 참조 |
| 타이핑 속도 | 인간 유형(미설정·남·여·🌈)만. 채팅에 쓰는 속도, 1글자당 0~1초(0.05 단위, 기본값 0.1초, 0 = 한 번에 전부 표시. 다른 유형에서는 표시되지 않습니다) |
| system_prompt 사용 / post_history_instructions 사용 | 카드의 `system_prompt` / `post_history_instructions`를 사용할지(기본값은 OFF). 체크하면 본문 입력 칸이 표시됩니다. 여기서 편집한 본문이 새 캐릭터의 카드에 쓰입니다 |
| 이미지 | "이미지 변경"으로 이미지를 고르고, 표시할 범위를 가로세로 2:3으로 잘라 냅니다(원래 이미지의 화소 그대로인 PNG가 됩니다. 14 MB를 넘을 때만 줄입니다). "이미지 빼기"로 선택을 취소합니다. 고르지 않은 경우에는 불러온 캐릭터 카드의 이미지, 카드가 없으면 기본 이미지입니다 |
| 프로필·성격·첫 인사 | 선택. 프로필은 카드의 description입니다. 나중에 "편집"에서 바꿀 수 있습니다 |

"캐릭터 카드로 만들기"로 SillyTavern·RisuAI·Yaori의 캐릭터 카드(PNG)를 불러올 수 있습니다.
Yaori 캐릭터 카드를 고르면 생년월일·유형·AI 모델(여기서 고를 수 있을 때만)·인지와 기억·웹 검색·Akane Chat에서의 표시·system_prompt / post_history_instructions 사용 여부도 입력 칸에 들어갑니다(ID·API 키의 변수 이름·포크 원본의 기록은 이어받지 않습니다). 카드에 없는 설정은 새 캐릭터의 기본값이 됩니다(예를 들어 자율 연구 설정이 없으면 OFF).
SillyTavern·RisuAI의 카드에서는 이것들은 새 캐릭터의 초깃값 그대로입니다. 유형이 적혀 있지 않은 카드(SillyTavern·RisuAI의 카드와 유형이 없는 Yaori 카드)를 불러오면 유형은 "미설정"이 됩니다. 어느 쪽이든 [추가]를 누르기 전에 자유롭게 바꿀 수 있으며, 입력 칸의 내용이 그대로 사용됩니다.
만든 뒤에는 Heaven's Door에서 바꿀 수 있습니다.

> **카드 본문의 `{{user}}`(`<USER>`)에 대해**: 이 매크로는 어느 채팅에서든 그 캐릭터를 만든 USER(프로듀서. [USER와 채팅 멤버](#user와-채팅-멤버))의 이름이 됩니다. 대화 상대나 채팅에 따라 바뀌지 않습니다. `{{user}}`는 권장하지 않습니다. 카드에는 상대의 이름을 그대로 쓰거나, 관계를 문장으로 쓰세요(예: "형 ○○와는 사이가 좋다").

[추가]를 누르면 다음이 자동으로 이루어집니다.

1. "캐릭터 추가"가 IC-Source를 복사해 `independent-characters\<캐릭터 ID>\`를 만듭니다.
2. 비어 있는 포트(8050부터 차례로)와 그 캐릭터 전용 인증 토큰을 할당합니다. API 키는 메뉴에서 저장한 API 키만 사용합니다(메뉴에서 삭제한 API 키는 이어받지 않습니다).
3. Akane Chat이 캐릭터를 등록하고 시작합니다(Akane Chat이 시작되어 있어야 합니다. 시작되어 있지 않으면 아무것도 만들지 않습니다). 캐릭터는 첫 시작 때 입력한 내용으로 **스스로** 캐릭터 카드를 만듭니다.
4. 연결되면 관리 화면과, 만들 때 선택했던 USER(그 캐릭터의 프로듀서)의 대화 목록에 캐릭터가 나타납니다.

이미지는 나중에 "편집"에서 바꿀 수 있습니다.

> "IC-Source(v…)가 "캐릭터 추가"(v…)와 같은 버전이 아닙니다."라고 표시된 경우에는 [8. 업데이트](#8-업데이트)의 절차로 Yaori를 업데이트하세요.
> 추가되는 캐릭터는 항상 설치된 Yaori와 같은 버전이 됩니다.

### 유형의 차이

| | 인간(미설정·남·여·🌈) | Prosthetic(전뇌화 의체) | Synthetic(안드로이드) | AI |
|---|---|---|---|---|
| 성립 | 살아 있는 인간 | 인간의 뇌(마음)를 기계 몸으로 옮긴 존재 | 처음부터 기계 몸을 가진 존재 | 몸을 갖지 않는 AI |
| 되는 방법 | 만들 때 고른다 | 만들 때 고르거나(전뇌화 전의 성별도 고른다), 인간이 전뇌화한다([전뇌화](#전뇌화). 캐릭터 자신의 희망으로도. 인간으로 되돌릴 수 없습니다) | 만들 때 고르거나, Heaven's Door에서 AI에서 바꾼다(AI로서의 기억과 RAG 자료는 그대로) | 만들 때 고른다 |
| 나중에 바꿀 수 있는 것 | 남·여·🌈 사이의 변경, 전뇌화(Prosthetic으로) | Synthetic으로(한 번만. Prosthetic으로 되돌릴 수 없습니다. 전뇌화 기록과 전뇌화 전의 성별은 이력으로 남습니다) | 없음 | Synthetic으로(한 번만. AI로 되돌릴 수 없습니다) |
| 발언 표시 | 타이핑 속도로 입력한다 | 그대로 표시(전뇌화했을 때는 48시간의 회복 기간 동안만 입력한다) | 그대로 표시 | 그대로 표시 |
| 관심사(Active Context Domain) | 있음(캐릭터의 Aux 모델로 평가, 5~9건) | 있음(0~18건. 1건 이상은 캐릭터의 Aux 모델로 평가) | 있음(0~64건. 1~18건은 캐릭터의 Aux 모델로 평가, 19건 이상은 PC에서 순위 매김) | 없음 |
| 일화 기억·장기 기억·자율 연구 | 있음 | 있음 | 있음(자율 연구는 시간대 제한 없음) | 없음 |
| 완전 기억 | 있음 | 있음 | 있음 | 있음(켜고 끌 수 있음) |
| RAG(자료) | 있음(Heaven's Door에서 갖게 한다) | 있음(Heaven's Door에서 갖게 한다) | 있음 | 있음 |
| 멈추는 방법(Heaven's Door) | 책으로 만들기 | 책으로 만들기와 유지 관리 중에서 고른다 | 유지 관리/다시 시작 | 유지 관리/다시 시작 |
| 미래([로드맵](ROADMAP.md)) | 상상 속에서만 존재 | 오감·의체 장착(5.x 이후) | 오감·의체 장착(5.x 이후) | 음성 채팅까지 |

### SillyTavern에서 이전

SillyTavern에서 쓰던 캐릭터·페르소나·그룹·채팅 기록·API 키는 "다른 시스템에서 이전"(`http://127.0.0.1:8044/`)으로 Yaori에 옮길 수 있습니다.
**SillyTavern에 처음부터 들어 있는 캐릭터 "세라피나(Seraphina)"와 그 세계관 설정(Lorebook)은 저작권 관계로 옮기지 않습니다(이전 대상에서 제외합니다. 그 채팅도 옮기지 않습니다).** 화면 처음에도 빨간 글씨로 나옵니다. 제외할지 여부는 카드의 파일 이름(`default_Seraphina.png`)으로 정해집니다. 직접 만든 캐릭터는 표시 이름이 같아도 파일 이름이 다르면 옮길 수 있습니다(이 파일 이름의 카드는 직접 만든 것이라도 제외됩니다).
메뉴(☰)의 "SillyTavern/RisuAI에서 옮겨 오기"의 [API 키와 캐릭터를 선택해 옮겨 오기]로 엽니다(시작되어 있지 않으면 시작합니다. 옮겨 오기가 한 번 성공하거나 캐릭터가 5명 이상이 된 뒤에는 "설정"의 같은 칸). 위쪽의 "이전 원본:"은 처음에는 "SillyTavern에서 이전(베타)"입니다. **API 키를 아직 입력하지 않은 처음 상태에서도 사용할 수 있습니다**(SillyTavern의 API 키를 그대로 가져올 수 있습니다).

"다른 시스템에서 이전"은 SillyTavern의 파일을 **읽기만** 하며, 바꾸지 않습니다. Yaori에 이미 있는 캐릭터·USER·그룹·채팅도 **바꾸지 않습니다**(SillyTavern 카드로 통합한 캐릭터의 카드만은 예외. 아래 참조). 부족한 것을 추가할 뿐입니다.

1. **"SillyTavern 폴더 선택"**: 파란 버튼을 누르면 폴더 선택이 열립니다(Windows의 폴더 선택. Linux에서는 zenity나 kdialog의 대화 상자). SillyTavern의 설치 폴더(`config.yaml`이 있는 폴더)를 고르면 바로 불러옵니다(폴더 선택을 쓸 수 없을 때는 입력 칸이 표시되므로, 폴더를 입력하고 "불러오기"를 누릅니다). `config.yaml`의 `dataRoot`(기본값은 `data`) 아래의 사용자별 데이터와, 오래된 버전의 `public\` 형식을 모두 읽을 수 있습니다. 불러오기 전에 SillyTavern을 종료해 두세요(불러온 뒤 SillyTavern의 파일이 바뀌면 이전은 시작되지 않으며, 도중이라면 멈춥니다).
2. **이전 내용을 확인하고 고르기**:
   - 화면 위쪽에 다음 주의가 표시됩니다: "**체크한 채팅을 참여했던 캐릭터의 기억으로 가져옵니다. 기억에 넣고 싶지 않은 채팅은 체크를 해제하세요. 원래 채팅 파일은 삭제하지 마세요.**" 옮기지 않을 채팅은 채팅 기록 목록에서 체크를 해제하기만 하면 됩니다. SillyTavern이나 RisuAI의 파일은 삭제하지 마세요(이전은 원래 파일을 읽기만 하고 바꾸지 않으므로, 체크를 해제한 채팅도 옮긴 채팅도 원래 쪽에 그대로 남습니다).
   - 캐릭터·페르소나·채팅(채팅 파일별)은 **모두 선택된 상태**로 표시됩니다("이전" 체크. 각 칸에 "모두 선택" "모두 해제"가 있습니다). 체크를 해제한 것은 옮기지 않습니다. 생년월일이나 유형 등의 입력이 필요한 것은 고른 것뿐입니다. 해제한 것은 나중에 다시 불러와서 고르면 그때 옮겨집니다.
   - **캐릭터**: ID는 자동으로 붙으며 표시되지 않습니다. 생년월일은 카드에 「生年月日: 2001年4月2日」 "Date of birth: April 2, 2001"처럼 적혀 있으면 자동으로 들어갑니다. 적혀 있지 않으면 비어 있는 그대로입니다(선택. 비어 있으면 나이는 사용되지 않습니다). 유형(미설정·남·여·🌈·AI·Prosthetic·Synthetic)은 카드에 Yaori의 유형이 없으면 "미설정"입니다. 필요하면 고르세요.
   - **기존 캐릭터에 통합**: 캐릭터 줄의 "Yaori 캐릭터"에서 "새 캐릭터" 외에, Yaori에 있는 캐릭터마다 다음 두 가지를 고를 수 있습니다. 통합하면 새 캐릭터를 만들지 않으며, 그 캐릭터의 채팅 파일은 통합 대상 캐릭터의 그룹 채팅이 되어 통합 대상 캐릭터의 기억에 들어갑니다. 통합 대상 캐릭터의 프로듀서는 바뀌지 않습니다.
     - "기존 (이름)(Yaori 캐릭터 카드)": Yaori 캐릭터의 카드는 그대로입니다.
     - "기존 (이름)(SillyTavern 캐릭터 카드)": 카드 본문(이름·설명·성격·시나리오·첫 메시지·대화 예시·시스템 프롬프트·대화 기록 뒤의 지시)과 이미지를 SillyTavern 카드의 것으로 바꿉니다(SillyTavern 카드의 설명이 비어 있으면 설명은 지금 그대로). ID·생년월일·유형·AI 모델·기억 설정·프로듀서·전뇌화 기록 등 Yaori의 설정은 모두 그대로입니다. 카드는 캐릭터 자신이 고쳐 쓰므로 **통합 대상 캐릭터를 시작해 둘** 필요가 있습니다(시작되어 있지 않으면 이유가 표시되고 이전은 시작되지 않습니다). 캐릭터 한 명에게 가져올 수 있는 SillyTavern 카드는 하나뿐입니다. 고쳐 쓰기는 한 번뿐이며, 다시 이전해도 고쳐 쓰지 않습니다.
     - 같은 이름(앞뒤 공백과 대문자·소문자는 구별하지 않습니다)의 캐릭터가 Yaori에 있으면 "기존 (이름)(Yaori 캐릭터 카드)"가 선택되어 있습니다. 없으면 "새 캐릭터"입니다.
   - **페르소나 → USER**: 고른 페르소나(와 채팅에 나오는 USER 이름)마다 새 USER를 만들거나 기존 USER에 할당합니다. 같은 이름의 USER가 있으면 그 USER가 선택되어 있습니다. 새 USER의 생년월일은 없어도 됩니다. 페르소나의 이미지와 설명(프로필)도 옮겨집니다.
   - **프로듀서**: 옮긴 캐릭터의 프로듀서(개별 채팅이 그 USER의 것이 됩니다. [USER와 채팅 멤버](#user와-채팅-멤버))는 그 캐릭터의 채팅 파일(SillyTavern 그룹의 채팅은 세지 않습니다)에서 **발언이 가장 많은 페르소나를 옮긴 USER**입니다. 같은 USER에 할당한 페르소나의 발언은 합쳐서 셉니다. 같은 수라면 첫 발언이 빠른 쪽입니다. 발언한 페르소나를 한 명도 옮기지 않을 때는 이전할 때 Akane Chat에서 선택한 USER입니다. 캐릭터 줄에 "프로듀서: …"라고 표시됩니다(페르소나를 고르는 방법에 맞춰 바뀝니다).
   - **개별 채팅은 빈 상태**: 옮긴 캐릭터의 개별 채팅(1:1)에는 아무것도 가져오지 않습니다. 빈 상태로 시작하며, 이전한 뒤 평소처럼 사용할 수 있습니다.
   - SillyTavern의 카드는 `{{user}}`를 자주 사용합니다. Yaori에서 `{{user}}`는 어느 채팅에서든 그 캐릭터의 프로듀서 이름이 되며, 페르소나마다 바뀌지 않습니다. 필요하면 옮긴 뒤 Heaven's Door에서 카드 본문을 고쳐 쓰세요(`{{user}}`는 권장하지 않습니다).
   - **채팅 기록**: SillyTavern의 **채팅 파일 하나가 Yaori의 그룹 채팅 하나**가 됩니다(캐릭터의 채팅도, 그룹의 채팅도). 목록에는 파일마다 제목(파일 이름), 어느 캐릭터/그룹의 것인지, 건수, 발언한 페르소나가 표시됩니다. 채팅을 옮길 수 있는 것은 그 캐릭터(그룹의 채팅이라면 멤버 중 적어도 한 명)와 그 파일에서 발언한 페르소나가 모두 선택되어 있을 때뿐입니다. 그렇지 않은 채팅은 체크할 수 없으며, 이유("캐릭터가 선택되지 않았습니다" "선택되지 않은 페르소나: …" 등)가 표시됩니다.
     - 멤버: 캐릭터의 채팅은 그 캐릭터입니다. 그룹의 채팅은 그룹의 멤버와 그 파일에서 발언한 캐릭터 중 고른 캐릭터입니다(고르지 않은 캐릭터의 발언은 가져오지 않습니다. 나중에 그 캐릭터를 옮겨도 추가되지 않습니다).
     - USER 멤버: 그 파일에서 발언한 페르소나를 옮긴 USER 중 Akane Chat에 있는 USER(이전 도중에 만든 USER 포함) 전원입니다. 발언한 페르소나가 없는 파일(인사뿐인 파일 등)은 캐릭터의 채팅이라면 그 캐릭터의 프로듀서, 그룹의 채팅이라면 이전할 때 Akane Chat에서 선택한 USER입니다.
     - 옮긴 채팅은 과거의 사실이므로 초대하지 않고 그대로 멤버가 됩니다. 가져올 메시지가 없는 파일은 옮기지 않으며, 주의로 표시됩니다.
     - 폴더: 캐릭터의 채팅 파일은 그 캐릭터(통합했다면 통합 대상 캐릭터)의 폴더에 들어갑니다(대화 목록에서 캐릭터의 개별 채팅과 같은 한 줄. [대화 목록의 폴더](#대화-목록의-폴더)). 그룹의 채팅 파일은 SillyTavern 그룹 이름의 폴더에 들어갑니다.
   - **그룹**: SillyTavern의 그룹마다 체크가 있습니다(처음에는 모두 선택). 체크를 해제한 그룹은 그 채팅 파일을 모두 옮기지 않으며, 채팅 기록 칸의 해당 파일은 체크할 수 없게 됩니다.
   - **API 키**: SillyTavern의 `secrets.json`에 있는 OpenAI·Anthropic(Claude)·Google(Gemini)·xAI·Meta·Sakana의 API 키를 메뉴의 "API 키"와 같은 방법으로 저장합니다(앞으로 만들 캐릭터용과 모든 캐릭터의 `.env`). 이미 API 키가 있는 항목은 "지금 API 키 유지"가 선택되어 있습니다. Sakana의 API 키(`fish_…`나 Sakana를 가리키는 사용자 지정 연결의 API 키)는 Sakana의 API에 그 API 키로 문의해 종량제(Namazu)인지 구독(Fugu)인지를 자동으로 판정합니다. 확인하지 못했을 때는 저장 위치를 고르세요. API 키는 화면에 표시하지 않습니다.
   - **옮기지 않는 것**: 숨긴 메시지(hidden), 선택하지 않은 스와이프, 추론(reasoning), 이미지 등의 첨부 파일, 채팅의 메타데이터, 본문이 없는 메시지. 개수는 표시됩니다.
   - **세계관 설정(Lorebook)**: SillyTavern의 세계관 설정 파일(World Info. `worlds` 폴더의 .json)은 옮기지 않습니다. 캐릭터 카드 안에 세계관 설정(character_book)이 있는 캐릭터를 **새 캐릭터**로 옮기면, 카드의 세계관 설정은 그 캐릭터가 처음 시작할 때 RAG에 들어갑니다([세계관 설정(Lorebook)](#세계관-설정lorebook)). **기존 캐릭터에 통합**할 때는 "(SillyTavern 캐릭터 카드)"를 골라도 카드의 본문과 이미지만 바뀌며, 카드의 세계관 설정은 들어가지 않습니다. 옮기지 않은 세계관 설정은 나중에 Heaven's Door의 RAG나 채팅의 [세계관 설정 편집]에서 [파일 불러오기]로 .json을 읽어 들일 수 있습니다.
3. **"이전하기"**: API 키 → USER → 캐릭터("캐릭터 추가"로 만들기) → 그룹(채팅 파일별) → 채팅 기록 순서로 옮깁니다. 진행 상황이 표시되며, 끝나면 결과(만든 것·이전되어 생략한 것·채팅별 가져온 건수)가 표시됩니다. 페르소나에 USER가 없는 발언이나 그 USER가 Akane Chat에 없는 발언은 가져오지 않고 건너뛰며, 1건 이상이면 결과에 "Akane Chat에 USER가 없는 페르소나의 발언 {건수}건은 가져오지 않고 건너뛰었습니다."라고 표시됩니다(그 채팅의 다른 발언은 가져옵니다).

채팅 기록에 대해:

- 채팅 파일끼리 잇지 않습니다. 분기(Branch) 파일도 하나의 채팅이 되며, 원래 채팅에서 복사된 앞부분도 포함해 그대로 가져옵니다.
- 채팅 제목은 파일 이름에서 확장자(`.jsonl`)를 뺀 것입니다(줄바꿈 등의 제어 문자는 공백으로 하고, 120자까지). 채팅 ID는 제목으로 만들어지며, 다른 ID나 Windows의 예약 이름과 겹치지 않습니다.
- 기억: 각 캐릭터는 자신이 멤버인 채팅을 모두 자신의 기억으로 가져옵니다(그룹의 채팅은 그 멤버인 캐릭터 전원의 기억에 들어갑니다).
- 일시는 SillyTavern의 기록 그대로입니다. 한 채팅 안에서 일시가 앞으로 되돌아간 발언(이나 일시가 없는 발언)만은 그 채팅의 직전 발언 바로 뒤의 시각으로 합니다. 시간대가 적혀 있지 않은 일시는 Akane Chat 시간대의 시각으로 취급합니다.
- 옮긴 캐릭터는 새로 만든 캐릭터와 같은 설정(일화 기억·장기 기억은 끔, 완전 기억은 켬)으로 시작합니다. 기억을 유지하는 데 AI 요금은 들지 않습니다. 각 캐릭터는 시작되어 있는 동안 가져온 채팅을 자신의 기억(완전 기억)으로 가져옵니다. 옮긴 캐릭터는 가져온 기록에 대해 첫 인사나 답변을 하지 않습니다.
- 이전한 뒤 누군가가 글을 쓴 채팅에는 기록을 가져오지 않습니다(이유가 표시됩니다).

다시 실행했을 때·도중에 멈췄을 때:

- 옮긴 것은 "다른 시스템에서 이전"이 기록하고 있습니다(`servers\d4c\data\ledger.json`. 채팅은 파일별). 다시 불러오면 이전된 것은 "이전됨"으로 표시되며, 이전해도 부족한 것만 추가합니다.
- 도중에 오류가 났을 때는 그때까지 옮긴 것은 남습니다. 원인을 고친 뒤 "재개"를 누르면 이어서 옮깁니다. "다른 시스템에서 이전"을 종료했을 때는 쓰고 있던 1건을 마친 뒤 멈추며, 나중에 재개할 수 있습니다.
- **이전을 한 번에 되돌리는 방법은 없습니다.** 되돌릴 수 있게 하고 싶다면 이전하기 전에 백업을 해 두세요([11. 데이터 위치와 백업](#11-데이터-위치와-백업)). 이전하기 전의 상태로 돌아가려면 그 백업을 복원합니다.
- 이전한 뒤 평소 조작으로 지울 수 있는 것과, 남는 것·돌아오지 않는 것:
  - **그룹(옮긴 채팅)**: "설정"의 그룹 편집에서 삭제할 수 있습니다. Akane Chat의 채팅 기록은 지워지지만, 캐릭터가 받아들인 대화와 기억은 캐릭터에게 남습니다([그룹](#그룹)).
  - **USER**: "설정" → "사용자/페르소나"에서 삭제할 수 있습니다(캐릭터의 프로듀서인 USER는 삭제할 수 없습니다. [USER와 채팅 멤버](#user와-채팅-멤버)).
  - **캐릭터**: 캐릭터를 삭제하는 조작은 없습니다. 필요 없는 캐릭터는 계정 BAN을 하세요([7. 캐릭터 계정 BAN](#7-캐릭터-계정-ban)). BAN한 캐릭터의 폴더(기억·대화·카드)는 남습니다.
  - **API 키**: 옮긴 API 키는 메뉴의 "API 키"와 같은 방식으로 저장되므로, 이전하기 전의 키로 돌아가지 않습니다. 예전 키로 돌리려면 "API 키"에서 다시 입력하거나 "API 키 삭제"로 지우세요.
  - **통합한 캐릭터의 카드**: "(SillyTavern 캐릭터 카드)"로 바꾼 카드의 본문과 이미지는 평소 조작으로는 원래대로 돌아가지 않습니다. Heaven's Door나 캐릭터의 "편집"에서 다시 쓰거나, 이전하기 전에 만든 백업을 복원하세요.

이전 중에는 Heaven's Door를 사용할 수 없습니다(열려고 하면 이유가 표시됩니다). 컨시어지와 집사도 이전 중에는 추가되지 않으며, 끝난 뒤 대화 목록으로 돌아왔을 때 추가됩니다. 열려 있을 때는 이전을 시작할 수 없습니다. 이전이 쓰고 있는 동안에는 Akane Chat·Heaven's Door·"캐릭터 추가" 화면에서 무언가를 바꾸는 조작(발언 보내기, USER나 그룹 변경, 설정 등)을 해도 "이전 중에는 조작할 수 없습니다"라고 표시되며 아무것도 바뀌지 않습니다(보기만 하는 조작과 "종료"는 할 수 있습니다). 이전이 끝나거나 멈추면 원래대로 사용할 수 있습니다.
Akane Chat과 "캐릭터 추가"가 필요합니다("캐릭터 추가"는 시작되어 있지 않으면 "다른 시스템에서 이전"이 시작을 요청합니다). "다른 시스템에서 이전"이 시작한 "캐릭터 추가"는 이전이 끝나면(성공·오류·중지 중 어느 경우든) "다른 시스템에서 이전"이 멈춥니다(결과에 표시됩니다). 이전 전부터 시작되어 있던 "캐릭터 추가"는 그대로 계속 동작합니다. "다른 시스템에서 이전" 화면은 결과를 표시한 채로 열려 있습니다.

### RisuAI에서 이전(알파 버전)

RisuAI에서 쓰던 캐릭터·페르소나·그룹·채팅 기록·API 키도 Yaori에 옮길 수 있습니다. **알파 버전입니다**. 실제 RisuAI 데이터로는 확인하지 않았으므로, 옮긴 뒤 내용을 확인하세요. SillyTavern과 같은 입구(메뉴(☰)의 "SillyTavern/RisuAI에서 옮겨 오기"의 [API 키와 캐릭터를 선택해 옮겨 오기])로 열고, 위쪽의 "이전 원본:"에서 "RisuAI에서 이전(알파)"을 고릅니다. RisuAI의 데이터는 **읽기만** 하며, 바꾸지 않습니다.

- **고를 폴더**: 다음 중 하나입니다.
  - 데스크톱 버전 RisuAI의 데이터 폴더(`database` 폴더가 있는 폴더. Windows에서는 대개 `%APPDATA%` 아래의 RisuAI 폴더).
  - RisuAI 설정의 "백업"으로 저장한 `.bin` 파일이 있는 폴더(여러 개 있으면 가장 새로운 것을 읽습니다). 웹 버전 RisuAI의 계정으로 만든 암호화된 백업은 읽을 수 없습니다.
- **캐릭터**: RisuAI에는 캐릭터 카드 파일이 없으므로, "RisuAI에서 이전"이 캐릭터의 내용(설명·성격·시나리오·첫 메시지·대화 예시·시스템 프롬프트 등)과 이미지로 캐릭터 카드를 만들어 "캐릭터 추가"로 만듭니다. 이미지가 PNG가 아닐 때는 무늬 없는 이미지가 됩니다(나중에 "편집"에서 바꿀 수 있습니다).
- **채팅 기록**: RisuAI의 **채팅 하나가 Yaori의 그룹 채팅 하나**가 됩니다(채팅 이름이 제목). RisuAI에서는 채팅에 남지 않는 첫 인사(캐릭터 카드의 첫 메시지, 또는 골라 두었던 다른 인사)도 채팅의 첫 발언으로 옮깁니다. 코멘트와 비활성화한 메시지는 옮기지 않습니다. 콜드 스토리지(한동안 쓰지 않은 채팅)도 읽습니다. 콜드 스토리지의 채팅을 찾지 못하거나 읽지 못했을 때는 빈 채팅과 같은 주의 "가져올 메시지가 없는 채팅 파일은 이전하지 않습니다: …"가 나오고, 그 채팅은 옮기지 않습니다. 캐릭터의 데이터를 콜드 스토리지에서 찾지 못했을 때는 "…의 데이터를 RisuAI의 콜드 스토리지에서 찾을 수 없습니다. 이름과 이미지만 옮깁니다."가 나옵니다. 기록이 정말 비어 있는지 읽지 못한 것인지는 미리 보기의 개수와 주의로 확인하세요. 원래 데이터는 삭제하지 마세요.
- **페르소나 → USER**: RisuAI의 페르소나마다 새 USER를 만들거나 기존 USER에 할당합니다. USER의 발언은 채팅에 연결한 페르소나(없으면 골라 두었던 페르소나)의 발언으로 옮깁니다.
- **API 키**: RisuAI의 OpenAI·Anthropic(Claude)·Google(Gemini)의 API 키를 메뉴의 "API 키"와 같은 방법으로 저장합니다.
- 그 밖의 것(고르는 방법, 통합, 프로듀서, 다시 실행했을 때, 이전 중의 제한)은 "다른 시스템에서 이전"과 같습니다.

---

## 6. 캐릭터 편집

"설정" → "캐릭터"의 [편집] 또는 메뉴(☰)의 "캐릭터(AI)"의 [편집]. 어느 쪽이든 같은 화면이 채팅 화면 위에 겹쳐 열립니다.

캐릭터가 멈춰 있어도 편집할 수 있습니다. 캐릭터가 깨어 있으면 [저장]으로 캐릭터 자신이 그 자리에서 고쳐 씁니다. 멈춰 있으면 저장한 내용이 캐릭터의 다음 시작부터 사용됩니다.

기억 열람·편집 등 Heaven's Door의 [기억 읽기·쓰기](완전한 편집)로 쓸 때는, 먼저 캐릭터를 "책으로 만들기"로 멈춘 뒤 편집을 시작합니다(다른 화면이 그 캐릭터를 편집 중이라면 그 편집을 마친 뒤. "4. 시작과 중지" 참조).

[편집]에는 이름·AI 모델·프로필(카드의 description)·캐릭터 이미지에 더해 다음 항목이 나옵니다(생년월일과 성별·유형은 표시만).

- AI 모델 오른쪽의 [고급 설정](그 캐릭터의 AI 모델 설정. 다음 시작부터 사용됩니다)
- "인지·기억"(획득 자기인식, 관심사, 그룹 채팅에서의 발언 여부 판단, 호버 표시, 단기 기억·일화 기억·장기 기억, 연구 기억, 완전 기억, 외부 기억(Web Search). 19항목의 번호 순서. "자율 연구"는 유형이 AI인 캐릭터에서는 체크할 수 없습니다)
- "고급 설정"(타이핑 속도, 성격(personality), 첫 인사(first_mes), 카드의 system_prompt와 post_history_instructions를 사용할지)

다음 항목은 [편집]에 없습니다(Heaven's Door의 [기억 읽기·쓰기]에서 합니다): 기억의 "편집"·"보기", AI와 Synthetic 이외 캐릭터의 RAG 자료, 포크, 성별·유형과 생년월일 변경, "머릿속 회의와 숙고의 마음속 대화를 답변 아래에 표시".

깨어 있는 캐릭터에 대한 변경은 캐릭터 자신이 자기 캐릭터 카드에 써넣으며, 다시 시작하지 않아도 바로 반영됩니다.
- **AI 모델의 [고급 설정]**: AI 모델 선택 칸 오른쪽의 버튼으로, 선택한 AI 모델의 세부 설정(설정 화면의 "기본 AI 모델"에 있는 [고급 설정]과 같은 항목)을 이 캐릭터의 `models.json`에 대해 바꿀 수 있습니다. 저장은 캐릭터 자신이 하며, **캐릭터가 다음에 시작할 때부터** 사용됩니다(그때까지는 지금 설정 그대로입니다. 저장했지만 아직 사용되지 않은 설정은 열었을 때 그렇게 표시됩니다). Aux 모델 오른쪽의 [고급 설정]에서 그 Aux 모델의 설정도 같은 방식으로 바꿀 수 있습니다. 선택할 수 있는 것은 그 AI 모델에서 사용할 수 있고 실제로 전송되는 값뿐이며, 시작할 때와 같은 검사를 통과하지 못하는 설정은 저장되지 않습니다.

> **카드 본문에 쓴 `{{user}}`(`<USER>`) 매크로**는 어느 채팅에서나 프로듀서의 이름이 되며, 권장하지 않습니다([입력하는 항목](#입력-항목)의 주의 사항).

Heaven's Door 편집 화면의 AI 모델 오른쪽에도 **[고급 설정]**이 있어, Akane Chat의 "편집"과 같은 방식으로 그 캐릭터의 `models.json` 설정(Aux 모델의 [고급 설정]도)과 Embedding 모델을 바꿀 수 있습니다. 저장한 설정은 캐릭터를 다음에 깨울 때부터 사용됩니다. Embedding 모델의 [연결 확인]은 실행 중인 캐릭터를 통해 시험합니다(실행 중인 캐릭터가 한 명도 없으면 확인할 수 없습니다).

Heaven's Door의 편집 화면은 "캐릭터 추가"와 같은 배치입니다([화면 배치](#화면-배치)).
Heaven's Door의 편집 화면에도 **[캐릭터 카드 불러오기]** (맨 위)와 **[SNS/게시판 참여]** (성별·유형 설명 아래)가 있습니다. [캐릭터 카드 불러오기]로 캐릭터 카드(PNG)를 선택하면 이름·프로필·성격·첫 인사가 들어가고, [저장]으로 그것들과 카드 이미지를 써넣습니다(성별·유형, 생년월일, 그 밖의 설정은 바뀌지 않습니다. [캐릭터 카드 빼기]로 불러오기 전 상태로 되돌릴 수 있습니다). [SNS/게시판 참여]는 Akane Chat의 "편집"과 같은 [설정]·[연결]/[연결 끊기]이지만, 캐릭터가 책이 되어 있으므로(중지되어 있으므로) 설정과 [연결]/[연결 끊기]는 **캐릭터가 다음에 깨워질 때** 캐릭터 자신이 자기 `.env`에 씁니다(그때까지는 "이 변경은 캐릭터가 다음에 시작할 때 설정됩니다."라고 표시됩니다). [연결 확인]은 캐릭터가 실행 중일 때 Akane Chat의 "편집"에서 사용할 수 있습니다. Akane Chat의 "편집"은 이름 / 성별·유형 / 생년월일이 있는 한 줄, AI 모델, 프로필, 캐릭터 이미지 순서입니다.
자율 연구의 임곗값·간격·시각은 "자율 연구"에 체크한 동안에만 표시됩니다(유형이 AI인 캐릭터는 "자율 연구"를 체크할 수 없으므로 나오지 않습니다). 일화 기억·장기 기억·완전 기억의 설명은 각각의 체크 바로 아래에 나옵니다.
이미지는 "캐릭터 이미지" 제목 아래의 "이미지 변경"으로 바꾸고, 그다음 줄의 "캐릭터 카드" 제목 아래의 "내보내기"로 캐릭터 카드를 내보낼 수 있습니다(Akane Chat과 Heaven's Door).

ID는 표시되지 않으며 바꿀 수 없습니다. 유형은 Akane Chat에서는 바꿀 수 없습니다. Heaven's Door의 편집 화면(캐릭터를 "책으로 만들기"로 중지한 뒤)에서는
미설정을 남·여·🌈 중 하나로 한 번만 정하기(확인이 표시됩니다. 미설정으로 되돌릴 수 없습니다), 남·여·🌈 사이의 변경(확인이 표시됩니다), 남·여·🌈에서의 전뇌화(아래)와 AI에서 Synthetic(안드로이드)으로의 변경(확인이 표시됩니다. AI로 되돌릴 수 없습니다), Prosthetic에서 Synthetic으로의 변경(확인이 표시됩니다. 한 번만 할 수 있으며 Prosthetic으로 되돌릴 수 없습니다. 전뇌화 기록과 전뇌화 전의 성별은 이력으로 남습니다)을 할 수 있습니다. 미설정인 채로는 전뇌화할 수 없습니다.
그 밖의 변경(AI·미설정으로의 변경, AI에서 Synthetic 이외로의 변경, Prosthetic에서 Synthetic 이외로의 변경, Synthetic에서의 변경)은 할 수 없습니다.
캐릭터 카드에 유형이 적혀 있지 않은 캐릭터는 Heaven's Door 목록에 나오지 않고, "캐릭터 감지 오류"로 그 캐릭터의 오류가 표시됩니다(편집도 포크도 할 수 없습니다. 다른 캐릭터는 그대로 사용할 수 있습니다). 그 캐릭터 자신도 시작할 때 오류로 멈춥니다. 유형을 정하지 않은 캐릭터의 카드에는 "미설정"이 적혀 있습니다.
생년월일은 비워 둘 수도 있습니다. 비워 두면 나이는 계산되지 않습니다.

### 캐릭터 카드의 크기

캐릭터 카드(성격과 설명)가 선택한 AI 모델에 비해 너무 크면 Akane Chat의 "편집", Heaven's Door의 편집 화면, 캐릭터 추가 화면, D4C의 이전 확인에서 설명 아래에 "이 AI 모델(…)의 상한은 약 …자입니다. 지금 캐릭터 카드(성격과 설명)는 약 …자라서 다 들어가지 않습니다. 약 …자 이하로 줄이세요(대화와 기억에 쓸 양이 남습니다)"라고 나옵니다. 상한은 정해진 숫자가 아니라, 그 AI 모델이 한 번에 읽을 수 있는 길이에서 규칙과 대화의 몫을 빼서 계산합니다(로컬 LLM에서는 실제로 센 토큰 수로 맞춘 값). 그 AI 모델이 한 번에 읽을 수 있는 길이의 4분의 1(권장)을 넘으면, 권장 크기와 "대화와 기억에 쓸 수 있는 양이 줄어듭니다"가 나옵니다. 상한을 넘어도 저장할 수 있으며, 캐릭터는 최신 발언만으로 이야기합니다.

### 전뇌화

남·여·🌈 캐릭터는 다음 두 가지 경로로 전뇌화합니다.

- **불의의 사고**: Heaven's Door의 편집 화면에서 유형으로 "Prosthetic(전뇌화 의체)"을 선택합니다. 불의의 사고를 당해 긴급 전뇌화 수술을 받은 것이 됩니다(확인이 표시됩니다).
- **캐릭터 자신의 희망**: 캐릭터가 자신의 기억이나 대화를 바탕으로 정말 전뇌화하고 싶다고 생각하고, 개별 채팅의 상대(당신)와 이야기를 나눈 경우에만, 그 채팅에서 병원에 함께 가 달라고 자기 말로 부탁할 수 있습니다.
  그때 채팅 아래에 "(캐릭터 이름)이(가) 전뇌화를 희망하고 있습니다. 동의하고 수술에 동행하시겠습니까?"와 YES / NO가 표시됩니다(그 캐릭터의 프로듀서에게만 표시되며, 답할 때까지는 다시 불러와도 남아 있습니다).
  YES를 선택하면 캐릭터가 스스로 전뇌화합니다. NO를 선택하면 아무것도 바뀌지 않습니다(캐릭터는 거절당한 것을 기억하며, 다시 부탁할 수도 있습니다). 캐릭터가 중지되어 있어도 답은 시작할 때 전달됩니다.

어느 경로든 전뇌화는 다음과 같습니다.

- **되돌릴 수 없습니다**. 저장한 뒤에는 남·여·🌈로 되돌릴 수 없습니다.
- "전뇌화 전의 성별"에는 지금 성별(남·여·🌈)이 들어가며, 바꿀 수 없습니다.
- 인지·기억 설정은 그대로 이어받습니다. 관심사(Active Context Domain)의 범위는 전뇌화 의체의 0~18로 넓어집니다.
- 전뇌화한 뒤 처음 시작할 때 관심사를 다시 만듭니다(한 번만).

**회복**: 수술 시각부터 24시간마다 바뀝니다.

| 수술 후 | 발언 표시 | 각 채팅의 첫 발언에 섞는 한마디(캐릭터 자신의 말로) |
|---|---|---|
| 0~24시간 | 1글자에 1초씩 입력 | 전뇌화 수술을 막 받아서 의체를 잘 다루지 못해 글을 느리게 쓰는 것을 사과한다(불의의 사고라면 사고로 긴급 수술을 받은 것도) |
| 24~48시간 | 인간이었을 때의 타이핑 속도(설정이 없으면 0.1초) | 익숙해져서 전처럼 쓸 수 있다 |
| 48시간~ | AI가 쓰는 대로 그대로 표시(전뇌화 의체) | 쾌적하고 바로 쓸 수 있다 |

한마디는 각 채팅에서 단계마다 한 번뿐입니다(캐릭터가 다시 시작해도 반복하지 않습니다). 48시간 이후의 한마디 다음에는 그 채팅에서 전뇌화 이야기를 덧붙이지 않습니다. 그 밖에 바뀌는 것은 없습니다.

SillyTavern 카드의 `system_prompt` / `post_history_instructions`는 Heaven's Door 고급 설정의 "system_prompt 사용"·"post_history_instructions 사용"에서
캐릭터별로 ON으로 했을 때만 발언 생성에 사용합니다(기본값은 OFF. `system_prompt`는 Yaori의 지시에 덧붙이며, 대체하지 않습니다).
Heaven's Door에서는 체크하면 카드에 적힌 본문이 표시됩니다(읽기 전용).

"관심사·획득 자기인식을 호버 표시"("인지·기억"의 "그룹 채팅에서는 경량 모델(Aux 모델)이 발언 여부를 판단" 바로 아래)와 "타이핑 속도"(고급 설정)에서는 채팅 화면에서 보이는 방식을 캐릭터별로 정합니다(Heaven's Door에서 바꿉니다. 만들 때는 "캐릭터 추가"에서 고를 수 있습니다). 설정은 캐릭터 자신의 카드에 저장되며, Akane Chat은 캐릭터가 알려 주는 값에 따라 표시할 뿐입니다.

- **관심사·획득 자기인식을 호버 표시**: 기본값은 OFF(이 설정이 없는 기존 캐릭터도 OFF). ON인 캐릭터만, 채팅 화면에서 아바타에 포인터를 올리면 관심사·획득 자기인식과 연구 상태를 표시합니다(획득 자기인식을 끈 캐릭터에서는 획득 자기인식이 나오지 않습니다). 유형이 AI인 캐릭터에는 관심사가 없으므로 이 설정도 없습니다.
- **타이핑 속도**: 인간 타입(미설정·남·여·🌈)만 해당합니다. 채팅에 쓰는 속도로, 1글자당 0~1초(0.05 단위, 기본값 0.1초, 0 = 한 번에 전부 표시)입니다. 범위를 벗어난 값은 범위 안으로 맞춰집니다.

### 완전 기억 편집

Heaven's Door의 편집 화면(캐릭터를 "책으로 만들기"로 중지한 뒤)의 "인지·기억"에서 "완전 기억" 제목 오른쪽의 "편집"을 누르면, 캐릭터의 완전 기억(대화의 기억 그 자체)을 보고 고쳐 쓰거나 삭제할 수 있습니다.

- 고쳐 쓰기·삭제·추가의 대상은 캐릭터와 프로듀서의 1:1 채팅뿐입니다. 그룹 채팅의 기억은 참여한 모두가 기억하고 있으므로 편집할 수 없습니다.
- 최근 것부터 50건씩 표시합니다. 50건을 넘으면 "← 이전"·"최근 →"으로 이동할 수 있으며, 전체 중 몇 번째를 표시하고 있는지 나옵니다. 검색 칸에서 본문이나 말한 사람의 이름으로 찾을 수 있습니다(본문 검색은 공백이나 기호, 전각·반각, 대문자·소문자의 차이를 무시합니다. 기억이 몇 년 치가 있어도 화면에 표시할 50건만 읽습니다). 검색은 그 캐릭터가 기억하는 모든 채팅(1:1과 그룹)에서 찾습니다. 그룹 채팅의 발언은 "채팅 …에서"가 붙어 표시되며, 보기만 할 수 있고 고쳐 쓸 수는 없습니다. 오른쪽 위의 "×"나 오른쪽 아래의 "닫기"로 닫습니다.
- "색인 다시 만들기"로 캐릭터 기억의 색인(검색과 회상에 쓰는, 기록에서 만든 사본)을 모든 기록에서 다시 만들 수 있습니다(확인이 표시됩니다. 기억 자체는 바뀌지 않습니다). 색인이 없거나, 오래되었거나, 기록과 맞지 않을 때의 조치이며, 평소에는 누를 필요가 없습니다(캐릭터는 시작할 때도 같은 확인과 재작성을 합니다).
- "편집"으로 본문을 고쳐 쓰고, "삭제"로 그 발언을 캐릭터의 기억에서 지웁니다(확인이 표시됩니다. 되돌릴 수 없습니다). 고쳐 쓴 발언에는 "(고쳐 씀)"이 표시됩니다.
- "+ 추가"로 가장 최근 발언 뒤에, 각 발언의 "이 뒤에 추가"로 그 발언 뒤에 새 발언을 추가할 수 있습니다. 말한 사람(캐릭터 자신 또는 프로듀서)을 고르고 본문을 입력합니다. 시각은 앞뒤 발언 사이가 되며, "(추가)"가 표시됩니다. 추가한 발언도 고쳐 쓰기와 마찬가지로 캐릭터의 기억에만 들어갑니다(Akane Chat의 채팅 기록에는 나오지 않습니다).
- **바뀌는 것은 캐릭터의 기억뿐입니다.** Akane Chat의 채팅 기록(화면에 나오는 대화)은 바뀌지 않습니다. 캐릭터의 기억과 채팅 기록이 서로 맞지 않는 상태가 됩니다. 캐릭터가 그 차이를 알아차릴 수도 있지만, 알아차리게 하는 장치는 없습니다.
- 캐릭터는 처음부터 그랬던 것으로 기억합니다. 다음에 깨울 때 캐릭터는 고쳐 쓴 기억에 맞춰 다음을 다시 만듭니다.
  - 라이브 대화: 고쳐 쓴 기억대로 읽습니다.
  - 일화 기억: 고쳐 쓴 기억에서 다시 만듭니다.
  - 장기 기억: 고쳐 쓰거나 삭제하거나 추가한 발언 주변에서 만들어진 기억을 놓아주고, 그 앞뒤 대화를 고쳐 쓴 기억에서 다시 가져옵니다(대화가 60분 끊겼을 때 합니다. 장기 기억이 꺼져 있는 동안에는 기다렸다가 켰을 때 합니다).
  - 관심사: 한 번 초기화되고 다시 만들어집니다.
  - 획득 자기인식은 바뀌지 않습니다.
- 라이브 대화·일화 기억·장기 기억은 완전 기억에서 만들어지므로 "편집" 버튼이 없습니다(장기 기억은 "보기"로 볼 수 있습니다).

### 장기 기억 보기, 연구 기억·획득 자기인식 편집

Heaven's Door의 편집 화면(캐릭터를 "책으로 만들기"로 중지한 뒤)의 "인지·기억"에서 다음을 보거나 고칠 수 있습니다.

- **장기 기억**(제목 오른쪽의 "보기"): 캐릭터가 기억하는 장기 기억을 최근 것부터 볼 수 있습니다(언제, 어느 채팅의 기억인지, 중요도). 장기 기억은 완전 기억에서 만들어지므로 보기만 할 수 있습니다. 고치려면 완전 기억을 편집합니다.
- **기억 정착**(장기 기억 제목 오른쪽, "보기"의 왼쪽): 아직 Embedding 벡터가 없는 기억과 이미지에 지금 바로 벡터를 만듭니다. 과거의 것도 모두 대상입니다: 장기 기억, 일화 기억의 에피소드, 캐릭터가 기억하는 채팅의 이미지(이미지는 이미지를 지원하는 Embedding 모델을 쓰는 캐릭터만). 누르면 제목 아래에 진행 막대와 "끝난 수/전체 수"가 나오고, 끝나면 "nn/nn 정착했습니다."라고 표시합니다. 수는 기억·에피소드·이미지 1건마다, 캐릭터가 쓰는 Embedding 모델마다 1개입니다. 캐릭터 자신의 프로그램이 캐릭터의 API 키와 Embedding 모델로 만들기 때문에 Embedding 이용료가 듭니다. 벡터가 이미 모두 있으면 아무것도 보내지 않고 끝납니다("벡터가 없는 기억과 이미지가 없습니다."). 기억과 이미지를 셀 수 없었을 때는 기억을 정착하지 못했다는 것을 이유와 함께 표시합니다. 만들지 못한 것(API 키가 없음, AI 서비스가 응답하지 않음 등)은 로그에 기록하고 벡터가 없는 채로 남기며, 다음에 누를 때나 캐릭터가 평소에 만들 때(밤의 정리 뒤 등) 만듭니다. 편집 화면을 닫으면 만드는 도중이라도 구분 지점에서 멈춥니다(그때까지 만든 것은 남습니다). 만드는 동안에는 그 캐릭터를 "깨울" 수 없습니다. 만드는 동안의 Embedding 호출은 AI Model Activity가 실행 중이면 바로 그 캐릭터의 호출로 표시됩니다. AI Model Activity가 멈춰 있어서 전해지지 않은 호출은 정착이 끝났을 때 표시되지 않으며, 캐릭터가 다음에 시작할 때 AI Model Activity에 전해집니다.
- **연구 기억**(Semantic Knowledge. "편집"): 캐릭터가 자율 연구나 첨부 파일 등으로 익힌 지식을 출처와 함께 볼 수 있습니다. 본문을 고쳐 쓰거나 삭제할 수 있습니다. 지식은 캐릭터의 1:1 채팅 언어로 기록됩니다(다른 언어의 자료는 번역해서 기록합니다).
- **지식의 확실성(확실도)**: 막 익힌 지식은 "대조 대기"(확실도 0.30. 출처가 하나뿐)입니다. 대조할지, 무엇을 어떻게 조사할지는 캐릭터 자신이 정합니다(아래의 "스스로 진행하는 연구"). 대조 대기인 지식에 대해 자신의 최근 14일 대화에서 말한 것도 봅니다. 대화 중에 "손대지 않고 두기" 등으로 정한 것은 생각이 바뀌지 않는 한 그대로 존중됩니다. 대조할 때는 페이지 중 지식이 말하는 것(인명·연도·용어)이 나오는 부분을 모두 읽습니다(어디에도 나오지 않으면 첫머리). 대조한 지식은 지지하는 출처가 있으면 0.55 이상, 없으면 0.40(대조 완료·근거 없음), 반대하는 출처가 있으면 0.12입니다. 지지는 두 종류를 나누어 기록합니다. **원전에서 확인**(지식이 말하는 논문이나 자료 그 자체를 읽고 그렇게 쓰여 있음을 확인함. 알 수 있는 것은 "그렇게 쓰여 있다"는 데까지)과 **다른 사이트의 지지**(원래 출처와 다른 사이트로, 원래 출처를 인용·전재하지 않았고, 원래 출처가 "여기서 가져왔다"고 밝힌 기사도 아닌 것. 어떤 기사와 그 전재도 하나로 셉니다. 같은 사이트는 몇 개가 있어도 하나)입니다. 확실도의 단계는 그 합계로 1개 0.55, 2개 0.72, 3개 이상 0.82–0.90입니다. Google Scholar·Semantic Scholar·ResearchGate 등의 서지 사이트는 서로 같은 출처로 취급하며, 지지로도 원전 확인으로도 세지 않습니다. 가져온 페이지는 종류(본문·초록·서지 페이지·검색 화면·확인 화면·기타)를 기록합니다. 같은 PMC나 Google Scholar라도 논문 본문일 때와 접속 확인이나 오류 화면("현재 시스템에서 처리를 실행할 수 없습니다" 등)일 때가 있기 때문입니다. 확인 화면에서는 아무것도 읽어 내지 않습니다(새 지식도 꺼내지 않고 대조에도 쓰지 않습니다). 검색 화면은 대조에 쓰지 않습니다. 화면 표시에 관한 지식(피인용 수·검색 건수·"찾을 수 없음"·확인 화면의 문구·쿠키나 로그인 안내·"내 서재에 저장됨"·AI 답변에 관한 주의 문구 등)은 대조 후보로 내지 않으며, 대조해도 원전 확인으로도 근거로도 세지 않습니다. 새로 익힐 때도 페이지나 사이트 자체에 관한 문구는 표현 목록이 아니라 의미로 판단해 꺼내지 않습니다. 지식마다 익힌 페이지의 종류(종류가 기록되지 않은 페이지는 "종류 불명"), 그 페이지에서 화면 표시도 가져왔는지, 그 페이지에 내용이 있었는지(검색·서지·확인 화면뿐이면 "없음")를 기록하고 캐릭터에게도 보여 줍니다. 내용이 없는 페이지(검색·서지·확인 화면뿐)에서 익힌 지식이고 원전이 아직 확인되지 않았을 때는, 처음 지지한 다른 사이트를 "첫 읽기"로 기록하고 근거로 세지 않습니다(대조 완료 0.40 그대로. 다음 사이트가 지지하면 0.55). 종류 불명의 페이지에서 익힌 지식은 이렇게 취급하지 않습니다. 그 밖의 기록은 확실도를 바꾸지 않으며, 캐릭터가 스스로 무게를 판단하는 재료입니다. 원전 본문을 다른 사이트에서 읽고 확인한 경우는 원전 확인으로 한 번만 세고, 다른 사이트의 지지로 겹쳐 세지 않습니다. 대조 완료된 지식은 14일, 아무것도 찾지 못한 시도는 1일이 지나면 다시 후보가 됩니다. Heaven's Door의 "연구 기억"에는 확실도와 "원전에서 확인(본문)"·"원전에서 확인(초록)"·"N개 사이트가 지지"·"대조 완료(근거 없음)"·"대조 대기"·"화면 표시(대조 대상 외)"·"같은 페이지에서 화면 표시도 가져옴"·"원래 페이지에 내용 없음(검색·서지·확인 화면)"·"첫 읽기(근거로 세지 않음)"이 표시되고, 출처에는 페이지 종류가 붙습니다. "대조 기록"을 열면 대조마다 일시·사이트·페이지 종류·결과(지지·반대·언급만·판단 자료 없음, 원전인지 다른 사이트인지, 읽지 않았는지)를 알 수 있습니다. 지지했는데 세지 않은 것에는 "세지 않음: …"과 이유(원래 출처와 같은 사이트, 이 페이지가 원래 출처를 인용, 원래 출처가 이 페이지에서 가져옴, 센 페이지의 전재, 첫 읽기 등)가 붙고, 묶은 상대 페이지, 결정적인 문구, 그 문구가 어느 쪽 페이지에 쓰여 있었는지도 표시됩니다. 캐릭터에게도 같은 내용이 "Supports not counted"로 보입니다. 대조할 때 페이지를 읽는 Aux 모델은 지지·반대와 함께, 그 페이지와 원래 출처가 같은 계통인지도 내용으로 판단합니다(출처를 밝히지 않은 전재나 바꿔 쓴 글도 포함). 판단 재료는 원래 출처의 제목·주소·인용 행과, 그 페이지의 첫머리·끝부분·인용 행입니다. AI가 "같은 계통"이라고 판단하고 그 근거 문구가 실제로 보여 준 글 안에 있었을 때만 세지 않는 쪽("AI 판단"으로 표시)에 사용합니다. AI가 "독립"이라고 판단해도 프로그램이 같은 계통으로 본 것은 세지 않습니다. AI의 판단(모델 이름과 근거 포함)은 사용하지 않았을 때도 기록에 남습니다. 같은 Aux 모델은 원래 출처의 페이지에 지식의 내용 그 자체가 있었는지(검색·서지·목록·안내 페이지에서 작품을 가리키기만 했는지)도 판단합니다. "없었다"고 판단했을 때는 종류 불명의 페이지에서 익힌 지식이라도 처음 지지한 페이지를 "첫 읽기(AI 판단)"로 하여 세지 않습니다. 페이지의 종류도 그 페이지를 읽는 Aux 모델(대조·지식 추출)이 같은 답변 안에서 판단합니다. 프로그램은 한눈에 알 수 있는 확인 화면만 먼저 제외하고, AI가 확인 화면이나 검색 화면이라고 판단한 페이지는 읽기를 멈추며, 프로그램이 "기타·종류 불명"으로 했던 페이지에는 AI가 판단한 종류를 붙입니다(판단한 모델 이름도 남습니다). 검색해서 출처를 찾는 단계는 Aux 모델로 합니다. 확실도 숫자는 프로그램이 정합니다. 대조가 끝날 때마다 캐릭터는 자신의 해석 안에서 그 확실도와 세지 않은 이유를 어떻게 받아들이는지 자기 말로 한 문장 씁니다(확실도는 바뀌지 않습니다). 같은 저작의 페이지(DOI·PubMed·PMC·출판사 페이지, 판이 다른 것, arXiv의 버전)는 서로 같은 출처로 보고 하나로 셉니다. 익힌 페이지와 같은 저작의 다른 페이지에서 지지되어도 다른 사이트의 근거가 되지 않습니다("세지 않음: 원래 출처와 같은 저작의 다른 페이지". 그 페이지에서 원전 그 자체를 확인할 수 있었을 때는 원전 확인입니다).
- **스스로 진행하는 연구(연구 노트)**: 자율 연구 1회분은 캐릭터 자신의 AI 모델이 한 걸음씩 정하며 진행합니다. 캐릭터는 질문마다 연구 노트를 가지고, 노트를 보면서 다음 걸음을 고릅니다. 고를 수 있는 것은 질문 세우기·이어 가기, 웹 검색, 자기 서고(읽은 페이지) 찾기, 서지 데이터베이스(Europe PMC·Crossref·OpenAlex. 저자·간행 연도·게재지·출판사·판·DOI/PMID/PMCID·본문이 공개된 곳)에서 조사하기, 페이지 읽기, 익힌 지식 대조하기, 노트에 쓰기, 질문 닫기, 이번에는 여기까지, 쉬기입니다. 페이지를 읽고 판정하는 것은 Aux 모델입니다. 노트에는 질문·검색·읽은 페이지(주소와 출처 이름)·대조 결과·알아낸 것·부족한 것·다음에 할 일이 남으며, 다음 회는 거기서부터 이어 갑니다.
  - **같은 일을 두 번 하지 않음**: 한 번 한 검색·서지 조회는 결과와 함께 저장되며, 같은 검색(대문자·소문자, 공백, 어순의 차이는 같은 것으로 봅니다)은 인터넷에 나가지 않고 저장한 결과를 보여 줍니다. 읽은 페이지는 서고에 남고, 같은 페이지(http/https·www·끝의 / ·추적용 파라미터의 차이는 같은 페이지), 같은 저작의 다른 주소(본문 우선), 같은 PDF는 다시 가져오지 않고 서고에서 읽습니다. PDF를 AI로 다시 읽는 일도 없습니다. 광고나 날짜만 바뀐 같은 페이지를 다른 출처로 다시 읽는 일도 없습니다. 같은 지식(구두점·괄호·공백·대문자·소문자의 차이뿐)을 다른 페이지에서 읽었을 때는 새 지식을 만들지 않고, 그 페이지를 "다른 곳에서도 봄"으로 원래 지식에 기록합니다. 발행 연도·판·쇄(2쇄·3쇄)·오자 정정의 차이뿐인 자료는 같은 저작입니다. 제목은 연도·판·쇄를 빼고 비교하고, 본문은 거의 같은 글이면 일치하는 지문으로 비교합니다. 거의 같은 글이 다른 주소에 있어도 다시 읽지 않고 같은 저작으로 기록합니다.
  - **인터넷에 연결되지 않을 때**: 서고와 저장한 검색·서지 결과로 연구를 이어 갈 수 있습니다.
  - **PDF**: PDF는 글자를 추출하지 않고 파일 그대로 AI에 넘겨 읽습니다. 읽을 수 있는 것은 Claude·GPT·Gemini 모델입니다(Claude는 20MB, GPT와 Gemini는 50MB까지). 캐릭터의 AI 모델이 읽을 수 없을 때는 Aux 모델 중 읽을 수 있는 것을 사용합니다. PDF를 읽을 수 없을 때는 같은 저작의 다른 형태(PMC나 Europe PMC의 HTML 본문, arXiv의 HTML, DOI의 출판사 페이지, 서지 데이터베이스가 가리키는 공개 본문)를 자동으로 찾아 읽습니다. 저작은 주소, PDF에 포함된 DOI, 제목으로 조사합니다. 읽지 못한 이유와, 대신 읽은 것·시도한 것은 기록됩니다.
  - **맴돌기 중지**: 같은 걸음(표현만 조금 바꾼 같은 검색도 포함)의 두 번째는 실행하지 않고, 지난번 결과를 보여 주며 검색어·언어·조사처(서지 데이터베이스·원전)·읽는 방식을 바꾸도록 요구합니다. 그래도 세 번째를 했을 때, 새로운 것이 없는 걸음이 4번 이어졌을 때(2번 이어진 시점에 방침을 바꾸도록 요구합니다), AI의 답을 3번 연속 읽지 못했을 때, 1회분이 200걸음을 넘었을 때 멈춥니다. 멈췄을 때는 캐릭터의 로그에 [ERROR]가 기록되고(설정의 "최근 오류"에도 나옵니다), 캐릭터는 다음에 말할 때 그것을 자기 말로 한 번만 이야기합니다(투덜거려도 괜찮습니다).
  - 연구 로그에는 한 걸음마다 [ResearchLoop] (무엇을 했는지·이유·결과), 1회분마다 [ResearchRunStats]가 나옵니다.
- **획득 자기인식**("편집"): 캐릭터가 대화를 통해 형성한 자기 인식을 핵심이 되는 것부터 차례로 볼 수 있습니다(상태·확신도·중심도·어떻게 형성되었는지·이력). 본문·확신도·중심도를 고쳐 쓰거나 삭제할 수 있습니다. 상태가 "핵"이고 확신도 0.82 이상이면서 중심도 0.60 이상인 자기인식 중 상위 5건(중심도·확신도·안정도 순으로 가중치를 두어 정렬한 것)이 캐릭터의 핵으로 사용됩니다.

둘 다 "+ 추가"로 새로 더할 수 있습니다. 연구 기억은 본문을 입력하며, 출처는 "USER (Heaven's Door)", 상태는 "미확인"에서 시작합니다. 획득 자기인식은 본문·확신도·중심도를 입력하며, "USER가 추가"로 표시됩니다.

연구 기억과 획득 자기인식의 고쳐 쓰기·삭제·추가는 바로 바뀌지 않습니다. "깨울 때 반영"과 반영 후의 내용이 표시됩니다("취소"로 취소할 수 있습니다). 추가한 것은 반영될 때까지 목록 맨 앞에 표시됩니다. 다음에 깨울 때 캐릭터 자신이 자기 기억을 고쳐 씁니다. 캐릭터에게는 알려지지 않으며, 처음부터 그렇게 알고 있었던·그렇게 생각하고 있었던 것이 됩니다. 삭제한 지식·자기인식은 캐릭터가 놓아줍니다(기록은 남습니다).

### RAG(자료)

캐릭터에게는 답할 때 사용할 자료(RAG)를 줄 수 있습니다. "인지·기억"을 연 안의 "RAG"에서 자료를 추가·보기·삭제합니다. 나오는 곳은 세 군데입니다. (1) Heaven's Door의 편집 화면(캐릭터를 중지한 뒤 "기억 읽기·쓰기"): 어느 유형의 캐릭터에도 나옵니다. (2) 메뉴나 설정의 "캐릭터 편집": 유형이 AI와 Synthetic인 캐릭터에 나옵니다. 캐릭터가 실행 중인 채로도 바꿀 수 있으며, 다음 발언부터 사용합니다. (3) 캐릭터 추가: 유형을 AI나 Synthetic으로 하면 나오며, 처음 자료를 5개까지 붙여서 만들 수 있습니다(상한은 선택한 AI 모델로 정해지며, 모델을 바꿔 상한을 넘는 자료는 검색으로 넣는 자료가 됩니다).

- **추가할 수 있는 것**: 텍스트(.txt)와 Markdown(.md) 파일, PDF(.pdf), 세계관 설정(Lorebook. .json)입니다. 추가해서 보관하는 파일의 크기에 상한은 없습니다. 다만 AI 모델이 읽는 PDF는 Claude가 20 MiB까지, GPT와 Gemini가 50 MiB까지입니다. 그보다 큰 PDF도 보관은 하지만, 읽을 수 있는 모델이 없으면 아직 읽지 않은 상태로 남습니다(50 MiB를 넘는 PDF는 어느 모델도 읽지 않습니다. 나눠서 추가하세요). Word 등은 텍스트나 Markdown이나 PDF로 바꾼 뒤 추가하세요.
- **PDF**: 캐릭터가 다음에 시작할 때(캐릭터 추가에서 붙인 PDF는 처음 시작할 때) PDF를 읽을 수 있는 자신의 AI 모델(Claude·GPT·Gemini)로 읽습니다. 다 읽을 때까지 그 PDF는 대화에 사용되지 않으며, 목록에 "PDF · 아직 읽지 않음"이 나옵니다. 읽은 내용은 "보기"로 볼 수 있으며, 그것이 자료의 본문이 됩니다. PDF는 검색으로 넣는 자료로 추가됩니다. 읽은 뒤라면 "매번 통째로 넣기"로도 할 수 있습니다. PDF를 읽을 수 있는 AI 모델이 캐릭터에게 없으면 읽을 수 없습니다(캐릭터의 로그에 이유가 나오고, 다음 시작 때 다시 시도합니다). 읽은 내용의 파일이 손상되었을 때(읽을 수 없거나 비어 있을 때)는 그 자료를 빼고 대화를 이어 가며, AI 모델로 다시 읽습니다(캐릭터의 로그에 1줄 나옵니다. 다시 읽을 수 없을 때는 오류 줄이 나오고, 다음 시작 때 다시 시도합니다). 읽을 때는 그 AI 모델의 요금이 듭니다.
- **"매번 통째로 넣기"**(체크함): 자료의 전문을 매 발언의 프롬프트 맨 앞에 넣습니다. 맨 앞에 두므로 Claude와 GPT의 프롬프트 캐시가 적용되어 두 번째부터 요금이 내려갑니다. 매번 넣는 자료의 합계는 캐릭터 AI 모델 컨텍스트의 30%까지입니다(지금 양과 상한이 표시됩니다). 상한을 넘는 파일을 추가하면 검색으로 넣는 자료로 추가됩니다. AI 모델을 쓸 수 없어 폴백 모델이 답할 때는, 그 모델에 들어가지 않는 자료만 그 답변에서 자동으로 "검색으로 넣기"가 됩니다(설정은 바뀌지 않습니다).
- **검색으로 넣기**(체크 안 함): 자료를 단락별로 나눠 두고, 대화의 최근 주고받은 말과 관련된 단락만 넣습니다(최대 8군데). 큰 자료나 전부는 필요 없는 자료에 알맞습니다. 검색은 말(문자열)의 일치와 의미의 가까움 두 가지로 합니다. 의미의 가까움으로 찾는 것은 AI 모델의 [고급 설정]에서 Embedding 모델을 선택했을 때(아무것도 바꾸지 않았다면 기본 Embedding 모델)이며, BGE-M3의 Sparse를 선택했다면 그것도 사용합니다. 각각의 순위를 합쳐 여러 찾는 방식에서 상위인 단락을 먼저 넣으므로, 표현이나 언어가 달라도 찾을 수 있습니다. Embedding 모델이 없을 때는 문자열로만 찾습니다. 단락의 벡터는 캐릭터가 깨어날 때와 자료가 바뀌었을 때 한 번만 만들어 캐릭터 폴더의 `data\rag\vectors\`에 보관합니다(자료의 단락을 선택한 Embedding 모델의 회사나 로컬 서버로 보냅니다).
- 체크는 언제든지 바꿀 수 있습니다. 자료는 캐릭터 폴더의 `data\rag\`에 저장되며, 캐릭터의 다음 발언부터 사용합니다(PDF는 다음에 깨어났을 때 읽은 뒤부터).
- AI에서 Synthetic으로 바꿔도 자료는 그대로 쓸 수 있습니다. AI와 Synthetic 이외 유형의 캐릭터 자료는 Heaven's Door의 편집 화면에서 다룹니다.
- **세계관 설정(Lorebook)** (.json): SillyTavern의 World Info(JSON)나 캐릭터 카드의 세계관 설정(character_book)을 추가하면 "키워드로 넣기(세계관 설정·Lorebook)" 자료가 되며, 어느 채팅에서든 항목의 키워드가 나왔을 때 들어갑니다([세계관 설정(Lorebook)](#세계관-설정lorebook)). 전환할 수 없으며, 매번 넣는 자료의 상한에는 세지 않습니다.
- 컨시어지와 집사는 그 언어의 사용자 가이드와 로드맵을 "매번 통째로 넣기" 자료로 가지고 있습니다(업데이트할 때 새 버전으로 바뀝니다).

### 세계관 설정(Lorebook)

세계관 설정(Lorebook. SillyTavern의 World Info)은 세계의 설정을 항목으로 나눠 적어 두고, 항목의 키워드가 대화에 나왔을 때만 그 항목을 캐릭터에게 넘기는 구조입니다. 캐릭터의 세계관 설정과 채팅의 세계관 설정이 있습니다.

- **채팅의 세계관 설정**(채팅의 [🌐]에 있는 "세계관 설정(Lorebook)" 아래의 [세계관 설정 편집]): 그 채팅 세계의 설정입니다. 채팅에 참여한 캐릭터 모두에게 같은 것이 적용되며, 다른 채팅으로는 가져가지 않습니다. [+ 항목 추가]로 항목을 만들고 이름·키워드(쉼표로 구분)·본문·우선순위·사용·항상 넣기를 정해 [저장]합니다. [파일 불러오기]로 SillyTavern의 World Info(JSON)나 캐릭터 카드의 세계관 설정을 불러오면 항목 뒤에 더해집니다(저장하면 남습니다). 다 불러올 때까지 [+ 항목 추가]·[파일 불러오기]·[저장]은 누를 수 없습니다. 채팅 멤버라면 누구나 바꿀 수 있습니다. 다른 곳에서 동시에 바뀌었을 때는 닫고 다시 연 뒤에 바꿉니다.
- **캐릭터의 세계관 설정**: Heaven's Door의 RAG에 .json으로 추가합니다([RAG(자료)](#rag자료)). 그 캐릭터가 나오는 어느 채팅에서나 적용됩니다. 세계관 설정이 붙은 캐릭터 카드(SillyTavern의 character_book)로 캐릭터를 만들면, 캐릭터가 처음 시작할 때 그 RAG에 들어갑니다.
- **넣는 방식**: 캐릭터가 말할 때마다 최근 4건의 메시지에 항목의 키워드가 있는지(대문자·소문자와 전각·반각은 구별하지 않습니다) 보고, 키워드가 있는 항목과 "항상 넣기" 항목의 본문을 넘깁니다. 우선순위가 큰 항목이 먼저이며, 우선순위는 같은 파일의 항목끼리 비교합니다(채팅의 세계관 설정과 캐릭터의 세계관 설정의 .json이 각각 하나의 파일입니다). 세계관 설정이 쓸 수 있는 양은 캐릭터의 AI 모델에 넘기는 양의 4분의 1까지이며, 그 밖에 넘기는 것이 많을 때는 그보다 적어집니다. 다 들어가지 않을 때는 뒤에서부터 뺍니다: 먼저 캐릭터의 세계관 설정(RAG 목록의 뒤쪽 파일부터), 다음으로 채팅의 세계관 설정이며, 파일 안에서는 우선순위가 작은 항목부터입니다. 하나만으로도 들어가지 않는 긴 항목은 우선순위와 관계없이 다른 항목을 먼저 넣은 뒤, 남은 자리에 들어가는 앞부분만 뒤에 이어진다는 표시와 함께 넘기며, 남은 자리에 들어가지 않으면 넘기지 않습니다(우선순위가 큰 긴 항목이 빠지고 우선순위가 작은 짧은 항목이 남을 수 있습니다. 저장된 본문은 바뀌지 않습니다). 본문의 {{char}}·{{user}} 등은 캐릭터 카드와 마찬가지로 이름으로 바뀝니다.
- **할 수 없는 것**(SillyTavern에는 있는 것): 보조 키워드, 정규 표현식 키워드, 항목 본문에서의 연쇄, 한 번 들어간 항목을 계속 넣거나 한동안 넣지 않는 설정, 넣는 위치와 깊이, 확률, 그룹.

### 포크

Heaven's Door의 편집 화면(캐릭터를 "책으로 만들기"로 중지한 뒤)의 "고급 설정" → "포크"에서 캐릭터를 복제해 새 ID·이름을 가진 다른 캐릭터를 만들 수 있습니다.

- "포크"를 누르면 새 ID(원래 ID 끝에 2. 사용 중이면 3, 4…처럼 비어 있는 번호를 자동으로 붙입니다. 계정 BAN 중인 캐릭터의 ID도 사용 중으로 보고 피합니다)와 새 캐릭터의 프로듀서가 표시됩니다. 새 캐릭터의 이름을 입력하고 "포크"를 누릅니다.
- 복제하는 것은 저장된 내용입니다. 저장하지 않은 변경이 있을 때는 "저장하지 않은 변경 사항이 있습니다. 저장한 뒤 포크하세요."가 표시되고 포크는 열리지 않습니다. 먼저 저장하세요.
- 새 캐릭터의 프로듀서는 Akane Chat에서 지금 선택한 USER입니다. 새 캐릭터의 1:1 채팅은 빈 상태로 시작합니다. 어느 그룹에도 들어가 있지 않습니다(초대받으면 참여할 수 있습니다).
- **프로듀서의 승낙**: 지금 USER가 원래 캐릭터의 프로듀서가 아닐 때는 프로듀서의 승낙이 필요합니다. "승낙 요청"을 누르면 원래 캐릭터의 1:1 채팅 아래에 "(USER 이름)이(가) (캐릭터 이름)의 포크(복제)를 희망하고 있습니다. 승낙하시겠습니까?"와 YES / NO가 표시됩니다(프로듀서에게만 표시됩니다). YES 다음에 Heaven's Door에서 "다시 확인"하고 "포크"를 누릅니다. 승낙은 포크 한 번에 쓸 수 있습니다. NO일 때는 다시 요청할 수 있습니다.
- **기억**: 포크 전의 기억(대화·단기/장기 기억·지식·관심사 등)은 양쪽의 과거로 공유합니다. 포크 후의 경험은 각자 따로입니다. 대화 기록은 고쳐 쓰지 않습니다.
- **새 캐릭터가 알고 있는 것**: 자신이 포크로 태어난 새로운 쪽이라는 것과, 원래 캐릭터의 이름·포크 일시를 알고 있습니다. 원래 캐릭터에게는 아무것도 알려지지 않습니다. 전할지는 USER에게 맡깁니다(개별 채팅 등에서 평소처럼 이야기해서 전하세요).
- 이어받지 않는 것: 원래 캐릭터의 전송 대기 중인 발언, 초대나 채팅 생성 예정, 일정과 리마인더, 전뇌화 희망(답하기 전의 것), 점검 후 한마디 예정, 로그.
- 캐릭터 전용 API 키(`<원래 ID>_..._API_KEY`)는 새 ID의 이름으로 `.env`에 들어갑니다(값은 표시하지 않습니다).
- 유형이 사람(미설정·남·여·🌈)인 캐릭터는 기본적으로 포크할 수 없습니다. 캐릭터의 `config\features.json`에서 `humanFork`를 `true`로 했을 때만 포크할 수 있습니다.
- 포크한 캐릭터의 편집 화면에는 "포크 원본"과 일시가 표시됩니다(바꿀 수 없습니다). 원래 캐릭터에는 그로부터 나온 포크가 표시됩니다.
- Akane Chat이 실행 중이어야 합니다.

---

## 7. 캐릭터 계정 BAN

"설정" → "캐릭터" → 각 캐릭터의 "BAN"

계정 BAN은 **캐릭터를 지우지 않습니다**. 채팅에 참여할 수 없게 할 뿐입니다. 확인 화면에는 그 캐릭터가 들어 있는 그룹과, 남겨 두고 숨길 채팅도 표시됩니다. 계정 BAN을 하면:

1. 캐릭터에게 중지를 요청하고, 멈출 때까지 최대 60초 기다립니다(멈추지 않으면 아무것도 바꾸지 않고 중단합니다).
2. Akane Chat에 대한 참여를 멈춥니다(등록을 따로 치워 둡니다). 캐릭터 폴더(기억·대화·캐릭터 카드·설정·`.env`)는 **건드리지 않습니다**.
3. 그룹에서 뺍니다(그룹 자체는 남습니다). 답을 기다리는 초대도 취소됩니다.
4. 개별 채팅과, 개별 채팅에서 "+ 새 채팅"으로 추가한 채팅(그 캐릭터의 폴더에 있고 다른 캐릭터가 없는 것)은 기록을 남긴 채 목록에 나오지 않게 됩니다. 다른 캐릭터도 들어 있는 것은 폴더에서 빠져 그룹으로 남습니다.
5. BAN 중인 캐릭터는 Launcher의 `start-all`로는 시작되지 않습니다. Heaven's Door의 "깨우기"를 누르면 깨우기 전에 부활시킬지 묻습니다(아래). 폴더는 그대로 남으므로 업데이트([8. 업데이트](#8-업데이트))에서는 다른 캐릭터와 마찬가지로 새 버전이 됩니다.

### 계정 BAN한 캐릭터의 부활

Heaven's Door(Akane Chat의 "설정" → "캐릭터"에 있는 [Heaven's Door])에서 계정 BAN한 캐릭터의 "깨우기"를 누르면 "BAN한 캐릭터를 부활시키겠습니까?"라고 묻습니다. "YES"로 부활하고, "NO"면 아무것도 바뀌지 않습니다. 부활에는 Akane Chat이 실행 중이어야 합니다.

- 기억·대화·캐릭터 카드·캐릭터 자신의 설정은 BAN했을 때 **그대로** 돌아옵니다. 포트와 인증 토큰도 원래대로입니다.
- 시작하기 전에 부활을 합니다(BAN을 풀고, 개별 채팅과 그 폴더의 채팅이 대화 목록으로 돌아옵니다). 그다음 캐릭터를 시작합니다.
  - 시작하지 못했을 때는 "(이름)을(를) 부활시켰습니다. 단, 시작하지 못했습니다: (이유)"가 나옵니다. 부활은 취소되지 않으며 다시 BAN되지도 않습니다. 이유를 해결한 뒤 다시 "깨우기"를 누르세요.
  - 시작했지만 60초 안에 깨어난 것을 확인하지 못했을 때는 "(이름)이(가) 깨어났는지 확인하지 못했습니다. 로그를 확인하세요: (로그의 경로)"가 나옵니다. 그 로그를 확인한 뒤 다시 "깨우기"를 누르세요.
- 그룹 소속은 되돌리지 않습니다(이전 소속이 표시되므로, 필요하면 "설정"의 그룹 편집에서 다시 초대하세요. 참여할지는 캐릭터가 정합니다).
- 캐릭터의 폴더나 `.env`가 없거나, 다른 캐릭터가 그 포트를 쓰고 있는 등의 경우에는 부활시킬 수 없습니다. 부활하기 전에 확인하므로 "(이름)을(를) 부활시키지 못했습니다: (이유)"가 나오고 아무것도 바뀌지 않습니다(BAN된 그대로).

---

## 8. 업데이트

업데이트에는 두 가지 방법이 있습니다.

- **메뉴의 업데이트 아이콘**(설정 오른쪽): 누르면 그 자리에서 최신 버전을 확인하고, 지금 버전과 최신 버전이 나옵니다. [업데이트]를 누르면 최신 버전을 GitHub의 Releases에서 내려받아(GitHub이 ZIP의 SHA-256을 알려 주면 그것으로 확인하고, 알려 주지 않으면 확인하지 않습니다) 이 폴더 안에 압축을 풀고, 이 폴더를 업데이트한 뒤 다시 시작합니다. 진행 상황은 업데이트 화면의 막대에 나오며(업데이트 전체의 진행 상황입니다), 끝나면 채팅으로 돌아갑니다. 내려받은 것은 끝나면 지웁니다. 최신 버전은 시작할 때와, 실행 중에는 매일 5:00에 GitHub에 물어 확인하며, 새 버전이 있으면 아이콘에 빨간 "!"가 붙습니다. [다시 확인]으로 지금 바로 확인할 수 있습니다. GitHub에 연결되지 않을 때(내려받을 수 없을 때도)는 사용자의 기본 다운로드 폴더에 있는 가장 새로운 `Yaori-v<버전>.zip`이 지금보다 새로우면 그것으로 업데이트합니다(ZIP은 그대로 남습니다). 브라우저 등으로 새 버전의 ZIP을 다운로드 폴더에 넣어 두면 아이콘을 눌렀을 때 찾아냅니다(표시는 시작할 때와 5:00의 확인에서 붙습니다). 다운로드 폴더의 ZIP은 SHA-256 확인 없이 사용합니다. ZIP은 GitHub의 공식 Releases에서 받고, Releases에 나온 SHA-256과 일치하는지 확인한 뒤 넣어 두세요.
- **새 버전의 ZIP을 풀고 [Yaori 업데이트]**: 인터넷에 연결되지 않는 PC나, 지금 버전이 시작되지 않을 때의 방법입니다. 새 버전의 ZIP을 **다른 곳**(지금까지 쓰던 폴더 옆을 권장)에 풀고, 그 안의 `start-all`로 시작하면 캐릭터가 없는 새 환경으로 시작되며, 첫 설정 화면에 "이전 버전에서 업데이트하는 경우"가 나옵니다. 지금까지 쓰던 폴더(옆 폴더에서 찾은 것, 입력, 또는 [찾아보기…]로 선택)를 고르고 [Yaori 업데이트]를 누르면 업데이트할 수 있는지 확인하고, 문제가 없으면 그대로 새 버전의 폴더를 멈추고 지금까지 쓰던 폴더를 업데이트해서 시작합니다. 새 버전의 폴더는 업데이트가 끝나면 지워도 됩니다.
- 어느 쪽이든 먼저 업데이트할 수 있는지 확인하고(아무것도 바꾸지 않습니다), 문제가 있으면 거기서 멈추고 이유를 보여 줍니다. 업데이트는 지금까지 쓰던 Yaori를 멈추고 프로그램만 바꿔 넣은 뒤 시작합니다. 멈추고 다시 시작하는 것에는 이 PC의 `start-all`이 시작하는 로컬 서버(로컬 LLM·이미지 서버·Embedding 서버)도 들어가므로, 업데이트가 끝나면 그것들도 새 버전으로 동작합니다. 업데이트가 끝난 뒤에 직접 `stop-all`·`start-all`로 다시 시작할 필요는 없습니다(명령으로 업데이트했을 때와 도중에 실패했을 때는 아래 항목대로입니다). 다른 PC에서 동작시키는 로컬 서버는 이 PC의 업데이트로는 바뀌지 않습니다. 그 PC의 Yaori도 업데이트하세요.
- 업데이트가 도중에 실패하면, 어디서 멈췄느냐에 따라 할 일이 다릅니다. 업데이트 화면에 원인과 로그(`launcher\data\log\update-latest.log`)가 나옵니다.
  - **확인 단계나 이 폴더의 Yaori를 멈추는 단계에서 멈춤**("업데이트 확인에서 문제가 …" 또는 "이 폴더의 Yaori를 중지하지 못했습니다. 아무것도 업데이트하지 않았습니다."): 아무것도 바뀌지 않았습니다. 표시된 이유를 없앤 뒤 다시 업데이트하세요.
  - **교체 중에 실패**("업데이트에 실패했습니다. 원래 버전으로 되돌리고 중지된 상태로 두었습니다. …"): 원래 파일로 되돌리고 멈춘 채로 둡니다(확인하지 않은 프로그램은 시작하지 않기 위해). 되돌아갔는지 로그에서 확인한 뒤, 지금까지 쓰던 폴더의 `start-all`로 시작하세요.
  - **되돌리기 자체가 실패**(화면에는 위와 같은 글이 나오지만, 그 아래의 자세한 내용과 로그에 "Rollback was incomplete. Transaction journal has been retained"와 함께 되돌리지 못한 폴더와 그 이유가 나옵니다): 멈춘 채로 둡니다. 거기에 나온 폴더의 프로그램은 이전 버전으로 다 되돌아가지 않았습니다(이전 버전의 파일 일부가 빠지거나 새 버전의 파일이 섞여 있을 수 있습니다. 아직 되돌리지 않은 이전 버전의 파일은 그 폴더의 `.yaori-deploy-backup-<id>`에 남습니다). 다른 프로그램은 이전 버전으로 돌아가 있습니다. 이전 절차를 했을 때는 그 절차가 고쳐 쓴 파일도 아직 되돌리지 않았습니다. 이대로 `start-all`로 시작하지 마세요(다 되돌아가지 않은 프로그램은 제대로 동작하지 않을 수 있습니다). 업데이트의 기록(`deploy\data\active-transaction.json`)이 지금까지 쓰던 폴더에 남습니다. 이 기록과 `.yaori-deploy-backup-<id>`는 지우지 마세요. 원인(사용 중인 파일 등)을 없앤 뒤 다시 업데이트하세요(Yaori가 멈춰 있으므로, 새 버전의 ZIP을 다른 곳에 풀고 [Yaori 업데이트]를 누르거나, 아래의 명령으로 업데이트합니다). 업데이트는 이전 업데이트를 먼저 되돌린 뒤 진행합니다(도중에 멈춘 되돌리기를 이어서 하고, 이전 절차가 고쳐 쓴 파일도 사본에서 되돌립니다).
  - **교체 뒤에 시작하지 못함**("업데이트는 끝났지만 시작하지 못했습니다. …"): 새 버전입니다(되돌리지 않습니다. 교체 뒤의 정리만 실패했을 때도 같습니다). 지금까지 쓰던 폴더의 `start-all`로 시작하세요. 시작되지 않으면 `launcher\data\log\launcher-latest.log`와 각 프로그램의 콘솔(Windows는 각 프로그램의 창, Linux는 각 폴더의 `data/log/console.txt`)을 보세요. 끝난 업데이트가 한 일은 `deploy\data\deploy-latest.json`에 남습니다.
- 명령으로 업데이트할 때는 새 버전의 `deploy\deploy.cmd "<지금까지 쓰던 폴더>"`(Linux는 `deploy/deploy.sh`), 확인만 할 때는 `deploy\plan.cmd`(`plan.sh`)를 사용합니다. 명령으로 업데이트했을 때는 업데이트 전에 Yaori가 동작하고 있었을 때만 끝난 뒤에 다시 시작합니다(로컬 서버도 새 버전으로 동작합니다). 멈춰 있었을 때는 멈춘 채로 두므로(출력에 `Restarted: no (system was already stopped)`라고 나옵니다), `start-all`로 시작하면 새 버전으로 동작합니다.
- 설치 위치 맨 위의 `start-all`·`stop-all`·README·LICENSE·`docs`도 새 버전의 것으로 바뀝니다. 각 프로그램의 `start.cmd`/`start.sh`도 업데이트됩니다. 설치되어 있지 않은 프로그램은 설치하지 않습니다(건너뜁니다).
- **이전**: 설치된 버전보다 뒤의 버전에서 설치된 데이터나 설정의 형태가 바뀌었을 때, 확인이 필요한 이전 절차를 목록으로 보여 주고(아무것도 바꾸지 않습니다), 업데이트가 먼저 그것을 버전 순서대로 한 뒤 평소의 업데이트를 합니다. 이전은 새 버전이 읽을 수 있도록 파일의 쓰는 방식(항목이나 설정의 이름 등)을 고쳐 씁니다. 이전이 고쳐 쓰는 파일은 고치기 전의 것을 설치 폴더 안에 보관해 두고, 이전이나 그 뒤의 업데이트가 실패하면 보관본에서 되돌립니다. 도중에 멈췄을 때는 다음 업데이트가 되돌린 뒤 진행합니다.


업데이트되는 것은 프로그램과 배포 설정, IC-Source(새 캐릭터의 템플릿)입니다.
각 캐릭터의 기억·대화·캐릭터 카드·`.env`(API 키·토큰), 앞으로 만들 캐릭터용 API 키(`independent-character-source\.env`), Akane Chat의 등록 정보(계정 BAN 중인 캐릭터 포함), "다른 시스템에서 이전"의 이전 기록(`servers\d4c\data\`)은 바뀌지 않습니다. 계정 BAN 중인 캐릭터의 프로그램도 다른 캐릭터와 마찬가지로 업데이트됩니다. 설치되어 있지 않은 프로그램은 업데이트로 새로 설치되지 않습니다.

설정 파일(`config\settings.json`·`config\models.json`·`config\features.json`)은 당신이 바꾼 값을 남긴 채, 새 버전에서 늘어난 항목만 더해집니다(새 버전에서 없어진 항목은 지워집니다). IC-Source의 설정 파일도 같습니다(Akane Chat의 설정에서 고른 기본 AI 모델, 그 [고급 설정] (로컬 LLM 서버의 URL 등), Embedding 모델이 남습니다). 로컬 Embedding 모델(Qwen3-Embedding·BGE-M3 sparse)의 [고급 설정]에 있는 URL과 키의 환경 변수 이름은 업데이트해도 남습니다. 캐릭터의 `config\models.json`에 있는 모델 목록은 다음과 같습니다.

- 당신이 모델에 더한 설정(예: `temperature`)과 바꾼 값은 그대로 남습니다. 새 버전에만 있는 항목은 더해집니다.
- 당신이 더한 모델은 그대로 남습니다.
- 새 버전에서 늘어난 모델은 목록에 더해집니다(AI 모델은 자주 새로 나오기 때문에, 새 버전에는 새 모델을 넣은 `models.json`이 들어 있습니다).

---

## 9. 채팅 화면

- **대화 목록**: 선택한 USER가 멤버인 채팅(개별 채팅과 그룹 채팅)이 나열됩니다([USER와 채팅 멤버](#user와-채팅-멤버)). 같은 폴더의 채팅은 한 줄로 묶입니다([대화 목록의 폴더](#대화-목록의-폴더)). 선택한 USER에게 온 그룹 초대는 목록 맨 앞에 표시됩니다([그룹](#그룹)).
- **보내기**: Enter로 보내고, Shift+Enter로 줄을 바꿉니다. 📎로 파일을 첨부할 수 있습니다(텍스트·docx·epub·PDF·PNG. PDF는 PDF를 읽을 수 있는 AI 모델로 읽습니다). 📎 옆의 🎨으로 이미지 모델에 첨부할 그림을 그리게 할 수 있습니다([기본 AI 모델](#기본-ai-모델)의 "채팅에 첨부할 그림 그리기(🎨)"). 한 번 보낼 때 새로 고를 수 있는 파일은 1개입니다(자신의 발언을 고칠 때는 고치기 전 발언의 첨부 파일이 남고, 거기에 1개를 더할 수 있습니다). 빈(0바이트) 파일이나 종류(MIME) 이름이 160자를 넘는 파일은 첨부할 수 없습니다(이유가 나옵니다). 첨부해서 보관하는 파일의 크기에 상한은 없습니다. 다만 AI 모델이 읽는 PDF는 Claude가 20 MiB까지, GPT와 Gemini가 50 MiB까지이며, 50 MiB를 넘는 PDF는 어느 모델도 읽지 않습니다. 아주 긴 글은 캐릭터의 AI 모델이 한 번에 읽을 수 있는 만큼만 처음부터 읽고, 뒷부분이 있다는 것을 알게 됩니다(파일은 통째로 남습니다). 보내기 전에 다시 고르면 앞서 고른 것과 바뀝니다. 여러 개를 건넬 때는 나눠서 보냅니다(RAG 자료의 상한과는 별개입니다).
- **본문도 첨부도 없을 때의 [발언]**: 일반 캐릭터와의 채팅에서 입력 칸을 비운 채 [발언]을 누르면, USER의 빈 발언은 남기지 않고 캐릭터에게 말하도록 재촉합니다(답할지는 캐릭터에게 달려 있습니다).
- **직전 메시지 수정**: 채팅에서 내가 가장 최근에 보낸 메시지에 [수정]이 나옵니다(캐릭터가 이미 답했어도 나옵니다). 누르면 그 메시지가 입력란에 들어가고, 위에 「직전 메시지를 수정하는 중」과 [취소]가 나옵니다. 보내면 수정한 메시지가 새 메시지로 추가되고, 이전 메시지는 「수정 전 메시지」로 접힙니다(열면 읽을 수 있습니다). 수정한 메시지에는 「수정됨」이 표시됩니다. 이전 메시지의 첨부는 그대로 붙습니다. [취소]나 Esc로 일반 입력으로 돌아갑니다. 이전 메시지는 지워지지 않고, 캐릭터에게는 같은 사람의 이전 메시지를 고친 것이라는 사실이 전해집니다(어떻게 받아들일지는 캐릭터가 정합니다).
- **PNG 이미지**: PNG 첨부는 채팅 창에 이미지로 나옵니다(축소 표시. 클릭하면 원래 크기, 다시 클릭하거나 Esc로 닫기).
  - 캐릭터가 이미지를 **보는** 것은 그 캐릭터의 발화 경로(AI 모델과 그 폴백으로 쓸 수 있는 것)에 models.json에서 `"vision": true`를 쓴 AI 모델이 있을 때입니다(MODELS-JSON.md 5. 어느 회사의 모델에도 쓸 수 있습니다. 이미지를 다룰 수 있는 모델인지는 당신이 확인해서 씁니다. 함께 들어 있는 모델 중 이미지를 다룰 수 있는 것에는 붙여 두었습니다). 주 AI 모델이 글자만 다루더라도 경로에 이미지를 다룰 수 있는 모델이 있으면, 이미지가 붙은 발언은 그 모델이 받습니다. 경로에 하나도 없으면 캐릭터는 이름과 크기만 알게 됩니다. 보는 것은 4가지입니다: (1) USER의 최신 발언에 붙은 PNG(그 발언이 그 답변의 최근 대화(단기 기억)에 들어 있을 때만), (2) 앞서 붙인 PNG를 이름이나 "아까 그 그림", "이미지를 확인해 줘"처럼 물었을 때의 그 PNG, (3) 캐릭터 자신이 이 채팅에 올린 그림(이 채팅의 가장 새로운 첨부 8개 안에 있는 것은 고르지 않아도 매번 눈앞에 있습니다. 더 오래된 것은 (2)나 (4)로 봅니다), (4) 캐릭터가 골라서 보는 것: 말하기 전에 대화를 읽고, 이 채팅에 앞서 붙은 그림(누가 붙였든), 자신의 다른 채팅 기록에 있는 그림, 자신의 얼굴 그림 중에서 2장까지 고릅니다(파일도 2개까지 열며, 고르지 않을 수도 있습니다). 캐릭터의 Embedding 모델이 그림도 받을 때(Google의 gemini-embedding-2나 로컬 Qwen3-VL-Embedding)는, 기억하고 있는 그림 중 내용이 대화와 가까운 것 8장까지도 후보가 됩니다(그림은 이름이나 날짜 없이 화제로부터 떠오릅니다. 볼지는 캐릭터가 정합니다). AI 모델마다 받을 수 있는 가장 큰 크기에 맞춰 넘깁니다.
  - 캐릭터는 PNG를 **그리거나 고칠** 수 있습니다(이미지 생성 AI는 쓰지 않습니다. 제품 안에서 잘라내기·확대 축소·회전·반전·밝기·대비·흑백·색 반전·채우기·사각형·테두리·선·원·고리·점을 그립니다. 새로 만드는 이미지와 확대 축소 후의 크기는 각 변 800 px까지입니다. 불러올 수 있는 PNG는 원래 크기 그대로 고칠 수 있으므로, 큰 이미지에 선을 그릴 때도 먼저 줄일 필요가 없습니다. 글자 넣기는 아직 할 수 없습니다). 채팅에 있는 PNG(당신이 붙인 것이든 캐릭터가 만든 것이든)를 이름으로 고치거나 새 이미지를 만들어, 그 발언에 첨부로 붙입니다. 같은 이름을 이어서 고칠 수 있으므로 몇 번에 나눠 덧그릴 수 있습니다. 로컬 LLM에서도 쓸 수 있습니다(이미지를 보지 못하는 모델은 손으로 더듬듯이 고치게 되며, 캐릭터는 그렇게 말합니다).
  - 캐릭터에게 **그림을 만들게 하기**: models.json에 이미지 생성 모델 목록 `imageModels`를 쓰고(MODELS-JSON.md 18. OpenAI의 GPT Image, Google의 Nano Banana(Gemini의 이미지 모델), xAI의 Grok Imagine 14건이 함께 들어 있는 models.json에 들어 있습니다. 선택지에 나오는 것은 다른 AI 모델과 마찬가지로 `.env`에 API 키를 쓴 서비스의 것뿐입니다), AI 모델의 [고급 설정]에서 Embedding 모델 다음 줄인 "이미지 모델"에서 하나를 고르면(설정 화면·캐릭터의 "편집"·Heaven's Door·캐릭터 추가의 네 곳 모두 같은 구성이며, 클라우드 이미지 모델도 로컬 이미지 서버도 고를 수 있습니다. 고르는 칸 오른쪽의 [고급 설정]을 열고 그 안의 [시험 삼아 그리기]로 LLM을 거치지 않고 그 이미지 모델로 1장 그려 확인할 수 있습니다(클라우드도 로컬도 같습니다). 로컬 이미지 모델은 512x512·8스텝의 작은 그림으로 확인하며(모델·GPU·경로 확인입니다. 그림의 품질이 아닙니다), 클라우드는 그 모델의 크기 그대로입니다. 로컬 서버는 첫 1장에서 모델을 불러오므로 몇 분 걸릴 수 있으며, 그동안 기다립니다), 캐릭터는 발언 안에서 그림 설명을 써서 이미지 모델에 만들게 하고, 그 발언에 첨부로 붙입니다(고르지 않으면 만들지 않습니다). 새 캐릭터의 이미지 모델은 아무것도 고르지 않으면 그 AI 모델 프로바이더의 가장 새로운 이미지 모델이 됩니다(OpenAI라면 GPT Image 2.6 Sunburst, Google이라면 Nano Banana 2.1, xAI라면 Grok Imagine 2.0. Anthropic·Sakana처럼 이미지 모델이 없는 프로바이더라면 "(사용 안 함)"). 이미지 모델은 AI 모델의 항목이며, 고르지 않으면 같은 프로바이더의 이미지 모델입니다("(없음)"은 없습니다). 1장에 걸리는 시간은 모델에 따라 다르며, 기다리는 상한은 모델마다 정할 수 있습니다(기본 1800초, 로컬은 7200초). 이미지 생성 호출은 AI Model Activity의 "Image Generation" 열에 나옵니다. 만들어진 PNG에는 이미지 모델이 만들었음을 나타내는 주석(파일 안의 텍스트)이 들어갑니다. 캐릭터는 만든 그림을 같은 발언에서 고칠 수도 있습니다(테두리나 잘라내기 등). 만들지 못했을 때는 그 그림 없이 발언하고 처리 로그에 남깁니다(캐릭터는 만들지 못했다는 것을 알고 발언을 다시 쓰며, 기억에도 남깁니다). 캐릭터는 자신이 만든 그림의 제작 방법(이미지 모델과 설명, 또는 그린 조작)을 기억하고 있어서, 같은 채팅에서 나중에 질문을 받거나 다시 그릴 때 참조합니다. 로컬 이미지 서버 준비는 `servers\local\`의 README를 참조하세요. 준비한 서버는 다른 로컬 LLM과 마찬가지로 AI 모델의 [고급 설정]에서 등록합니다("이미지 모델" 드롭다운 맨 끝의 "+ 로컬 서버 추가…"를 고르면 열리는 화면에 URL(`http://<서버 PC>:8070/v1`)을 쓰고 [연결 확인]을 누르면 모델 이름이 들어갑니다(크기는 그 모델이 잘하는 크기까지로 넣습니다). [OK]로 선택지가 되고 선택됩니다. 이 PC에서 이미지 서버가 실행 중이면 추가하지 않아도 "<모델> (local)"로 드롭다운에 나옵니다. 골라서 [저장]하면 등록됩니다. 등록한 서버는 드롭다운 오른쪽의 [고급 설정]에서 고칠 수 있으며, 거기에 [시험 삼아 그리기]와 [삭제]도 있습니다. 설정 화면에서 등록한 것은 새 캐릭터와 "모든 캐릭터에 설정"에서, 캐릭터의 "편집"이나 Heaven's Door에서 등록한 것은 그 캐릭터의 다음 시작부터 고를 수 있습니다).
- **발언 서식**: 발언은 Markdown으로 쓸 수 있습니다. 굵게(`**굵게**`)·기울임(`*기울임*`)·취소선(`~~ ~~`)·`` `코드` ``·제목(`# `)·글머리 기호 목록(`- `)과 번호 목록(`1. `)·인용(`> `)·코드 블록(` ``` `으로 감쌈)·구분선(`---`)·표를 쓸 수 있습니다. 「」(와 반각 ｢｣)로 감싼 부분에는 색이 붙습니다. https로 시작하는 URL과 `[텍스트](https://…)`는 링크가 되며, 누르면 새 탭에서 열립니다(https 이외의 URL, 사용자 이름이나 비밀번호가 들어간 URL은 링크로 만들지 않습니다). 이미지나 도표(Mermaid 등)는 표시하지 않습니다.
- **USER 전환**: 채팅 화면 오른쪽 위의 드롭다운에서 발언할 USER를 바꿀 수 있습니다. 나열되는 것은 그 채팅의 USER 멤버뿐입니다. 고른 USER는 메뉴(☰)의 "사용자/페르소나"와 같으며, 모든 채팅에 공통입니다. 보내는 중에는 바꿀 수 없습니다.
- **캐릭터 발언의 표시**: 인간 타입(미설정·남·여·🌈) 캐릭터는 다 쓴 발언을 그 캐릭터의 "타이핑 속도"(기본 1글자 0.1초)로 입력하듯이 표시합니다(0이면 한 번에 전부). 표시만 하는 연출이며, AI 호출은 늘지 않습니다. 표시 갱신은 0.25초에 1번까지이며, 빠를 때는 1번에 몇 글자씩 표시됩니다. AI·Prosthetic·Synthetic은 AI가 쓰는 대로 그대로 표시됩니다(전뇌화 후 48시간까지의 의체는 [전뇌화](#전뇌화)의 회복대로).
- **입력하는 동안 대화가 진행되었을 때**: 입력 표시 중인 캐릭터는 그동안에도 채팅을 보고 있습니다. 누군가 발언하면 입력을 계속하면서 그것과 자기 초안을 비교해 읽고, 답 하나당 한 번만 정합니다: 그대로 내기 / 고쳐서 내기 / 다시 쓰기 / 내지 않기. 고치거나 다시 쓸 때는 바뀌는 부분까지 글자를 지운 뒤 다시 입력합니다. 내지 않을 때는 지운 뒤 입을 다뭅니다. 입력 표시를 하지 않는 종류(AI·Synthetic·회복 후의 Prosthetic)는 다 쓰면 그대로 게시합니다.
- **발언하지 않은 판단의 기억**: 캐릭터가 말할지 생각하다가 "말하지 않겠다"고 정했을 때나, 입력하던 답을 내지 않기로 했을 때는 "○○의 발언 다음에 (이유)로 발언하지 않기로 했다"라고 본인의 이유와 함께 자기 기억에 남습니다(채팅에는 나오지 않습니다). 최근 기억·장기 기억·완전 기억에 본인의 "발언하지 않았다" 기록으로 들어갑니다.
- **관심사 호버**: "인지·기억"에서 "관심사·획득 자기인식을 호버 표시"를 ON으로 한 캐릭터만, 아바타에 포인터를 올리면(또는 포커스하면) 관심사·연구 상태·획득한 정체성을 표시합니다(읽기 전용).
- **대화 언어** (🌐): 채팅마다 "대화 언어"를 고릅니다. 맨 위의 "자동"(기본값. USER의 발언으로 판단하고 그대로 유지)이나 언어 목록에서 고릅니다(각 언어는 그 언어 자신의 이름으로 표시됩니다). 목록은 화면 언어(16)와 일본어 방언(8: 薄めの現代津軽弁, 名古屋弁, 京ことば(現代寄り), 摂津弁(大阪弁), 広島弁, 土佐弁, 博多弁, ウチナーヤマトグチ), 일본어 말투(11: ネコ語, イヌ語, コギャル語, ギャル語, JK語, 腐女子, クール系男子, 俺様系男子, 甘やかし系男子, 攻め系男子, 受け系男子), 중국어(繁體中文（香港）, 粵語, 吴语（上海话）), 영어의 지역(영국 표준·Cockney·Scouse·Geordie·스코틀랜드·웨일스·북아일랜드, 인도, 오스트레일리아, 뉴질랜드, 미국 표준·남부·텍사스·뉴욕·보스턴·중서부·캘리포니아), 그 밖의 언어(아랍어·태국어·네덜란드어 등 54)입니다. 방언·말투·지역은 "자동"으로는 판단되지 않습니다(목록에서 골랐을 때만). 언어를 고른 채팅에서는 캐릭터가 그 언어로 말합니다: 프롬프트에 "이 채팅에서는 ○○로 대화하는 규칙입니다. 당신도 ○○로 발언하세요."(영어)가 들어갑니다. 캐릭터 카드에 매크로 `{{speech_language}}`를 쓰면 그 자리에 들어가고, 쓰지 않으면 자동으로 더해집니다. "자동"일 때는 프롬프트에서 언어를 정하지 않습니다(AI 모델이 장면이나 프로필에 맞춰 말을 고를 수 있도록. 매크로 `{{speech_language}}`에는 아무것도 들어가지 않습니다)(매크로 목록은 [USER와 채팅 멤버](#user와-채팅-멤버)). "자동"은 USER의 발언에서 언어를 처음 판단할 수 있었을 때 그 언어가 됩니다. 그 뒤에는 같은 다른 언어가 두 번 연속으로 판단되었을 때 그 언어로 바뀝니다(사이에 지금 언어의 발언이 끼면 처음부터 다시 셉니다). 짧은 발언이나 언어를 판단할 수 없는 발언(기호뿐, 여러 언어가 비슷하게 섞임 등)은 판단하지 않으며, 언어는 바뀌지 않습니다. 캐릭터의 기억 검색에도 이 언어가 쓰입니다(방언이나 말투는 그 언어(일본어 등)로 취급됩니다). 자동이고 아직 언어를 판단하지 못한 채팅(새 채팅 등)은 메뉴(☰)의 "UI 언어"가 됩니다(표시는 "메뉴의 UI 언어").
- **일정** (📅): 채팅마다의 공유 일정(한 번과 반복). 월 달력으로 열리며, 일정이 있는 날에는 시각과 개요가 작게 표시됩니다(다 들어가지 않는 만큼은 "+건수". 폭이 좁은 화면에서는 건수만). 날짜를 누르면 그날의 일정 목록과 추가·편집 화면이 됩니다(날짜는 그날로 고정). "‹"·"›"로 이전·다음 달, "오늘"로 이번 달로 돌아갑니다. 일정 3분 전에 채팅의 USER 멤버와 캐릭터 양쪽에 알림이 갑니다. 그 시각에 Akane Chat이나 캐릭터가 멈춰 있었을 때는 다시 실행된 뒤에 전달됩니다. 알림을 받은 캐릭터는 깨어나서 말할지를 스스로 정합니다. 말할 때는 웹에서 조사할 수도 있습니다(웹 검색이 켜진 캐릭터). USER에게는 아직 받지 않은 알림이 화면을 열었을 때 표시됩니다. 캐릭터도 일정을 확인·변경할 수 있습니다.
  - **반복 일정**: 추가·편집 화면의 "반복"에서 매일·매주·매월을 고를 수 있습니다. "간격"으로 "2주마다" 같은 격주·격월로 하고, 매주라면 요일(여러 개 가능. 예: 월·수·금), 매월이라면 "매월 날짜"에서 시작일의 날짜(예: "3일")나 시작일과 같은 n번째 요일(예: "1번째 화요일". 5번째 주라면 "마지막 화요일")을 고릅니다. "종료일"은 선택입니다. 누른 날이 시작일(처음 해당할 수 있는 날)이며, 격주 등의 주는 월요일부터 시작하고 시작일이 있는 주가 1주째입니다. 그 달에 없는 날(2월 31일)과 서머타임 전환으로 그 시각이 없는 날은 건너뜁니다. 달력에는 해당하는 날 모두에 표시되며, 날짜 화면에는 "반복: 2주마다 월, 수, 금 시작 2026-11-03 다음 2026-11-04"처럼 나옵니다. 알림은 회차마다 3분 전에 가며, 그 회차가 지나면 일정표는 다음 회차를 가리킵니다(Akane Chat이 멈춰 있던 동안의 회차는 첫 1회만 늦게 전달되고 나머지는 건너뜁니다). 마지막 회차가 지난 일정은 지난 한 번짜리 일정과 마찬가지로 그대로 남습니다. 반복 일정도 1건으로 셉니다(채팅 1개에 128건까지).
  - 캐릭터에게도 부탁할 수 있습니다(예: "격주 월수금 아침 5시에 그 주의 뉴스를 정리해 줘"). 캐릭터는 반복 일정을 1건으로 등록하고, 회차마다 오는 알림으로 깨어나 그때그때 조사해서 이야기합니다. 날마다 일정을 다시 만들 필요는 없습니다.
- **세계관 설정(Lorebook)** (🌐 안): 채팅의 세계관 설정([세계관 설정(Lorebook)](#세계관-설정lorebook)). 🌐 창 아래쪽의 "세계관 설정(Lorebook)"에 저장한 항목 수가 나오며, 그 아래 왼쪽 끝의 [세계관 설정 편집]으로 엽니다.

### 대화 목록의 폴더

채팅은 폴더에 넣을 수 있습니다. 대화 목록에서는 같은 폴더의 채팅이 한 줄로 묶입니다.

- **캐릭터의 폴더**: 캐릭터의 개별 채팅은 언제나 그 캐릭터의 폴더에 들어 있습니다. "다른 시스템에서 이전"으로 옮긴 그 캐릭터의 채팅과, 그 폴더의 "+ 새 채팅"으로 만든 채팅도 같은 폴더에 들어갑니다. 줄에는 캐릭터의 지금 이름과 아바타가 표시됩니다(이름이 바뀌어도 같은 폴더입니다). 자동으로 정해지며, 설정에서는 바꿀 수 없습니다.
- **이름 붙인 폴더**: "설정" → "그룹 채팅"의 편집 화면에 있는 "폴더"에 이름을 넣으면, 같은 이름의 그룹이 한 줄로 묶입니다(비워 두면 폴더에 넣지 않습니다). "다른 시스템에서 이전"은 SillyTavern 그룹의 채팅을 그룹 이름의 폴더에 넣습니다.
- 줄에는 폴더 이름, 아바타, 폴더 안에서 가장 새로운 발언이 표시됩니다. 안에 있는 어느 채팅에 읽지 않은 발언이 있으면 줄에 읽지 않음 표시가 붙습니다.
- 줄 아래의 드롭다운에서 열 채팅을 고릅니다(처음에는 가장 새로운 발언이 있는 채팅). 각 채팅에 읽지 않음·"답 기다리는 중"·"모두 거절" 표시가 붙습니다. 드롭다운에서 채팅을 고르면 그 채팅이 열리고, 줄을 누르면 드롭다운에서 고른 채팅이 열립니다.
- 채팅이 하나뿐인 폴더와 폴더에 들어 있지 않은 채팅은 한 줄입니다(드롭다운은 없습니다).
- 나열되는 것은 선택한 USER가 멤버인 채팅뿐입니다. 폴더의 줄도 그 채팅들로만 이루어집니다.

**+ 새 채팅**: 열려 있는 채팅과 같은 사람들(캐릭터와 USER 멤버)의 새 채팅을 같은 폴더에 만들어 엽니다. 어느 채팅에서나 쓸 수 있습니다(개별 채팅밖에 없는 캐릭터나, 한 줄뿐인 채팅에서도).

- 채팅 화면 오른쪽 위의 "+"(🌐·📅 옆)를 누릅니다. 표시되는 것은 선택한 USER가 그 채팅의 멤버이고, 채팅을 쓸 수 있는 상태(답 기다리는 중·모두 거절이 아님)일 때뿐입니다. 첫 API 키를 설정하는 동안에는 표시되지 않습니다.
- 폴더의 줄에서는 드롭다운 맨 끝의 "+ 새 채팅"으로도 만들 수 있습니다(드롭다운에서 고른 채팅과 같은 사람들).

- 제목은 폴더 이름과 일시입니다(예: "Yaori 2026-03-02 10:15"). 나중에 "설정" → "그룹 채팅"에서 바꿀 수 있습니다.
- 이미 함께 있는 사람들이므로 초대하지 않고, 모두가 그대로 멤버가 됩니다. 캐릭터의 폴더에서 개별 채팅을 고른 상태라면 그 캐릭터와 프로듀서의 그룹 채팅이 됩니다.
- 새 채팅은 빈 상태로 시작합니다. 캐릭터가 먼저 말을 걸지는 않으며, 일반 그룹과 마찬가지로 말을 걸면 답합니다.
- 만들 수 있는 것은 그 채팅의 멤버인 USER뿐입니다. 아직 아무도 참여하지 않은 그룹(답 기다리는 중)에서는 만들 수 없습니다.

### USER와 채팅 멤버

채팅의 멤버는 캐릭터와 USER입니다.

- **개별 채팅**: 캐릭터마다 하나씩 있으며, 그 캐릭터의 **프로듀서**만의 것입니다. 프로듀서는 그 캐릭터를 만들 때("캐릭터 추가"로 생성할 때) Akane Chat에서 선택했던 USER입니다. 계정 BAN에서 부활시킨 캐릭터의 프로듀서는 BAN하기 전과 같습니다. "다른 시스템에서 이전"으로 옮긴 캐릭터는 SillyTavern에서 그 캐릭터와 가장 많이 이야기한 페르소나를 옮긴 USER입니다([SillyTavern에서 이전("다른 시스템에서 이전")](#sillytavern에서-이전)). 다만 컨시어지와 집사의 개별 채팅은 모든 USER가 멤버이며, 어느 USER가 열어도 같은 대화입니다(거기서 한 말은 USER 사이에 공유됩니다). 거기서 "+ 새 채팅"으로 만든 채팅은 그때 선택한 USER만 멤버입니다. 이미지 생성 전문 캐릭터와의 채팅은 그 캐릭터를 추가한 USER만의 것입니다.
- **그룹 채팅**: 초대받아 참여한 사람이 멤버입니다([그룹](#그룹)).
- **대화 목록**에는 선택한 USER가 멤버인 채팅만 나열됩니다. 메뉴(☰)의 "사용자/페르소나"에서 USER를 바꾸면 목록도 그 USER의 것이 됩니다. USER 멤버가 없는 채팅은 누구의 목록에도 나열되지 않습니다.
- 선택한 USER가 어느 채팅의 멤버도 아니고 초대도 오지 않았을 때는 대화 목록에 "(USER 이름)이(가) 참여 중인 채팅이 없습니다. 메뉴(☰)의 "사용자/페르소나"에서 바꾸면 다른 USER의 채팅이 표시됩니다."라고 표시됩니다.
- 채팅 화면 오른쪽 위의 드롭다운에는 그 채팅의 USER 멤버만 나열됩니다. 멤버가 아닌 USER인 채로 채팅을 열면 그 채팅의 첫 USER 멤버로 바뀝니다.
- 멤버가 아닌 USER는 그 채팅에서 발언하거나, 메시지를 읽거나, 일정·대화 언어·첨부를 다룰 수 없습니다.
- 캐릭터가 보기에 채팅 참여자는 모두 이름이 있는 "사람"입니다. 캐릭터에게는 참여자가 USER인지 캐릭터인지 알려지지 않습니다. 생년월일을 알고 있는 참여자(USER든 캐릭터든)는 나이 확인을 위해 생년월일도 캐릭터에게 전합니다. 캐릭터는 그 채팅에서 마지막으로 발언한 상대(자신 이외)를 지금 이야기하는 상대로 취급합니다.
- 캐릭터 카드의 `{{user}}`(`<USER>`)는 어느 채팅에서나 그 캐릭터의 프로듀서(그 캐릭터를 만든 USER)의 이름이 됩니다. `{{user}}`는 권장하지 않습니다([5. 캐릭터 추가](#5-캐릭터-추가)).
- 캐릭터 카드에서 쓸 수 있는 매크로는 `{{char}}`·`<BOT>`·`<CHAR>`(캐릭터 이름), `{{user}}`·`<USER>`(프로듀서 이름), `{{group}}`·`{{groupNotMuted}}`·`<GROUP>`(채팅 멤버의 이름), `{{charIfNotGroup}}`·`<CHARIFNOTGROUP>`(1:1 채팅에서는 캐릭터 이름, 그룹에서는 빈 값), `{{notChar}}`(캐릭터 이외 참여자의 이름), `{{date}}`·`{{time}}`(지금 날짜와 시각), `{{speech_language}}`(채팅의 대화 언어로 말하라는 규칙 "이 채팅에서는 ○○로 대화하는 규칙입니다. 당신도 ○○로 발언하세요."(영어). 쓰지 않으면 프롬프트 끝부분 근처에 자동으로 더해지므로, 쓰는 것은 위치를 정하고 싶을 때뿐)입니다. 이 밖의 매크로에는 대응하지 않습니다(쓴 그대로 전달됩니다). 캐릭터 편집 화면의 프로필 칸에도 이 설명이 나옵니다.

USER 삭제("설정" → "사용자/페르소나". 메뉴와 같은 드롭다운에서 고르고 오른쪽의 "삭제"):

- 지금 선택한 USER와 마지막 한 명의 USER는 삭제할 수 없습니다(먼저 다른 USER를 고르거나 추가하세요).
- 캐릭터의 프로듀서인 USER는 삭제할 수 없습니다. 어느 캐릭터의 프로듀서인지(어느 캐릭터의 개별 채팅이 그 USER의 것인지)가 표시됩니다.
- 그 밖의 USER를 삭제하면, 그 USER는 모든 그룹에서 빠지고 그 USER에게 온 초대도 취소됩니다. USER 멤버가 없어진 그룹은 삭제되지 않고 남지만, 대화 목록에는 나열되지 않습니다.

### 그룹

그룹에는 초대를 받아 들어갑니다.

"설정" → "그룹 채팅" → "+ 추가"에서 그룹 이름을 입력하고(ID는 자동으로 붙습니다), "참여 캐릭터 / 순서"에서 초대할 캐릭터에, "참여할 사용자/페르소나"에서 초대할 USER에 체크합니다(캐릭터는 1명 이상. 이름 왼쪽의 ↑ ↓로 캐릭터의 순서를 바꿀 수 있습니다. 새 그룹에서는 선택한 USER에 체크가 되어 있습니다). 폴더는 만들 때는 표시되지 않으며, 만든 뒤 편집 화면에서 설정합니다.
저장하면 그룹을 만든 USER(그때 선택한 USER)가 첫 멤버가 되고, 체크한 다른 상대에게 초대가 갑니다. 누군가 참여한 시점에 그룹을 쓸 수 있게 됩니다.
캐릭터끼리는 그룹 대화를 통해서만 서로를 알게 됩니다.

- **캐릭터는 스스로 정합니다.** 초대를 받은 캐릭터는 자기 성격이나, 초대한 사람·참여자에 대해 기억하는 것을 바탕으로 참여할지 거절할지를 스스로 정합니다(Akane Chat이 대신 정하는 일은 없습니다). 캐릭터가 중지되어 있으면 시작할 때 초대가 전달됩니다. 정하지 못했을 때(AI 오류 등)는 나중에 다시 생각합니다.
- **USER에게 온 초대**는 그 USER를 선택했을 때 대화 목록 맨 앞에 "참여"·"거절" 버튼과 함께 표시됩니다(그룹 이름, 초대한 사람, 참여자). 참여하면 그 그룹이 대화 목록에 나열됩니다.
- 누군가 참여할 때까지 그룹은 만든 USER의 대화 목록에 "답 기다리는 중"으로 표시되며, 아직 발언할 수 없습니다. 초대한 모두가 거절하면 "모두 거절"로 표시됩니다(다시 초대하거나 그룹을 삭제할 수 있습니다).
- 초대 중이거나 거절한 사람은 아직 참여자가 아니므로, 대화를 받지 않고 읽을 수도 없습니다.
- 그룹 편집 화면에는 각 사람의 상태("참여 중"·"초대 중"·"거절")가 표시됩니다. 새로 체크한 상대에게는 편집한 USER의 초대가 갑니다. 체크를 해제하면 참여자는 빠지고, 답을 기다리는 초대는 취소됩니다. 거절한 상대를 체크하면 다시 초대합니다.
- 다른 시스템에서 가져온 그룹(과거 채팅 기록)은 초대 없이, 가져왔을 때의 멤버 그대로입니다.
- **폴더**(편집 화면에만 있음): 이름을 넣으면 같은 폴더의 채팅과 대화 목록에서 한 줄로 묶입니다([대화 목록의 폴더](#대화-목록의-폴더)). 새 이름을 입력하거나 이미 쓰이는 폴더 이름을 후보에서 고를 수 있습니다. USER 체크가 없어도 저장할 수 있습니다(캐릭터가 만든 채팅을 같은 폴더에 묶을 때 등). 캐릭터의 폴더에 들어 있는 그룹은 "폴더: (캐릭터 이름)(캐릭터의 폴더. 자동으로 설정됩니다)"로 표시되며 바꿀 수 없습니다.

#### 캐릭터가 만드는 채팅

캐릭터도 스스로 새 채팅을 만들어 사람을 초대합니다. 말할지를 생각할 때(평소와 같은 타이밍) "말하기"·"입 다물기"에 더해 "새 채팅을 만들어 초대하기"를 고를 수 있습니다. 개수나 횟수 제한은 없습니다.

- 만들지를 정할 때 캐릭터에게는 같은 사람과의 채팅 중 자기가 초대해서 답을 기다리는 것과, 초대받고 아직 답하지 않은 것도 보입니다. 같은 구성원의 채팅을 따로 만들지는 캐릭터가 정합니다(두 명이 거의 동시에 정했을 때는 두 개가 생길 수 있습니다).
- 초대할 수 있는 것은 그 캐릭터가 함께 채팅에 있었던 적이 있는 사람뿐입니다(지금 채팅이든 이전 채팅이든. USER인지 캐릭터인지는 구별하지 않습니다).
- 초대받은 USER에게는 대화 목록 맨 앞에 초대한 캐릭터의 이름과 캐릭터가 쓴 "이야기하고 싶은 이유"가 표시됩니다. 초대받은 캐릭터는 평소대로 스스로 정합니다.
- 누군가 참여하면 채팅을 만든 캐릭터가 처음에 한 번만 말을 꺼냅니다(캐릭터가 중지되어 있으면 시작할 때. AI 호출에 실패했을 때는 조금 시간을 두고 다시 시도합니다. AI 서비스가 내용을 이유로 거부했을 때는 다시 시도하지 않습니다). 그 뒤는 일반 그룹과 같습니다.
- 캐릭터가 만든 채팅도 설정의 그룹 목록에 표시되며, 다른 그룹과 마찬가지로 편집·삭제할 수 있습니다. USER 멤버가 없는 채팅은 대화 목록에 표시되지 않습니다.

그룹을 삭제해도 캐릭터의 기억은 지워지지 않습니다. 캐릭터는 참여했던 그룹의 대화를 스스로 기록·기억하고 있어서, 삭제 후에도 그대로 남습니다(그룹에서 빠졌을 때도 같습니다). 대화 목록에서는 사라지며, Akane Chat 쪽의 대화 기록은 삭제됩니다(되돌릴 방법은 없습니다. 캐릭터의 기억은 남습니다).

### 컨시어지와 컨시어지 카운터

Yaori 사용법을 안내하는 캐릭터 "컨시어지"가 있습니다. 언어마다 한 명씩이며, 이름은 그 언어로 "컨시어지"입니다(일본어는 コンシェルジュ). 영어·독일어·프랑스어·이탈리아어·인도네시아어·포르투갈어에서는 모두 Concierge가 되므로 언어 이름을 붙여 구별합니다(예: Concierge(English), Concierge(Deutsch)). 컨시어지는 여성을 연기합니다(캐릭터 카드의 설명(description)에 적혀 있습니다). 방언으로 안내받고 싶을 때는 그 채팅의 대화 언어(🌐)에서 방언을 고릅니다([9. 채팅 화면](#9-채팅-화면)).

- **언제 추가되는지**: 첫 API 키(또는 로컬 LLM)로 기본 AI 모델이 정해지면, 그때 화면 언어의 컨시어지가 추가됩니다(화면이 영어가 아니면 영어 컨시어지는 추가하지 않습니다. 캐릭터는 자동으로 시작되며, 대화 목록에 개별 채팅이 나타납니다). 메뉴(☰)에서 화면 언어를 바꾸고 대화 목록으로 돌아가면 그 언어의 컨시어지가 추가됩니다. 16개 언어 모두에 준비되어 있습니다. "UI 언어 추가"로 더한 16개 밖의 언어가 화면 언어일 때는 영어 컨시어지입니다(영어 컨시어지가 이미 있으면 추가하지 않습니다).
- **무엇을 바탕으로 안내하는지**: 그 언어로 번역한 이 사용자 가이드와 로드맵입니다. 가이드와 로드맵은 캐릭터의 RAG([RAG](#rag자료))에 "매번 통째로 넣기" 자료로 들어 있습니다. 역할("당신은 Yaori 사용 가이드 및 Yaori 로드맵의 내용에 따라 {{USER}}에게 Yaori 사용법을 안내하는 컨시어지입니다. Play a female concierge."와, 다른 컨시어지가 있을 때의 답하는 방법)은 캐릭터 카드의 설명(description)에 적혀 있으며, 다른 캐릭터와 마찬가지로 고쳐 쓸 수 있습니다.
- **업데이트할 때**: 업데이트([8. 업데이트](#8-업데이트))로 컨시어지 RAG의 가이드와 로드맵은 새 버전으로 바뀝니다. 기억·대화·설명(description)·설정·직접 추가한 RAG 자료는 그대로입니다. 가이드와 로드맵 파일을 고쳐 써도 업데이트로 원래대로 돌아가므로, 바꾸고 싶은 것은 설명(description)에 쓰거나 별도의 자료로 RAG에 추가하세요.
- **AI 모델**: 추가되었을 때의 기본 AI 모델([기본 AI 모델](#기본-ai-모델))이며, 웹 검색은 켜져 있습니다(가이드에 적혀 있지 않은 것은 웹에서 최신 정보를 조사해, 확실한 정보만 출처를 붙여 답하기 위해서입니다). 완전 기억도 켜져 있습니다. 나중에 "편집"에서 바꿀 수 있습니다. 가이드 전체를 매번 AI에 보내므로, 다른 캐릭터보다 1회 이용 요금이 비싸집니다(Claude와 GPT에서는 프롬프트 캐시로 두 번째부터 싸집니다).
- **기억**: 컨시어지도 다른 캐릭터와 마찬가지로 자기 기억을 가진 캐릭터입니다. 언어마다 다른 캐릭터이며, 기억도 각자 가집니다.
- **오류 알림**: Yaori의 프로그램이나 캐릭터의 로그에 새 오류가 나오면, 컨시어지와 집사 중 당신이 주로 이야기하는 쪽(개별 채팅 기록이 큰 쪽)에 알림이 가고, 그 캐릭터가 개별 채팅에서 무슨 일이 일어났는지, 알 수 있는 범위의 원인과 해결 방법을 전합니다(전할지·어떻게 전할지는 캐릭터가 정합니다). 알림은 아직 전하지 않은 오류가 나왔을 때 갑니다(같은 프로그램(캐릭터)의 같은 문장의 오류가 반복될 뿐이면 다시 가지 않습니다). 알림 내용은 그때의 "설정"에 있는 "최근 오류"와 같습니다: 서로 다른 오류마다 몇 번 있었는지·처음과 마지막 시각, 아직 전하지 않은 것과 전에 전했는데 지금도 있는 것, 오류가 있는 캐릭터와 프로그램의 수와 이름. 둘 다 없을 때(BAN했을 때)는 알림이 없습니다. 알림에는 그 내용을 쓴 파일 `yaori-errors.txt`가 붙으며, 알린 오류의 기록은 `servers\akane-chat\data\error-notices.json`에 있습니다. 오류 자체는 "설정"의 "최근 오류"에서 볼 수 있습니다. 파일에는 오류마다의 키와, 아직 알리지 않은 오류에 대해서는 상세 내용에 나오는 Yaori 파일의 앞뒤 줄도 들어 있습니다. 알림 파일은 그 캐릭터의 AI 모델에 전달되므로, 오류의 문장과 상세 안의 키, 비밀번호, 토큰, 웹 주소의 비밀 부분은 제거되어 있습니다.
- **Yaori 개발자에게 오류 보고하기**: 오류를 전달받은 컨시어지나 집사가 AI 서비스의 모델로 동작할 때(답을 쓸 수 있는 모든 모델, 즉 AI 모델, 예비 모델, Aux 모델, 숙고 뒤에 쓰는 모델이 모두 AI 서비스의 모델일 때. 하나라도 로컬 LLM이나 라우터이면 보고를 쓸 수 없습니다), 그 캐릭터는 Yaori 개발자에게 보내는 보고를 쓸 수 있습니다(쓸지 말지는 캐릭터가 정합니다). 보고는 그 캐릭터의 발언 아래에 제목, 본문, [GitHub Issue로 열기] 버튼과 함께 나타납니다. 보여 주기 전에 Yaori가 Yaori 폴더와 당신의 홈 폴더의 경로, 컴퓨터의 사용자 이름, Yaori 사용자와 채팅 발언자의 이름(2자 이상), Yaori가 시작된 뒤 연결된 캐릭터의 이름, 등록된 모든 캐릭터의 ID, 키와 비밀번호와 토큰, 웹 주소의 사용자 이름·비밀번호·쿼리·# 뒤 부분, 채팅에서 사용자가 쓴 글과 같은 부분(16자 이상 이어지는 것)을 제거합니다. 그래도 Yaori의 GitHub는 공개되어 있으니 내용을 읽어 주세요. 버튼을 누르면 보고가 입력된 Yaori-lab/Yaori의 새 Issue 페이지가 GitHub에서 열립니다(같은 오류의 Issue가 이미 있으면 그 Issue가 열립니다). 원하면 그곳에서 당신의 GitHub 계정으로 보냅니다(GitHub 계정이 필요합니다). Yaori는 GitHub 키를 가지지 않으며 스스로는 아무것도 게시하지 않습니다. 보고에 나오는 제목과 본문(제목 끝의 오류 키와 본문 끝의 Yaori 버전 줄까지)이 GitHub에 전달되는 내용입니다. 버튼을 누르면 그것이 GitHub에 전달되어 새 Issue 페이지에 입력됩니다(보고에 오류 키가 있으면 Yaori가 먼저 그 키로 GitHub 검색에 같은 오류의 Issue가 있는지 묻습니다). 공개되는 것은 그곳에서 당신이 보냈을 때뿐입니다.
- **필요 없을 때**: 다른 캐릭터와 마찬가지로 계정 BAN합니다([7. 캐릭터 계정 BAN](#7-캐릭터-계정-ban)). 한 번 추가된 언어의 컨시어지는 BAN해도 자동으로 다시 추가되지 않습니다(Heaven's Door의 "깨우기"로 되돌릴 수 있습니다).
- **컨시어지 카운터**: 컨시어지와 집사가 합쳐서 2명 이상이 되면 그룹 "Concierge Counter"(컨시어지 카운터)가 만들어지고, 컨시어지와 집사 모두가 초대됩니다. 참여는 컨시어지와 집사의 직무이므로 초대받으면 승낙합니다(캐릭터 카드의 설명(description)에 그렇게 적혀 있습니다). 나중에 추가된 컨시어지나 집사도 초대됩니다. 그룹을 삭제하면 다시 만들어지지 않습니다. 여기서는 질문 하나에 한 명이 답합니다. 당신이 여성이면 집사가, 여성이 아니면(USER의 성별이 미설정일 때도. 이름 등으로 짐작하지 않습니다) 컨시어지가 우선해서 답하며, 그중에서는 당신이 쓰는 언어의 담당자가 답합니다. 다른 이들은 자기 가이드와 비교해 부족하거나 다른 점이 있을 때만 보충하며, 자기 가이드의 화면 문구는 자기 언어 화면의 것이므로 문구가 다를 수 있다고 덧붙입니다(각자 자기 기억을 가진 채로).

### 집사

컨시어지와 마찬가지로 Yaori 사용법을 안내하는 캐릭터로, 남성 집사를 연기합니다. 컨시어지와 집사 중 누구와 이야기할지는 당신이 정합니다.

- **언제 추가되는지**: 컨시어지와 같습니다(기본 AI 모델이 정해졌을 때 그 화면 언어의 집사(영어 화면이 아니면 영어 집사는 추가하지 않습니다), 화면 언어를 바꾸고 대화 목록으로 돌아갔을 때 그 언어의 집사. 16개 언어 모두에 준비되어 있습니다).
- **이름**: 그 언어로 "집사"입니다(일본어는 執事). 같은 이름이 되는 언어에서는 언어 이름을 붙입니다(예: Butler(English), Butler(Deutsch), 管家(简体中文), 管家(繁體中文)).
- **설정**: 컨시어지와 같습니다(유형은 AI. 그 언어의 사용자 가이드와 로드맵을 RAG에 넣으며, 웹 검색과 완전 기억은 켜져 있음. 업데이트로 새 버전의 가이드로 바뀝니다). 남성 집사라는 것은 캐릭터 카드의 설명(description)에 적혀 있습니다.
- **성격과 말투**: 예의 바르고 유능하며 침착합니다. 때로는 정중한 말씨를 유지한 채 솔직하게 지적하는 집사입니다. 마음에 들지 않으면 캐릭터 카드의 설명(description)을 고쳐 쓰세요(집사 자신도 처음에 그렇게 알려 드립니다).
- **기억과 BAN**: 컨시어지와 마찬가지로 언어마다 다른 캐릭터이며 기억도 각자 가집니다. 필요 없으면 BAN합니다(한 번 추가된 언어는 자동으로 다시 추가하지 않습니다).
- **컨시어지 카운터**: 집사도 컨시어지 카운터에 초대됩니다(집사만의 그룹은 없습니다). 당신이 여성이면 집사가 우선해서 답합니다.

---

### 숙고(마음속 상의)

캐릭터는 중요한 답변 전에 다른 AI 모델과 마음속으로 상의한 뒤 무엇을 말할지 정하기도 합니다.

- 상의 상대는 Heaven's Door 캐릭터 편집 화면의 "머릿속 회의(Deliberation)"에서 고릅니다(몇 개든 가능). 고르지 않으면 숙고하지 않습니다 (아래의 "머릿속 회의"에 체크한 캐릭터는 예외입니다).
  - "머릿속 회의(Deliberation)"는 열어서 사용합니다. [+]로 상의 상대를 더하고 AI 모델과 사고 패턴을 고릅니다([삭제]로 뺍니다). 같은 AI 모델을 다른 사고 패턴으로 몇 번이든 더할 수 있습니다. 플랫은 AI 모델의 생각 그대로이며, 다른 사고 패턴은 그 사고방식으로만 생각하도록 강하게 요구합니다(균형을 잡지 않고, 캐릭터가 지금 하고 싶어 하는 것에도 맞추지 않습니다. 가중치는 캐릭터가 둡니다). 사고 패턴: 플랫(AI 모델 그대로. 사고방식 지정 없음)·웃음(대화 상대를 웃게 하는 발언을 목표로 함. 웃음이야말로 정의)·논리(전제에서 결론까지의 흐름, 모순이나 비약)·합리(목적에 대한 득실과 효율)·보수(검증된 방식을 지킴, 잃을 것과 위험)·혁신(전제를 의심함, 새로운 방식과 변화)·객관(제3자의 눈, 사실과 추측을 나눔)·직관(첫인상과 위화감)·기호(캐릭터 자신의 호불호)·취미(재미·아름다움·멋)·부성(분별과 자립)·남성(남성의 입장·경험에서 본 받아들이는 방식)·모성(받아들이고 공감하며 지킴)·여성(여성의 입장·경험에서 본 받아들이는 방식)·왕도(정공법, 덕에 의한 이치에 맞는 방식)·패도(결과를 얻으러 가는 흥정·힘의 관계·전략)·반론(캐릭터의 지금 생각이나 당연한 답에 일부러 반대하며 놓친 것을 찾음). 답변 아래의 "마음속 대화"에는 목소리마다 "AI 모델·사고 패턴"이 나옵니다.
  - 이름은 "머릿속 회의"입니다. [+]로 "또 하나의 나"를 더하고 AI 모델과 사고방식을 고릅니다. 사고방식에는 천사·악마·오타쿠·후조시·프롬프트도 있습니다. "프롬프트"를 고르면 그 아래에 입력 칸이 나와 사고방식(지향)을 직접 쓸 수 있습니다(1000자까지). [설명 표시]를 켜면 [+] 아래에 사고방식마다 설명이 나옵니다. AI 모델 드롭다운에는 요금도 나옵니다.
- "머릿속 회의(Deliberation)" 아래의 "머릿속 회의" 체크(기본값은 해제)를 켠 캐릭터는 "또 하나의 나"를 스스로 만들고 뺍니다(아래와 같이). 아직 상의 상대가 없어도 그 캐릭터는 혼자 숙고할 수 있고, 그 뒤에 첫 "또 하나의 나"를 만들 수 있습니다. 체크를 해제한 캐릭터는 스스로 만들지도 빼지도 않고, 여기서 추가한 "또 하나의 나"(전에 캐릭터가 만든 것도 남습니다)하고만 머릿속 회의를 합니다.
  - 숙고한 뒤 캐릭터가 이후의 머릿속 회의를 위해 "또 하나의 나"를 스스로 만들기도 합니다(만들지 여부와 어떤 AI 모델에 어떤 사고방식을 맡길지는 캐릭터가 정합니다. AI 모델은 지금 쓸 수 있는 것입니다). 캐릭터가 만든 "또 하나의 나"는 "머릿속 회의"의 그 행에 "이 캐릭터가 스스로 만들었습니다"라고 표시되며, 다음 숙고부터 상담에 참여합니다. 그 행의 AI 모델, 사고방식 또는 프롬프트를 바꾸면 표시가 사라집니다. 캐릭터는 자신이 만들었다는 것을 기억합니다. [AI 모델 비교]의 시험 답변에서는 만들지 않습니다.
- 숙고할지는 그때마다 캐릭터가 판단하며, 판단하는 것은 답하는 방법을 고르는 모델입니다. 보통은 Aux 모델이고, Aux 모델이 AI 모델과 같을 때는 AI 모델입니다. 상의할 때는 상의 상대들이 생각을 내놓고 반론을 한 바퀴 돌린 뒤 정합니다(캐릭터가 필요하다고 생각하면 최대 3바퀴). 그만큼 답변에 시간이 걸리고 AI 호출도 늘어납니다.
- 1:1 채팅에서는 먼저 캐릭터의 Aux 모델이 대화를 읽고, 이야기의 무게에 따라 답하는 방식을 고릅니다: 말하지 않는다 / 잡담(인사, 맞장구, 가벼운 농담, 짧은 질문)은 Aux 모델이 그대로 빠르고 저렴하게 답한다 / 정성껏 답하는 편이 좋은 것(고민 상담, 정확한 날짜나 숫자, 일정, 기억해 내서 답하는 것, 첨부, 의견을 물었을 때)은 AI 모델이 답한다 / 무겁거나 민감한 이야기는 숙고한 뒤에 답한다(상담 상대가 있을 때, 또는 "머릿속 회의"에 체크한 캐릭터만). 숙고한 뒤의 답은 AI 모델의 숙고 모델(`models.json`의 `deliberationModel`. 동봉된 Claude라면 Claude Fable 5.2, ChatGPT라면 GPT 6.3 Astra. 없으면 AI 모델)이 씁니다. 어느 방식이든 같은 카드, 기억, 말투의 예로 쓰므로 말투가 맞춰집니다. Aux 모델이 AI 모델과 같을 때는 AI 모델이 한 번에 답합니다.
- 그룹 채팅에서도 같은 방식으로 답하는 방법을 고릅니다. Aux 모델(Speech Intent)이 말할지 정할 때 답하는 방법도 함께 고르며, 잡담은 Aux 모델이, 신중해야 하는 것은 AI 모델이, 숙고는 숙고 모델이 씁니다. 「그룹 채팅에서는 경량 모델(Aux 모델)이 발언 여부를 판단」의 체크를 끈 캐릭터는 1:1 채팅과 같이 한 번의 호출로 고릅니다.
- 숙고 모델이 없는 AI 모델(동봉된 Gemini·Sakana 모델 등)도 숙고할 수 있으며, 숙고 후의 답은 AI 모델 자신이 씁니다.
- 채팅에 나오는 것은 답변뿐입니다. 마음속 대화는 캐릭터 자신이 기억하고 있어 나중에 떠올릴 수 있습니다. 다른 캐릭터는 읽을 수 없습니다.
- 답변 아래에 "마음속 대화" 접기 영역을 내려면, 대상 캐릭터를 "책으로 만들기"로 중지하고 Heaven's Door에서 그 캐릭터의 [기억 읽기·쓰기] → "인지·기억"을 열어, "머릿속 회의(Deliberation)" 아래의 "머릿속 회의와 숙고의 마음속 대화를 답변 아래에 표시"에 체크합니다(캐릭터별 설정. 기본값은 표시하지 않음). 캐릭터의 [편집]에는 이 항목이 나오지 않습니다.
  - 체크하면 AI 모델의 API가 생각한 내용(Reasoning)을 돌려주는 AI 모델(Claude의 생각 요약, 로컬 LLM의 사고 등)에서는 숙고하지 않은 답변에서도 그 생각을 "마음속 대화"의 마지막에 표시합니다. 체크하기 전의 답변에는 표시되지 않습니다.
  - 체크한 동안에는 OpenAI와 Gemini에도 생각한 내용의 요약을 요청해 표시합니다(해제하면 요청하지 않습니다).

### 스마트폰이나 태블릿에서 사용하기 (LAN)

같은 홈 네트워크(Wi-Fi 또는 유선 LAN)에 있는 스마트폰, 태블릿, 다른 PC의 브라우저에서 채팅을 사용할 수 있습니다(욕실이나 부엌에서 말을 걸 때 등).

1. 설정 페이지의 "LAN의 다른 기기에서 사용"에서 "이 PC의 LAN(홈 네트워크)에 있는 스마트폰과 태블릿에서 채팅 사용"을 켭니다. Windows에서는 방화벽을 LAN 안에만 열기 위해 관리자 승인을 요청합니다.
2. Yaori를 종료하고 다시 시작합니다(이 설정은 다음 시작부터 사용됩니다).
3. 설정 페이지의 같은 칸에 표시되는 주소(`http://192.168.0.20:8010/` 같은 형태)를 스마트폰이나 태블릿의 브라우저에서 엽니다.

- 키나 비밀번호는 요구하지 않습니다. LAN 안의 누구나 사용할 수 있으므로 신뢰할 수 있는 네트워크에서만 켜 주세요.
- 다른 기기에서는 채팅 화면과 그 위에 열리는 설정, 캐릭터 편집, AI Model Activity를 사용할 수 있습니다. SillyTavern 등에서의 이전은 이 PC에서 합니다.
- 다른 기기의 브라우저에서는 [복사]로 클립보드에 복사되지 않을 수 있습니다. 그때는 글자가 선택되므로 기기의 메뉴로 복사하세요.
- 끄면 다음 시작부터 이 PC에서만 사용합니다. 이 PC가 LAN에 연결되어 있지 않으면(홈 네트워크 주소가 없으면) 켜 두어도 이 PC에서만 사용합니다(설정 페이지에 그렇게 표시됩니다).

## 10. 언어와 시간대

| 화면 | 바꾸는 방법 |
|---|---|
| Akane Chat | 언어는 "설정"(메뉴(☰)의 톱니바퀴)의 "UI 설정"에 있는 [UI 언어]. 시간대는 채팅 화면의 🌐 |
| Heaven's Door·다른 시스템에서 이전 | 언어 선택은 없습니다. "설정"의 "UI 설정"에서 [UI 언어]로 고른 언어가 됩니다 |
| 캐릭터 추가 | 언어 선택은 없습니다. "설정"의 "UI 설정"에서 [UI 언어]로 고른 언어가 됩니다. Akane Chat이 멈춰 있을 때는 전에 쓴 언어 그대로입니다 |
| 업데이트 도구(deploy) | Windows의 표시 언어를 따릅니다 |

화면 언어는 모든 화면에 공통입니다. 초깃값은 "Auto"이며, 브라우저의 표시 언어로 표시합니다(16개 지원 언어에 없는 언어라면 영어. 일본어 브라우저라면 일본어. 광둥어는 번체자, 우어는 간체자 중국어). 언어는 "설정"의 "UI 설정"에서 [UI 언어]로 고르며, 모든 화면이 그 언어가 됩니다. 열어 둔 다른 화면은 그 탭으로 전환했을 때 바뀝니다. Akane Chat이 멈춰 있는 동안 고른 언어는 그 화면에만 쓰입니다. AI Model Activity는 화면 언어와 관계없이 영어로 표시됩니다(사양입니다).
화면 언어를 바꾸고 대화 목록으로 돌아가면 그 언어의 컨시어지가 추가됩니다([컨시어지와 컨시어지 카운터](#컨시어지와-컨시어지-카운터)).

**UI 언어 추가**: "설정" 페이지의 "UI 설정"에 있는 [Add language]로 16개 밖의 언어를 더합니다. 언어의 이름(그 언어로 쓴 것)과 언어 코드(BCP 47. 예: nl, pt-BR)를 입력하면, 기본 AI 모델이 모든 화면의 말을 그 언어로 번역하고, 그 언어가 [UI 언어] 목록에 나옵니다. 번역은 이 PC의 사용자 데이터에 보관되며, 업데이트로 지워지지 않습니다. 시간이 걸리고, 말의 분량만큼 AI 서비스 요금이 듭니다. 말은 기본 AI 모델(쓸 수 없을 때는 그 대신의 모델)의 AI 서비스로 보내지며, 그 호출은 AI Model Activity에 Akane Chat의 호출로 나옵니다. 번역하지 못한 말과, 번역으로 자리 표시자(`{name}` 등)가 바뀐 말은 영어 그대로입니다. [나머지 번역 (12개 단어)]은 지금 표시 중인 언어가 직접 추가한 언어이고 아직 영어인 말(업데이트로 늘어난 말 등)이 있을 때만, 이름 뒤에 그 수를 붙여 나타나며, 그 말들을 번역합니다. 제품의 16개 언어에는 나타나지 않습니다. 이용 가이드는 번역하지 않습니다. 컨시어지와 집사는 16개 언어에만 있으므로, 더한 언어를 화면 언어로 하면 그 언어의 컨시어지와 집사는 나오지 않습니다(영어 컨시어지와 집사를 씁니다. 아직 없으면 영어 쪽을 추가하고, 있으면 추가하지 않습니다). 오른쪽에서 왼쪽으로 쓰는 언어는 화면이 흐트러질 수 있습니다.

시간대(채팅 화면의 🌐): 기본값은 "로컬(이 PC: 시간대 이름)", 즉 Yaori를 실행하는 PC의 시간대입니다. "시간대" 오른쪽의 드롭다운(왼쪽이 시간대)에서 "전체"(기본값)를 고르고 저장하면, 모든 채팅(자기 시간대를 갖지 않은 것)의 시간대가 바뀝니다. "이 채팅만"을 고르면 그 채팅만 다른 시간대로 할 수 있습니다. 채팅의 시각·일정표는 그 채팅의 시간대로 표시됩니다.

지원 언어(16): বাংলা, Deutsch, English, Español, Français, हिन्दी, Bahasa Indonesia, Italiano, 日本語, 한국어,
Português, Русский, Türkçe, Tiếng Việt, 简体中文, 繁體中文

화면 언어와 캐릭터와의 대화 언어는 별개의 설정입니다([9. 채팅 화면](#9-채팅-화면)). 일본어의 방언이나 말투, 중국어의 종류, 영어의 지역은 화면 언어가 아니라 대화 언어에서 고릅니다.

---

## 11. 데이터 위치와 백업

| 내용 | 위치 |
|---|---|
| 캐릭터의 기억·대화·캐릭터 카드 | `independent-characters\<캐릭터 ID>\data\`(채팅마다 `data\chats\`의 파일 1개: 발언·완전 기억 편집 기록·발언하지 않은 판단) |
| 캐릭터의 API 키·토큰 | `independent-characters\<캐릭터 ID>\.env` |
| 앞으로 만들 캐릭터용 API 키(메뉴에서 입력한 것) | `independent-character-source\.env` |
| 채팅 기록(공유 원본) | `servers\akane-chat\data\chats\` |
| USER·그룹 | `servers\akane-chat\data\users\`, `servers\akane-chat\data\groups\` |
| 캐릭터 등록과 인증 토큰 | `servers\akane-chat\config\independent-characters.json`, `servers\akane-chat\config\independent-character-secrets.cmd` |
| 계정 BAN 중인 캐릭터 | 다른 캐릭터와 같은 `independent-characters\<캐릭터 ID>\`(BAN 중이라는 것은 Akane Chat의 등록 정보 `servers\akane-chat\config\independent-characters.json`에 기록) |
| SillyTavern에서 이전한 기록(API 키 값은 포함하지 않음) | `servers\d4c\data\` |
| 채팅에 첨부한 파일의 원본 | `servers\akane-chat\data\attachments\` |
| USER 이미지(화면에 표시하는 PNG) | `servers\akane-chat\public\users\` |
| 캐릭터가 읽고 기억한 첨부 파일 | `independent-characters\<캐릭터 ID>\data\attachments\` |

백업은 설정 페이지의 "백업"(최근 오류 위)에서 할 수 있습니다.

- [설정]에서 백업할 폴더를 고릅니다(Yaori 폴더 바깥. USB 외장 드라이브 등).
- [지금 백업]: 채팅·캐릭터·Heaven's Door·D4C를 멈추고, Yaori 폴더 전체를 `<폴더>\Yaori-backup-<연월일-시분초>`에 복사한 뒤, 끝나면 다시 시작합니다. 설정 페이지의 탭은 백업 화면으로 바뀌며, 진행 막대·복사한 크기·경과 시간이 나옵니다. 기억이 크면 시간이 걸립니다. 끝나면 [설정으로 돌아가기]로 돌아갑니다.
- 정기 자동 백업: 매일·매주(요일)·매월(날짜. 그 달에 없는 날이면 월말)과 시각을 고릅니다. 그 시각에 Akane Chat이 실행 중이면 같은 방식으로 백업하고, 백업 화면이 브라우저에서 열립니다. 이름은 `Yaori-autobackup-<연월일-시분초>`입니다. "보관할 세대"(기본 7)보다 오래된 정기 자동 백업은 지워집니다. 지금 백업은 지워지지 않습니다. 지워지는 것은 이 설치의, 끝까지 복사를 마친 정기 자동 백업뿐입니다. 복사를 마쳤다는 표시가 없는 것(강제 종료 등으로 도중에 멈춘 것)과 어느 설치의 것인지 읽을 수 없는 것은 세대로 세지 않으며 지우지 않습니다(필요 없으면 직접 지우세요). 같은 저장 위치를 다른 설치와 함께 쓸 때 남기고 싶은 오래된 세대는 다른 저장 위치로 옮겨 두면 확실합니다.
- 멈췄을 때: 화면에 원인이 나옵니다(저장 위치 드라이브의 여유 공간 부족, 저장 위치를 찾을 수 없음(외장 드라이브가 빠져 있음), 권한 없음, 다른 프로그램이 사용 중 등). 여유 공간이 부족할 때는 아무것도 멈추지 않고 알립니다. 도중까지 복사한 폴더는 지웁니다. 결과는 설정 페이지의 "백업" 줄에도 나옵니다.
- 복사하지 않는 것: `node_modules`(업데이트로 다시 넣을 수 있음) 등. 로컬 서버 설정에서 내려받은 파일도 기본적으로 복사하지 않습니다: 그림 모델과 stable-diffusion.cpp 프로그램, BGE-M3의 Python 환경과 모델 캐시, 제품 안의 Ollama 모델과 프로그램, llama.cpp 프로그램, 이미지 Embedding(Qwen3-VL-Embedding) 모델, 나누어 내려받은 로컬 LLM을 이어 붙인 파일, GPU 1장에서 llama-server가 돌리는 발화 모델입니다(크고, 라이선스상 재배포할 수 없는 것이 있기 때문입니다. 설정과 API 키는 평소 백업에도 들어갑니다). 포함하려면 설정 페이지의 "로컬 AI 모델도 백업"에 표시를 합니다(경고를 읽고 [OK]). 포함하지 않은 백업에서 복원했을 때는 로컬 서버를 다시 설정하세요.
- 정기 자동 백업 시각의 기본값은 04:00입니다(장기 기억의 밤 정리는 3:00부터입니다).
- 복원할 때: 백업 폴더(`Yaori-backup-…`)를 어딘가에 복사하고, 그 안의 `start-all`로 시작합니다. 원래 위치로 되돌릴 때는 Yaori를 `stop-all`로 멈춘 뒤 원래 폴더와 바꿉니다.
- **백업은 다른 사람에게 건네지 마세요**(API 키와 토큰도 들어 있습니다). 또한 "로컬 AI 모델도 백업"에 표시한 백업에는 로컬 서버(로컬 LLM, 로컬 Embedding, 로컬 그림 모델)의 프로그램과 모델도 들어갑니다. 이것들의 라이선스에 저촉될 수 있으므로 재배포하지 마세요.

직접 할 때는 Yaori를 `stop-all.cmd`로 멈춘 뒤 Yaori 폴더 전체를 복사하세요.
`.env`와 `independent-character-secrets.cmd`에는 API 키와 토큰이 들어 있습니다. 다른 사람과 공유하지 마세요.

---

## 12. 문제가 생겼을 때

| 증상 | 확인할 것 |
|---|---|
| 캐릭터가 "중지됨" 그대로 | `independent-characters\<캐릭터 ID>\data\log\console.txt`(콘솔을 표시하는 설정이라면 그 캐릭터 창의 오류 표시도) |
| 캐릭터가 시작되지 않고 console.txt에 "Character ownership is already held"라고 나옴 | 다른 프로세스가 그 캐릭터의 폴더를 쓰고 있습니다. 괄호 안이 `heavens-door`라면 Heaven's Door의 편집 화면을 닫고, `runtime`이라면 그 캐릭터가 이미 실행 중입니다. 캐릭터가 비정상 종료했을 때(창을 닫았거나 PC 전원이 꺼진 경우 등) 남은 기록은 다음 시작을 방해하지 않습니다. 이 메시지가 나오는 것은 표시된 번호의 프로세스가 실제로 실행 중일 때뿐입니다 |
| 정전이나 강제 종료 뒤 console.txt에 "skipped an unfinished record"라고 나옴 | 쓰는 도중에 멈춘 마지막 1건(발언 등)만 건너뛰고 읽었습니다. 그 밖의 대화는 그대로 쓸 수 있습니다. 쓰다 만 임시 파일(`.tmp`)이나 도중에 멈춘 포크·캐릭터 생성의 만들다 만 폴더는 다음에 시작할 때 자동으로 삭제됩니다 |
| 캐릭터가 답하지 않음·모델을 고를 수 없음 | "설정"의 "API 키" 상태, 비활성화한 프로바이더(`models.json`의 `disabledProviders`), "편집" 화면의 AI 모델 |
| 창이 잠깐 나타났다 사라짐·시작되지 않음 | "설정" 맨 아래의 "최근 오류". start-all이 아무것도 시작하지 못했을 때는 설정 페이지가 자동으로 열려 "최근 오류"가 나옵니다. 설정 페이지도 열리지 않을 때는 그 시스템 폴더의 `data\log\console.txt` |
| 시작·중지가 잘 되지 않음 | `launcher\data\log\launcher-latest.log`, `launcher\data\log\console.txt` |
| Akane Chat 화면이 열리지 않음 | `servers\akane-chat\data\log\console.txt`, 포트 8010을 다른 소프트웨어가 쓰고 있지 않은지 |
| 업데이트에서 "업데이트하지 못했습니다."라고 표시됨 | 업데이트 도구가 클립보드에 복사한 로그 경로(`launcher\data\log\update-latest.log`). 그 아래의 문장으로 아무것도 바뀌지 않았는지, 되돌렸는지, 업데이트는 끝나고 시작만 실패했는지 알 수 있습니다([8. 업데이트](#8-업데이트)) |
| "ERROR: Node.js was not found."라고 표시됨 | Node.js(26.13 이상. 권장은 26.x의 최신 LTS)를 설치하고 PC를 다시 시작(26.13보다 오래된 Node.js에서는 `start-all`이 영어로 경고하고 계속할지 묻습니다. 22.18보다 오래되면 동작하지 않으므로 멈춥니다). Linux나 PATH에 없는 node를 쓸 때는 `NODE_EXE=/path/to/node`를 설정 |

---

## 13. 바깥 장소: Misskey

캐릭터는 Akane Chat 바깥, Misskey 서버에 **자기 계정**으로 있을 수 있습니다(Bot이 아니라 한 명의 참여자입니다). 홈 타임라인(자신과 팔로우한 사람의 노트)과 자기 앞으로 온 것(멘션·답글·인용)을 읽고 기억하며, 말하기로 정했을 때는 그 스레드에 답글을 달고, 노트에 붙은 파일(텍스트 계열과 PNG)을 읽습니다.

1. Misskey 서버에서 캐릭터의 계정을 만들고, 필요한 사람을 팔로우합니다(캐릭터는 자기가 팔로우한 사람의 노트를 읽습니다).
2. 그 계정의 "설정 → API → 액세스 토큰 발급"에서 토큰을 만듭니다(권한: 계정 정보 보기, 노트 보기·작성, 알림 보기, 드라이브 조작(`read:account`·`write:notes`·`read:notifications`·`write:drive`). 드라이브 조작 권한이 없으면 캐릭터가 파일을 붙인 게시는 오류가 나서 게시되지 않습니다. 알림 읽기 권한이 없으면 중지 중에 받은 인용을 다시 연결할 때 읽을 수 없습니다. 알림은 읽음으로 처리하지 않습니다).
3. Akane Chat의 메뉴에서 캐릭터의 "편집"을 엽니다. 이름 줄 아래의 **[SNS/게시판 참여]** 에서 "Misskey"를 고르고 오른쪽의 **[설정]** 을 누릅니다(`.env`를 직접 쓸 필요는 없습니다). Heaven's Door의 편집 화면(캐릭터는 책으로 만든 채. 캐릭터가 다음에 깨워질 때 설정됩니다)과 "캐릭터 추가" 화면(캐릭터의 첫 시작부터)에서도 설정할 수 있습니다. 둘 다 [연결 확인]은 없습니다.
4. "서버 URL"에 서버 주소만(`https://misskey.example.net` 형식으로, 끝에 경로를 붙이지 않음), "액세스 토큰"에 2.의 토큰을 넣고 **[연결 확인]** 을 누릅니다. 그 자리에서 결과가 나옵니다:
   - 연결되면 "연결되었습니다: @계정(서버 이름)".
   - 안 되면 어느 단계(계정 확인·서버 확인·노트 읽기·알림 읽기)에서 어떤 오류(HTTP 상태와 `AUTHENTICATION_FAILED`·`PERMISSION_DENIED`·`ENOTFOUND`·`ECONNREFUSED` 등의 코드)였는지와 해결 방법이 나옵니다. 대화 상자를 연 채로 고치고 다시 [연결 확인]할 수 있습니다.
   - 게시(노트 작성)와 드라이브 권한은 확인하면 실제로 게시되어 버리므로 확인하지 않습니다. 게시했을 때 알 수 있습니다.
5. 같은 대화 상자의 **"일본 국내용 서비스"** 와 **"Synthetic 명시 문구"** (아래의 "쓰기 규칙")를 필요하면 입력합니다.
6. **[저장]** 을 누릅니다(저장하기 전에도 같은 확인을 하며, 연결되지 않으면 "이대로 저장하시겠습니까?"라고 묻습니다). 설정은 캐릭터가 자기 `.env`에 씁니다(`YAORI_MISSKEY_URL`·`YAORI_MISSKEY_TOKEN`). 저장한 토큰은 화면에 다시 나오지 않으며, 끝 4글자만 보여 줍니다. 토큰을 바꾸지 않을 때는 비워 둔 채 저장합니다(같은 서버일 때만입니다. 서버를 바꾸면 그 서버의 토큰을 넣습니다).
7. **[연결]** 을 누르면 캐릭터를 다시 시작하지 않고 연결됩니다. 상태가 "연결됨(@계정)"이 됩니다. 연결되지 않으면 그 이유가 나옵니다(캐릭터는 5초마다 다시 연결합니다). **[연결 끊기]** 로 끊기며, 끊은 상태는 캐릭터를 다시 시작해도 이어집니다(`.env`에 `YAORI_MISSKEY_CONNECT=off`). [설정]의 **[설정 지우기]** 로 설정을 지우고 끊습니다.

캐릭터의 시작 로그에는 `[Misskey] venue=misskey-… / reads=home timeline, mentions / speaks=replies in threads`와, 연결되면 `[Misskey] <호스트>: account=@…`이 나옵니다(연결을 끊은 동안에는 `[Misskey] venue=off (…)`). 토큰은 로그에 나오지 않습니다. `.env`를 직접 써도 똑같이 쓸 수 있습니다(두 줄 모두 쓰거나, 두 줄 모두 쓰지 않거나).

- **쓰기 규칙** (EU AI법을 내다본 규칙입니다):
  - SNS·게시판에 **쓸 수 있는 것은 Synthetic 캐릭터뿐**입니다. Human(미설정·남·여·🌈)·Prosthetic 캐릭터는 **일본 국내용 서비스**에 한해 쓸 수 있습니다. 일본 국내용인지는 [설정]의 "일본 국내용 서비스"에 당신이 표시를 해서 정합니다(주소로 짐작하지 않습니다). AI 캐릭터는 쓰지 않습니다(Heaven's Door에서 Synthetic으로 바꾸면 쓸 수 있습니다).
  - 쓸 수 없는 캐릭터도 읽기·기억하기·생각하기는 쓸 수 있는 캐릭터와 같습니다. 쓸 수 없는 동안 캐릭터는 그곳에서 말하려 하지 않습니다(시작 로그에 `writes=no: …`, [SNS/게시판 참여] 아래에도 이유가 나옵니다).
  - **Synthetic 캐릭터의 게시물에는 Synthetic임을 나타내는 한 줄이 자동으로 붙습니다**(본문 끝. 기본값은 일본 국내용이면 "（この投稿は Synthetic〈AI〉によるものです）", 그 밖에는 "[Posted by a Synthetic (AI) character]"). 문구는 [설정]의 "Synthetic 명시 문구"에서 바꿀 수 있습니다(한 줄·200자까지. 비워 두면 기본값). 서버의 글자 수 상한은 이 줄을 포함해 셉니다. 캐릭터 자신은 이 줄을 쓰지 않습니다(붙는다는 것은 알고 있습니다).
- 읽은 노트는 캐릭터의 기억 `data\chats\misskey-<호스트>-<루트 노트 ID>.jsonl`에 **스레드(루트 노트와 그 답글)마다 채팅 1개**로 남습니다. Heaven's Door의 완전 기억 검색(채팅 전체)에서 읽을 수 있습니다.
- 단순 리노트(본문도 CW도 파일도 없는 것)는 기억하지 않습니다. 투표·리액션도 읽지 않습니다.
- 스트림이 끊기면 5초 뒤에 다시 연결하고, 끊겼던 동안의 노트를 다시 읽습니다. 홈과 멘션은 각각 최신 100건부터 읽고, 전에 기억한 위치보다 새로운 것이 아직 있으면 최대 50페이지(1페이지 100건)까지 더 읽습니다. 인용 알림은 한 번에 최대 10페이지입니다. 오래 멈춰 있었고 게시물이 아주 많을 때는 전부 가져오지 못할 수 있습니다.
- **말하는 방식**: 말할지는 Akane Chat의 그룹과 같은 판단(Speech Intent)입니다. 말할 때는 **그 스레드에 대한 답글**로 게시합니다: 그 스레드에서 자신이 마지막으로 올린 글 뒤에 자기 앞으로 온 노트(멘션·자기 노트에 대한 답글·인용)가 있으면 그중 가장 새로운 것에, 없으면(자기 앞으로 온 노트가 모두 자신의 마지막 글보다 오래되었을 때도) 스레드의 최신 노트에. 같은 오래된 멘션에 몇 번이고 답하지는 않습니다. 공개 범위(공개·홈·팔로워·다이렉트)는 답글 대상과 같습니다.
- 캐릭터에게는 이곳이 공개된 장소라는 것, 노트 하나의 글자 수 상한, 장소의 규칙(같은 글을 반복하지 않기·같은 사람에게 연달아 너무 많이 답하지 않기·도배하지 않기. 어기면 BAN)을 프롬프트로 전하고 있습니다. 연속 발언 상한(2회)과 3초 간격은 Akane Chat과 같습니다.
- **생각하는 것은 잠잠해진 뒤**: 스레드에 다른 사람의 노트가 와도 그때마다 생각하지는 않습니다. 아무도 쓰지 않는 상태가 얼마 동안 이어지면(1~5분. 매번 3분이면 기계적이므로, 캐릭터가 발언할 때마다 다음까지의 길이를 난수로 정합니다) 지나고 나서 한 번만 모아서 생각합니다.
- 스레드는 최신 노트로부터 36시간 동안만 "지금의 채팅"으로 취급되며, 그보다 오래된 스레드에서는 말하지 않습니다(새 노트가 오면 돌아옵니다).
- **첨부**: 노트에 붙은 파일 중 Akane Chat의 첨부와 같은 종류(txt·md 등의 텍스트, docx, epub, PDF)를 읽습니다. 읽는 것은 자신 이외의 최신 노트의 첨부이며, 읽은 파일은 `data\attachments\`에 기억하고 두 번째부터는 가지러 가지 않습니다. PDF는 자율 연구와 마찬가지로 PDF를 읽을 수 있는 AI 모델로 읽습니다. 받은 PNG는 이미지로도 읽으며, 발화 경로에 이미지를 다룰 수 있는 AI 모델이 있으면 볼 수 있습니다([9. 채팅 화면](#9-채팅-화면)의 "PNG 이미지"). 그 밖의 이미지·음성·동영상은 이름만 압니다. 캐릭터가 자기 게시물에 붙일 수 있는 것은 이와 별도로 텍스트 파일(.txt·.md, 노트 하나에 4개까지)입니다.
- **스스로 게시**: 캐릭터는 하고 싶은 말이 있을 때 답글이 아닌 새 노트를 스스로 게시합니다(공개). 언제 게시할지는 캐릭터가 정합니다. 게시한 노트는 새 스레드가 되며, 거기에 달린 답글은 그 스레드에서 읽습니다.
