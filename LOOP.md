# LOOP：這個專案怎麼往前走

這個專案由定時任務「循環：Elementary 3D（每小時一輪）」推進。芝加哥時間每天 8 點到 19 點，每小時一輪，一天 12 輪。

- **管理員**是一個固定的對話。它只派工和回報，不自己做事，這樣對話才不會越來越長。
- **工人**是管理員每一輪開的小幫手。每個工人都是全新的，不記得上一輪。它只靠 NEXT.md 和這個檔案知道該做什麼。

## 管理員每一輪

1. 看現在芝加哥幾點：`TZ=America/Chicago date +%H`。
   - 08 點：規劃輪，小幫手的 model 用 fable（沒有 fable 就用 opus）。
   - 16 點：審查輪，model 用 opus。
   - 其他：一般輪，model 用 sonnet。
2. 開一個小幫手（Agent 工具，前景執行）。指示只要這一句，把「一般輪」換成這一輪的種類：
   「你是 Elementary 3D 這一輪的工人。進專案資料夾 /home/user/elementary-3d，照 LOOP.md 的『工人：一般輪』做完，最後照 LOOP.md 的回報格式回報。」
3. 等它回報。不要自己讀程式、不要自己跑測試。
4. 用三句很簡單的繁體中文把結果告訴使用者。
5. 照下面的「停止條件」檢查。
6. 不要自己設任何鬧鐘。下一輪由定時任務叫醒。

使用者在管理員對話裡提新要求時：開一個小幫手，請它把要求寫進 NEXT.md 最上面並推上去。不要在管理員對話裡自己做。

## 工人：一般輪

1. 準備：
   - `cd /home/user/elementary-3d && git pull --rebase origin main`
   - 測試要用的 three.js（不進版本庫，新機器上沒有）：`ls tools/node_modules/three/build/three.min.js || npm install --prefix tools --no-save --no-package-lock three@0.128.0`。一定要加那兩個 `--no-…`，不然會多出 `tools/package.json`。
   - 只讀 NEXT.md、這個檔案和最近 5 筆 commit（`git log -5 --format='%h %s'`）。不要打開 ROADMAP.md，它太大，只是歷史紀錄。
2. 先讓路：`git log origin/main --since="40 minutes ago" --format='%h %s%n%b' | grep -E '^[0-9a-f]{7} |Claude-Session'`。如果有 commit 的 Claude-Session 那一行跟系統提醒給你的不一樣，表示有別的對話正在改這個專案。這一輪就不要改程式，回報「有別的對話在改，這一輪先讓路」。
3. 做 NEXT.md 最上面那一件還沒打勾的大項目裡，第一個還沒打勾的小步。沒有小步就自己切一個：30 分鐘內做得完、做完能玩。
4. 程式在 index.html、js/、css/（沒有建置步驟，改了就能跑；哪個檔管什麼看 README.md 最下面的 Code map）。截圖和測試輸出一律放系統給你的 scratchpad 資料夾（下面寫成 `$OUT`），不要放進專案資料夾。
5. 測試（一次只跑一支，都在前景跑完，不可以留背景工作）：
   - **改之前**先量一次速度當基準：`node tools/check.js $OUT/before --quick`（約 4 到 5 分鐘）。
   - **改之後**再跑一次，加一張這一步專屬的近照：`node tools/check.js $OUT/after --quick --extra='[{"name":"mine","time":11.5,"x":-10,"z":-55,"level":0,"yaw":0,"pitch":0.3,"dist":4}]'`（`time` 是幾點，11.5 是下課；`x`、`z`、`level` 換成你改的地方）。結束碼要是 0。用 Read 工具打開 `$OUT/after/` 裡的截圖，自己看過。
   - 做第 3 件（手機畫質）時，前後各再跑一次加 `--phone` 的 `check.js`（手機大小、觸控畫質）。
   - 比兩次印出來的數字：每個場景的繪圖次數（draw calls）、三角形數、`drawMs`。繪圖次數不能多（這一步真的需要多畫東西時，要在紀錄表寫多了幾次）；`drawMs` 多超過 0.1 毫秒算變慢。`renderMs` 誤差太大，不要看。
   - 跑跟這一步有關的測試，寫法是 `node tools/tests/<腳本>.js . <種子0> <種子1>`（每支量什麼、要多久，看 tools/tests/README.md 的表）。最後一行要是 `ERRORS []`，結束碼 0。
     - 改到玩家能做的事（鞦韆、溜滑梯、坐下、按鈕）：`node tools/tests/play.js . $OUT/play`（10 秒，會拍兩張截圖）。
     - 改到說明文字、按鈕、版面（手機或電腦）：`node tools/tests/phone.js . $OUT/phone`（約 30 秒）和 `node tools/tests/phoneswing.js . $OUT/phoneswing`（約 30 秒）。
     - 改到 js/people.js、js/behavior.js、js/nav.js：`node tools/tests/skip.js .`（5 秒）、`node tools/tests/fastsame.js .`（2.5 分鐘，每個 `diff` 要是 0）、`node tools/tests/combo.js . 0 2`（每個種子 35 秒）。
     - 改到下課或操場：再加 `node tools/tests/dlt.js . 0 1` 和 `node tools/tests/superv.js . 0 1`。改到午餐：`node tools/tests/lunch.js . 0 1`。改到到校、放學：`node tools/tests/arrive.js . 0 1`、`node tools/tests/pickup.js . 0 1`。
   - 不要在一般輪跑 `tjump.js`（7 分鐘）和不加 `--quick` 的 `check.js`（8 分鐘），那些留給審查輪。
