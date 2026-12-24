# Phase 2 — 本機資料湖（QL-004）

決策日期：2026-12-24；任務 quant-261224-003。狀態：2A 設計及 2B 本機 Bronze 匯入已實作，Silver 尚未實作。延續 README 第 4、6 節的本機 Delta Lake 研究線，不改動現行 DEV 網站、盤前通知及裝置本機交易帳本。

## 1. 儲存架構決策

| 選項 | 用途與取捨 |
| --- | --- |
| JSON | 保留現有 FinMind 原始回應，易於查核；不適合直接作為增量分析資料表 |
| Parquet | 欄式分析格式；單獨使用須自行管理更新、版本及檔案一致性 |
| Delta Lake | Parquet 加交易日誌，支援具版本的表讀寫與 merge；沿用原 QL-004 的規劃 |
| 關聯式 DB／Kafka | 現階段僅處理日頻批次，暫不新增常駐資料庫或訊息系統 |

選擇本機檔案系統、Delta Lake，下一實作任務評估並鎖定最少的 delta-rs（Python 套件 deltalake）及必要相依版本，直接讀寫 Delta，DuckDB 作為後續可選的 SQL 分析介面。不需要 Spark 或 Databricks 帳戶。讀 Delta 必須經交易日誌感知的 reader，不可直接 glob 全部 Parquet 檔案。

以 36 檔 x 約 250 日 x 11 年估計約十萬筆個股日線（僅容量估算，非實際涵蓋量）。V1 不分區；待量測檔案數、讀寫量、掃描時間，再評估年分區與壓縮小檔案。避免每個股票或日期各建立一個小分區。

```text
FinMind API
    └─ 原始 JSON capture（既有格式；未來保存歷次有效版本）
         └─ Bronze Delta：raw_stock_prices
              └─ Silver Delta：stock_daily_prices
                   └─ Gold：特徵、標籤、評級／訊號歷史（後續）
                        └─ 離線研究、回測、版本化快照（後續）
```

| 本機路徑（規劃） | 內容 |
| --- | --- |
| data/bronze/finmind/ | 既有 JSON 擷取檔，保留相容性 |
| data/lake/bronze/raw_stock_prices/ | 一次成功的來源回應一筆 capture |
| data/lake/silver/stock_daily_prices/ | 一個股日一筆標準日線 |
| data/lake/silver/market_daily_index/ | 大盤指數，後續獨立建表 |
| data/lake/gold/ | 後續特徵、標籤及訊號 |

原始回應和 Delta 表均不得提交 Git、公開網站或公開 Actions artifact。現有 JSON 擷取會以相同區間檔名原子替換；歷史被覆寫的版本無法事後復原。後續實作須在替換前或直接擷取時保存成功 capture，保留有效修訂版本，並能從既有 JSON 匯入。未驗證的來源修訂不能直接覆蓋已發布的快照。

## 2. Bronze 資料契約 v1

粒度：一個成功的來源／資料集／查詢參數／回應內容組合。首批只接既有 FinMind TaiwanStockPrice JSON envelope。

| 欄位 | 型別／規則 |
| --- | --- |
| capture_id | string；SHA-256，對來源、資料集、無憑證的規範化查詢參數及 raw_sha256 以無歧義方式序列化後計算 |
| source, dataset, stock_id | string；股票代碼保留前導零 |
| endpoint | string；不含 credential |
| request_start, request_end | date |
| request_json | string；排序鍵的規範化 JSON，排除憑證 |
| raw_response | string；原本 envelope 中的回應文字，不重新格式化 |
| raw_sha256 | string；原始回應文字 UTF-8 bytes 的 SHA-256 |
| ingested_at | timestamp UTC；首次寫入時來源 envelope 的擷取時間 |
| latest_observed_at | timestamp UTC；同 capture 最新已知擷取時間 |
| schema_version | int；本表契約初始版本 1 |
| source_schema_version | int；來源 envelope 版本 |
| row_count | int；由成功回應解析得出 |

完全相同 capture_id 的重跑不新增資料列，保留首次寫入時的擷取時間；以 max 更新 latest_observed_at，相同 envelope 重跑不改變內容或時間。同查詢不同回應內容新增 capture。若來源內容由 A 修訂成 B 又回復 A，A 的最新觀測時間保留回復順序；完整觀測沿革日後另設紀錄，不宣稱 capture 表可重建任意歷史時點。ingested_at 不代表資料首次公開時間。失敗回應、損毀 envelope、未識別結構、含憑證參數或不一致 row_count 不得寫成有效 capture；記錄非敏感錯誤原因與失敗狀態。需要監控每次擷取嘗試時另建執行紀錄，不以重複寫入 Bronze 代替。

## 3. Silver 資料契約 v1

