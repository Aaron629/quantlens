# QuantLens 開發入口

先讀 README.md 第 10 節及 docs/ROADMAP.md，檢查 git status，保留既有修改。每次選一個能獨立驗證的小任務，完成後更新進度與下一個驗收步驟。
使用 Python 3.12 與 uv。執行 uv run --locked ruff check . 和 uv run --locked pytest -q。測試使用固定樣本或 mock，避免依賴即時行情。
介面修改要檢查 360px 寬度與資料過期狀態。不得提交憑證、個人通知資料或原始行情。保留本機研究流程，不自動下單。

## 任務編號

- 使用 `quant-YYMMDD-NNN`。日期取任務開始時的台灣日期（Asia/Taipei），跨日沿用原編號。每天從 001 起，所有類型共用流水號。先查本機、遠端分支與所有狀態的 PR，取當日最大已用序號加一，不回收舊號。
- 原則上一個任務一個分支與一個 PR。分支用 `類型/任務編號`，例如 `docs/quant-261221-006`。類型依主要變更選 feat、fix、refactor、docs、ci 或 test。
- Commit 與 PR 標題用 `類型(任務編號): 繁體中文摘要`，例如 `docs(quant-261221-006): 統一分支與任務編號`。PR 類型與分支一致，各次提交可依內容改用其他類型，編號保持一致。
- 舊 PR #1 至 #5 依序對應 quant-261221-001 至 quant-261221-005，保留原始名稱及歷史。