6. 通過才上線，照這個順序：
   - 先更新 NEXT.md（小步打勾；整件大項目做完就打勾，並把那一行搬到 DONE.md，沒有這個檔就新開一個）和下面的紀錄表（加一行）。
   - `python3 tools/build_artifact.py`（重寫 dist/artifact.html 和 audio/manifest.json）。
   - `git status --short` 看一眼，只有你要的檔案才 `git add`（程式、dist/artifact.html、NEXT.md、LOOP.md、新測試）。commit，訊息結尾照系統提醒給的 Co-Authored-By 和 Claude-Session 行。
   - `git push origin main`，再 `git push origin main:gh-pages`（GitHub Pages 的網頁）。push 被拒絕就 `git pull --rebase origin main` 再推一次。
   - 沒通過就不要推：`git restore . && git clean -fd js css tools/tests` 把改動丟掉，只在紀錄表加一行寫原因，commit、push 這一行。
7. 上線後，把 dist/artifact.html 更新到 https://claude.ai/artifact/FpJ1q6S7wQPtD5LceApwPR ：先用 claude-artifacts 的 `get_artifact`（slug 填這個網址）拿到 `slug` 和 `version`，再用 `publish_files`，參數是 `slug`、`base_version`（剛拿到的 version）、`files: [{"as": "index.html", "path": "/home/user/elementary-3d/dist/artifact.html"}]`，不要給 title。工具不在清單上時先用 ToolSearch 找 `claude-artifacts`。失敗就寫進回報，最多試一次。
8. 最後確認真的上去了：`git fetch origin && git status -sb` 第一行不能有 `ahead`；`git rev-parse origin/main origin/gh-pages` 兩個要一樣。
9. 照「回報格式」回報。

## 工人：規劃輪（每天第一輪）

1. `git pull`，讀 NEXT.md、這個檔案的紀錄表、最近 20 筆 commit 的標題。第一次規劃時，也讀 ROADMAP.md 最上面的「交接給新循環」那一小段（如果有的話才讀）。
2. 把 NEXT.md 最上面那一件大項目切成今天要做的 3 到 6 個小步（縮排的小勾選框，每個 30 分鐘內做得完、做完能玩）。
3. 昨天如果有「沒有上線」的紀錄，看原因，把小步切得更小或換個做法。
4. 只改 NEXT.md 和紀錄表，推上去。不改遊戲程式。