粒度及邏輯唯一鍵：(stock_id, trade_date)。以一個有效交易日的一檔股票為一列；原始欄位 max/min 對應 high/low，Trading_Volume 對應 volume。

| 欄位 | 型別／規則 |
| --- | --- |
| stock_id | string |
| trade_date | date；台北交易日 |
| open, high, low, close | double；有限正數 |
| volume | int64；非負、整數 |
| adjusted_close | nullable double；沒有已驗證還原價就留 null |
| source | string |
| ingested_at | timestamp UTC；本次有效來源觀測時間 |
| capture_id | string；指向來源 Bronze capture |

- 檢查股票代碼、請求日期範圍、日期有效性、OHLC 關係、價格及成交量。全零無交易 sentinel 以顯式品質狀態記錄、保留於 Bronze，不偽造成交易日線；其他不合格列阻止該批發布，避免靜默丟列。上市櫃行事曆與停牌等完整性規則後續補齊。
- 批次內完全重複列可去重；同一股日且值衝突而無明確修訂順序時拒絕發布。更新採 merge/upsert，依 Bronze latest_observed_at 選擇較新有效資料；同時間衝突拒絕，不容許舊 capture 覆蓋新值。相同資料重跑不得形成重複鍵或改變業務資料。
- TAIEX 不混入個股表，後續獨立定義指數契約。未取得公司行動時不使用原始收盤價冒充還原報酬；使用歷史最新修訂表不能宣稱已達 point-in-time 正確性。後續 Gold 必須限制在當時可得資料，明確記錄來源版本、公開時間與特徵截止日。
- Delta 交易以單表提交為範圍，不假設跨 Bronze／Silver 原子性。V1 單寫入者；後續消費端讀經驗證的版本清單／完成標記，失敗時保留上次已發布版本。

## 4. 實作順序與驗收

| 順序 | 任務 | 驗收 |
| --- | --- | --- |
| 2A | 本文件定義儲存架構及契約 | 需求、範圍、界線與驗收條件完成審查 |
| 2B（已實作） | Bronze Delta 匯入 CLI | 使用固定合成 JSON envelope，寫入與讀回 raw_response、hash 與欄位；同檔重跑一列、修訂保留兩列、A→B→A 回復次序及損毀輸入拒絕；確認版本鎖定及本機重現 |
| 2C | Silver 日線轉換與 merge | 合成樣本驗證欄位型別、唯一鍵、無交易列、舊值防覆寫及衝突處理；核對 Bronze/Silver 計數 |
| 2D | 歷史回補及增量更新 | 先一檔真實行情與已存在快照對帳（如能存取）；擴大至 36 檔、TAIEX、動態名單，依完整性驗證後才前進；記錄延遲、缺少日期與重跑結果 |
| 2E | Gold 與消費端 | 定義資料截止日、策略版本、訊號史及快照；離線回測與現行結果比對，再單獨評估切換通知流程 |

每項另開單一任務，CI 使用固定樣本與暫存目錄；QL-004 直到 Bronze 和 Silver 真正讀寫、品質測試及冪等性驗收後才勾選完成。真實行情不可用時清楚標示受阻。

## 5. 雲端延後決策

GitHub Actions runner 為暫時性環境，不能把 runner 的本機資料視為持久資料湖。將來若需要跨裝置的私有持久儲存，再評估 Cloudflare R2 等 S3 相容物件儲存：先核對當時的費率、免費額度、資料授權、讀寫權限與 Delta 交易日誌的提交／並行安全相容性，必要時採單寫入者加版本化快照，而非直接移植本機路徑。Databricks／Unity Catalog 屬後續選項，現階段不建立雲端 Bucket、不部署新服務、不改排程、不變更憑證。

參考：[delta-rs 寫入](https://delta-io.github.io/delta-rs/usage/writing/)、[DuckDB Delta extension](https://duckdb.org/docs/stable/core_extensions/delta.html)、[R2 S3 相容性](https://developers.cloudflare.com/r2/api/s3/api/)、[R2 定價](https://developers.cloudflare.com/r2/pricing/)。

## 6. 2B 實作紀錄（quant-261224-004）

以 `python -m quantlens.bronze` 匯入既有 FinMind JSON 檔案，預設存於上列 Bronze Delta 路徑。使用 deltalake 1.7.0、pyarrow 27.0.0（uv.lock 鎖定）。先驗證整批 envelope，再以單表交易插入、條件 merge；完全相同 envelope 不寫新版本。可用 DeltaTable reader 讀回，不直接讀 Parquet glob。raw JSON 擷取行為保持原樣，需在同區間覆寫之前匯入以保存歷次 capture；自動接入 ingestion 在 2D 處理。僅支援本機單寫入者；不宣稱可並行寫入或重建所有觀測時點。測試使用合成樣本，未使用真實行情。
