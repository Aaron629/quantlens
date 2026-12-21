# QuantLens 開發入口

先讀 README.md 第 10 節及 docs/ROADMAP.md，檢查 git status，保留既有修改。每次選一個能獨立驗證的小任務，完成後更新進度與下一個驗收步驟。
使用 Python 3.12 與 uv。執行 uv run --locked ruff check . 和 uv run --locked pytest -q。測試使用固定樣本或 mock，避免依賴即時行情。
介面修改要檢查 360px 寬度與資料過期狀態。不得提交憑證、個人通知資料或原始行情。保留本機研究流程，不自動下單。