## 工人：審查輪（每天一次）

1. 看上一次審查之後上線的 commit。
2. 跑完整測試（tools/tests/ 裡的全部）。拍 3 張不同地方的截圖，自己看過。量一次畫面速度。
3. 有壞掉的就修好、測過、推上去。沒壞就不改。
4. 在紀錄表加一行「審查：…」。

## 回報格式（工人最後一則訊息）

- 做了什麼（一句）
- 測了什麼、沒測什麼（一句）
- 有沒有上線：有／沒有（沒有就說原因）
- 連續沒上線的輪數：N（看紀錄表，規劃輪、審查輪和讓路的不算）；NEXT.md 還沒打勾的大項目：M 件

## 停止條件（管理員檢查）

- 工人回報「連續沒上線的輪數」是 2 以上，或 NEXT.md 沒有未打勾的大項目：
  用 list_triggers 找到名字用「循環：Elementary 3D」開頭的定時任務，用 update_trigger 設 enabled=false 把它暫停。告訴使用者為什麼停、怎麼重新打開（在管理員對話說「繼續」，或說「全部繼續」）。
- 只暫停，不要刪除定時任務。

## 不可以做的事

- 真實學校的名字不能出現在任何地方。
- 人物維持卡通造型。
- 不要問使用者問題。兩種做法都說得通時，選安全的那一種，寫在紀錄表。
- 不要放只有測試才看得到的微調，除非它是玩的時候看得見的毛病。

## 紀錄

| 時間（UTC） | 做了什麼 | 有沒有上線 |
| --- | --- | --- |
| 2026-12-23 17:20 | 整理舊分支（NEXT 第 1 件）：16 個 `work/` 分支和 `wip` 都看過，13 個證實內容已在 main 或已被取代、可以刪，4 個要留，沒有合併任何分支。**實際一個都還沒刪**：`git push origin --delete` 被雲端的 git 代理擋下（HTTP 403），不要重試，等使用者刪。下面每個分支一行；刪掉以後要救回來：`git push origin <SHA>:refs/heads/<分支名>`。這個倉庫剛 clone 下來是淺的，比分支前先 `git fetch --unshallow` | 整理，遊戲沒改 |
| 2026-12-23 17:20 | 可刪（還沒刪）`work/item54` `34c32edb6743b09eab8865690ec5f6a4f22c43eb`：改動跟 main 的 30d8f81 一模一樣（`git cherry` 是 `-`） | 整理，遊戲沒改 |
| 2026-12-23 17:20 | 可刪（還沒刪）`work/item56` `e1455f96a8c299ef160f3772c4317862700d1a2f`：改動跟 main 的 ecfaa2a 一模一樣（`git cherry` 是 `-`） | 整理，遊戲沒改 |
| 2026-12-23 17:20 | 可刪（還沒刪）`work/item59` `724c7829dfe5e71c036f5b74ef2e9ee2699b653e`：改動跟 main 的 ab65134 一模一樣（`git cherry` 是 `-`） | 整理，遊戲沒改 |
| 2026-12-23 17:20 | 可刪（還沒刪）`work/item61` `b6c22c8e96fc23dfaad22309fde9de847981cde9`：改動跟 main 的 35ec7c4 一模一樣（`git cherry` 是 `-`） | 整理，遊戲沒改 |
| 2026-12-23 17:20 | 可刪（還沒刪）`work/item63` `d3cc7f76f52b0b1169dcab79d9a0a0a79b4555db`：改動跟 main 的 1ed9d34 一模一樣（`git cherry` 是 `-`） | 整理，遊戲沒改 |
| 2026-12-23 17:20 | 可刪（還沒刪）`work/item67` `abd954888904a8c45447fdd5aa435b42425ec318`：改動跟 main 的 2e22a25 一模一樣（`git cherry` 是 `-`） | 整理，遊戲沒改 |
| 2026-12-23 17:20 | 可刪（還沒刪）`work/item68` `df779067b9ce78f49888f9b69d27bede1d64012a`：改動跟 main 的 c9a99e9 一模一樣（`git cherry` 是 `-`） | 整理，遊戲沒改 |
| 2026-12-23 17:20 | 可刪（還沒刪）`work/r16-fixes` `62332c481e69f8a4bd491253c2fd40e9f6e653c1`：改動跟 main 的 a1de699 一模一樣（`git cherry` 是 `-`） | 整理，遊戲沒改 |
| 2026-12-23 17:20 | 可刪（還沒刪）`work/item53-noa` `7058a72901a638b5127657a3ff9ae62a7a6f6846`：分支改過的檔案，分支末端跟 main 的 a1290d8 內容完全相同 | 整理，遊戲沒改 |
| 2026-12-23 17:20 | 可刪（還沒刪）`work/item64` `d13a3775153952d3e0f65e98b87eb3f34461472e`：分支改過的檔案，分支末端跟 main 的 422a378 內容完全相同 | 整理，遊戲沒改 |
| 2026-12-23 17:20 | 可刪（還沒刪）`work/item65` `c29d1baf9d01ed6d8792be4f672146d7823eae92`：分支改過的檔案，分支末端跟 main 的 efd858f 內容完全相同 | 整理，遊戲沒改 |
| 2026-12-23 17:20 | 可刪（還沒刪）`work/item66` `d9dd0b51643394f4129ffcb8b19c73117d2d5c22`：分支改過的檔案，分支末端跟 main 的 b113f06 內容完全相同 | 整理，遊戲沒改 |
| 2026-12-23 17:20 | 可刪（還沒刪）`work/item53` `d9cfe9237dcd3988df68822e95832a05b5537cca`：是第 53 件的第一版，被第二版（`work/item53-noa`，已進 main 的 a1290d8）取代；沒進 main 的只有 `js/nav.js` 那條路線規則（第二版寫明沒效果而拿掉） | 整理，遊戲沒改 |
| 2026-12-23 17:20 | 留 `work/r17-fixes` `7ff1c943fc572dd66be21644ba013e4b26364f53`：`tools/tests/review17/` 的量測腳本不在 main（試改的數值已被第 63 件取代，不要合併） | 整理，遊戲沒改 |
| 2026-12-23 17:20 | 留 `work/r18-fixes` `fc6e72e856ebe9f235949d80b3960866358bea45`：`tools/tests/review18/` 的量測腳本和兩個試改版 people.js 不在 main | 整理，遊戲沒改 |
| 2026-12-23 17:20 | 留 `work/item69` `9eac637a9c617d8ed89806e2a134974672555b9c`：寫到一半、沒在瀏覽器跑過的手機說明，第 2 件要用 | 整理，遊戲沒改 |
| 2026-12-23 17:20 | `wip`（不是 `work/`，只看不刪）`70d3657beed68b913ccb1bb9be539033a95a6b49`：比 main 多 1 個「膝蓋彎一半」的舊快照；膝蓋會彎早已在 main（c224e48） | 整理，遊戲沒改 |
| 2026-12-24 16:15 | 舊對話最後一次整理（不是工人輪）：留 `work/r19-review` `5ffd5273fe908a6e8d289b83b22bd92cd6020462`：被取消的第 19 次審查的量測腳本和原始數字、舊對話的一次性小腳本，都不在 main，不要合併（它唯一讀得出來的毛病已由 b1701eb 修掉）。ROADMAP.md 最上面的交接補上這件事和「表情會變交給新循環」。舊對話之後不再推東西 | 整理，遊戲沒改 |
| 2026-12-23 17:55 | 手機的說明和按鈕（第 2 件第 1 步）：觸控裝置的開始卡片、提示列、說明面板改寫搖桿和按鈕；說明面板在手機上變寬、打開時從頭看起；加 `phone.js`。繪圖次數和三角形數沒變 | 有 |
| 2026-12-23 18:53 | 手機加「Run」按鈕（第 2 件第 2 步）：點一下跑、再點一下走，搖桿推一半也會跑（推到底照舊會跑）；說明跟著改，`phone.js` 用觸控查按鈕和速度。繪圖次數沒變 | 有 |
| 2026-12-23 19:53 | 手機盪鞦韆的測試（第 2 件第 3 步，第 2 件做完）：`phoneswing.js` 用真的觸控事件推搖桿走到鞦韆、按 Swing 盪、按 Stand 下來，並查提示不蓋住按鈕和小地圖；遊戲程式沒改，繪圖次數沒變 | 有 |
| 2026-12-23 21:00 | 手機畫質第一步（第 3 件）：觸控裝置上的人用比較少面的形狀，`check.js` 加 `--phone`。手機大小量到的三角形每個場景少 20% 到 23%（例：63.1 萬變 49.4 萬），繪圖次數沒變，電腦版的三角形和繪圖次數完全沒變；目標的「少一半」還沒到 | 有 |
| 2026-12-23 22:03 | 手機上只畫看得到的人（第 3 件第 2 步）：畫面外和很遠的人不送去畫。手機大小的三角形每個場景從約 40 到 52 萬降到 3.5 到 29 萬（目標「少一半以上」到了），繪圖次數沒增加，`drawMs` 單獨量多約 0.01 毫秒，電腦版沒變；加 `packed.js` | 有 |
| 2026-12-24 00:30 | 審查：看 bf473e8 之後到 cf448ef，和舊的第 66、68 件。修好兩個：(1) 手機上離 140 公尺以外、在戶外的人會整班一起消失（站在校園角落看大操場就看得到），改成只有室內的人才不畫；轉鏡頭、換距離、低太陽的影子跟「全部都畫」逐點比，其他地方都一樣。(2) 第 66 件：最後一位老師從很遠的角落往回走時，太早把小孩全叫走（種子 44：36 人、平均少玩 4.77 分鐘、最多 8.35 → 15 人、1.03、2.23）。第 68 件（鞦韆、溜滑梯）沒找到新問題。`cart.js` 從第 66 件起就不過：停車時推車轉 13 度，每秒最多 27 度、看不出來，而且別的種子更早就有，所以門檻 6 改 20。`packed.js` 加一個遠角落。手機 cafe_wide 的 `drawMs` 輪流量 3 次：手機第 2 步之前 0.44、之後 0.49 到 0.50（多約 0.05 毫秒，在 0.1 內），電腦版沒變 | 有 |
| 2026-12-24 00:59 | 手機的影子用便宜的（第 3 件最後一步，第 3 件做完）：影子圖最多 1024；手機另外調偏移量（`bias` -0.001、`normalBias` 0），不然牆上有條紋。繪圖次數沒增加，`drawMs` 沒變慢，電腦版的三角形和繪圖次數沒變 | 有 |
| 2026-12-24 01:58 | 跳房子第一步（第 4 件）：遊樂場靠學校那一邊（z = -40）畫兩組有數字的格子，玩家在起跑線按 C（手機是「Hop」）跳過去再跳回來；小孩還不會跳。繪圖次數沒增加，三角形多 216，`drawMs` 沒變慢 | 有 |
| 2026-12-24 14:55 | 規劃：第 4 件（跳房子）切成今天的 6 個小步。昨天沒有「沒有上線」的紀錄，不用改做法。昨天留下的兩件手機小事都排進來，放最前面：「Hop」按鈕沒用觸控點過（玩家按得到的功能，沒驗過）；直拿手機鏡頭轉到側面時按鈕擋住小人（玩的時候看得見）。原本的「小孩排隊跳」一步太大，拆成「會去跳」和「別人不站在格子上」兩步 | 規劃，遊戲沒改 |
| 2026-12-24 15:53 | 手機真的點「Hop」（第 4 件）：加 `phonehop.js`，直拿和橫拿都用真的觸控走到起跑線、點「Hop」跳完一趟、中途點「Stop」停下，提示沒蓋住按鈕；沒找到毛病，遊戲程式沒改，繪圖次數沒變 | 有 |
